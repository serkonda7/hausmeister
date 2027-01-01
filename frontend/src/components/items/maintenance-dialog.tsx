// Every maintenance write, one dialog: plan, change, postpone, complete and stop a task; record, correct and delete what was done.
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import type { Level } from 'backend/src/authz'
import { formatIsoDay, isoDayInBerlin, parseEuroToCents } from 'shared/src/format'
import { isValidIsoDate } from 'shared/src/iso-date'
import { m } from 'shared/src/paraglide/messages'
import { addDays, nextMaintenanceDay, REMINDER_NOTICE_DAYS } from 'shared/src/reminders'
import { createSignal, Show } from 'solid-js'
import { attachmentsQuery } from '~/components/attachments/queries'
import { AttachmentUploader } from '~/components/attachments/uploader'
import { Button } from '~/components/ui/button'
import { Combobox, MultiCombobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { inputClass } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { useFormChanges } from '~/components/unsaved-changes'
import { rpc } from '~/lib/rpc'
import { steadyData } from '~/lib/steady-data'
import { useItemWrite } from './use-item-write'

export type MaintenanceTask = {
	id: string
	version: number
	title: string
	dueOn: string
	/** 0: one-off. */
	every: number
	unit: 'days' | 'months'
	assigneeId: string | null
	/** Completing must be later than this. */
	lastCompletedOn: string | null
}

export type MaintenanceEntry = {
	id: string
	version: number
	title: string
	completedOn: string
	costCents: number | null
	note: string | null
	documents: { id: string; name: string }[]
}

export type MaintenanceAction =
	| { action: 'create' | 'record' }
	| { action: 'edit' | 'postpone' | 'complete' | 'stop'; task: MaintenanceTask }
	| { action: 'editEntry' | 'deleteEntry'; entry: MaintenanceEntry }

const euroInput = (cents: number | null | undefined) =>
	cents == null ? '' : (cents / 100).toFixed(2).replace('.', ',')

export function MaintenanceDialog(props: {
	itemId: string
	level: Level
	state: MaintenanceAction
	/** Who can be put in charge; needed to plan or change a task. */
	editors?: { id: string; name: string }[]
	close: () => void
}) {
	const state = props.state
	const action = state.action
	const task = 'task' in state ? state.task : undefined
	const entry = 'entry' in state ? state.entry : undefined
	const files = useQuery(() => attachmentsQuery(props.itemId))
	const fileData = steadyData(files)
	const { write, busy } = useItemWrite()
	const today = isoDayInBerlin()
	const earliest = addDays(task && task.dueOn > today ? task.dueOn : today, 1)
	const planning = action === 'create' || action === 'edit'
	const logging = action === 'complete' || action === 'record' || action === 'editEntry'
	const confirming = action === 'stop' || action === 'deleteEntry'

	const initialDay = entry?.completedOn ?? today
	const initialUnit = task?.every ? task.unit : 'months'
	const initialRepeat = task?.every === 0 ? 'once' : 'repeat'
	const initialDocuments = entry?.documents.map((d) => d.id) ?? []
	const [completed, setCompleted] = createSignal(initialDay)
	const [unit, setUnit] = createSignal<'days' | 'months'>(initialUnit)
	const [repeat, setRepeat] = createSignal<'repeat' | 'once'>(initialRepeat)
	const [documents, setDocuments] = createSignal<string[]>(initialDocuments)
	const [uploading, setUploading] = createSignal(false)
	const [error, setError] = createSignal('')
	const changes = useFormChanges(
		() =>
			uploading() ||
			unit() !== initialUnit ||
			repeat() !== initialRepeat ||
			completed() !== initialDay ||
			documents().join() !== initialDocuments.join(),
	)
	const requestClose = () => changes.discard(props.close)
	const titles = {
		create: m.maintenance_add(),
		record: m.maintenance_record(),
		edit: m.maintenance_edit(),
		complete: m.maintenance_complete(),
		postpone: m.maintenance_postpone(),
		stop: task?.every === 0 ? m.maintenance_discard() : m.maintenance_stop(),
		editEntry: m.maintenance_entry_edit(),
		deleteEntry: m.maintenance_entry_delete(),
	}

	async function submit(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault()
		if (busy() || uploading()) return
		const form = new FormData(e.currentTarget)
		const read = (key: string) => String(form.get(key) ?? '')
		const itemId = props.itemId
		const cost = read('cost').trim()
		const costCents = cost ? parseEuroToCents(cost) : null
		if (cost && (costCents === null || costCents < 0 || costCents > 999999999)) {
			setError(m.item_error_price())
			return
		}
		const dueOn = read('dueOn')
		const schedule = {
			title: read('title'),
			every: repeat() === 'once' ? 0 : Number(read('every')),
			unit: unit(),
			assigneeId: read('assignee') || null,
			dueOn,
		}
		const done = {
			completedOn: completed(),
			costCents,
			note: read('note'),
			documents: documents(),
		}
		const result = await write(() => {
			const change = rpc.maintenance.change
			switch (state.action) {
				case 'create':
					return change({ action: state.action, itemId, ...schedule })
				case 'record':
					return change({ action: state.action, itemId, title: read('title'), ...done })
				case 'editEntry':
				case 'deleteEntry': {
					const ref = { itemId, entryId: state.entry.id, version: state.entry.version }
					return state.action === 'deleteEntry'
						? change({ action: state.action, ...ref })
						: change({ action: state.action, ...ref, title: read('title'), ...done })
				}
				default: {
					const ref = { itemId, taskId: state.task.id, version: state.task.version }
					switch (state.action) {
						case 'edit':
							return change({ action: state.action, ...ref, ...schedule })
						case 'postpone':
							return change({ action: state.action, ...ref, dueOn })
						case 'stop':
							return change({ action: state.action, ...ref })
						case 'complete':
							return change({ action: state.action, ...ref, ...done })
					}
				}
			}
		})
		if (result) props.close()
	}

	return (
		<Modal
			open
			onClose={requestClose}
			title={titles[action]}
			footer={
				<DialogActions onCancel={requestClose}>
					<Button
						type="submit"
						form="maintenance-form"
						variant={confirming ? 'destructive' : 'default'}
						disabled={busy() || uploading()}
					>
						{confirming ? titles[action] : m.common_save()}
					</Button>
				</DialogActions>
			}
		>
			<form
				ref={changes.ref}
				id="maintenance-form"
				class="inline-fields stack gap-4"
				onSubmit={submit}
			>
				<Show when={action === 'stop'}>
					<p class="break">{m.maintenance_stop_hint({ title: task?.title ?? '' })}</p>
				</Show>
				<Show when={action === 'deleteEntry'}>
					<p class="break">
						{m.maintenance_entry_delete_hint({
							title: entry?.title ?? '',
							date: entry ? formatIsoDay(entry.completedOn) : '',
						})}
					</p>
				</Show>
				<Show when={action === 'complete' || action === 'postpone'}>
					<strong class="break">{task?.title}</strong>
				</Show>
				<Show when={planning || action === 'record' || action === 'editEntry'}>
					<div class="stack">
						<label class="label-text" for="mt-title">
							{m.maintenance_task()}
						</label>
						<input
							id="mt-title"
							name="title"
							class={inputClass}
							required
							maxlength={120}
							value={task?.title ?? entry?.title ?? ''}
						/>
					</div>
				</Show>
				<Show when={planning}>
					<div class="stack">
						<span class="label-text" id="mt-kind">
							{m.maintenance_kind()}
						</span>
						<SegmentedControl
							labelledBy="mt-kind"
							layout="grid"
							options={[
								{ value: 'repeat', label: m.maintenance_repeating() },
								{ value: 'once', label: m.maintenance_once() },
							]}
							value={repeat()}
							onChange={setRepeat}
						/>
					</div>
					<Show when={repeat() === 'repeat'}>
						<div class="stack">
							<label class="label-text" id="mt-interval" for="mt-every">
								{m.maintenance_every()}
							</label>
							<input
								id="mt-every"
								name="every"
								type="number"
								class={inputClass}
								required
								min="1"
								max="365"
								value={task?.every || 12}
							/>
							<SegmentedControl
								labelledBy="mt-interval"
								layout="grid"
								options={[
									{ value: 'days', label: m.maintenance_days() },
									{ value: 'months', label: m.maintenance_months() },
								]}
								value={unit()}
								onChange={setUnit}
							/>
						</div>
					</Show>
					<div class="stack">
						<label class="label-text" for="mt-owner">
							{m.maintenance_owner()}
						</label>
						<Combobox
							id="mt-owner"
							name="assignee"
							defaultValue={
								props.editors?.find((u) => u.id === task?.assigneeId)?.id ?? ''
							}
							options={[
								{ value: '', label: m.maintenance_none() },
								...(props.editors ?? []).map((u) => ({
									value: u.id,
									label: u.name,
								})),
							]}
						/>
					</div>
					<p class="hint">
						{repeat() === 'once'
							? m.maintenance_once_hint({ days: REMINDER_NOTICE_DAYS })
							: m.maintenance_hint({ days: REMINDER_NOTICE_DAYS })}
					</p>
				</Show>
				<Show when={planning || action === 'postpone'}>
					<div class="stack">
						<label class="label-text" for="mt-due">
							{m.maintenance_due()}
						</label>
						<input
							class={inputClass}
							id="mt-due"
							name="dueOn"
							type="date"
							required
							min={action === 'postpone' ? earliest : undefined}
							value={action === 'postpone' ? earliest : (task?.dueOn ?? today)}
						/>
					</div>
				</Show>
				<Show when={logging}>
					<div class="stack">
						<label class="label-text" for="mt-done">
							{m.maintenance_completed()}
						</label>
						<input
							class={inputClass}
							id="mt-done"
							type="date"
							required
							max={today}
							min={
								task?.lastCompletedOn ? addDays(task.lastCompletedOn, 1) : undefined
							}
							value={completed()}
							onInput={(e) => setCompleted(e.currentTarget.value)}
						/>
						<Show when={task?.every && isValidIsoDate(completed())}>
							<p class="hint">
								{m.maintenance_next({
									date: formatIsoDay(
										nextMaintenanceDay(
											completed(),
											task?.every ?? 1,
											task?.unit ?? 'months',
										),
									),
								})}
							</p>
						</Show>
						<Show when={action === 'editEntry'}>
							<p class="hint">{m.maintenance_entry_hint()}</p>
						</Show>
					</div>
					<div class="stack">
						<label class="label-text" for="mt-cost">
							{m.maintenance_cost()}
						</label>
						<input
							id="mt-cost"
							class={inputClass}
							name="cost"
							inputmode="decimal"
							value={euroInput(entry?.costCents)}
						/>
						<Show when={error()}>
							<p class="error-text">{error()}</p>
						</Show>
					</div>
					<div class="stack">
						<label class="label-text" for="mt-note">
							{m.maintenance_note()}
						</label>
						<textarea class={inputClass} id="mt-note" name="note" maxlength={2000}>
							{entry?.note ?? ''}
						</textarea>
					</div>
					<div class="stack">
						<label class="label-text" for="mt-docs">
							{m.maintenance_docs()}
						</label>
						<MultiCombobox
							id="mt-docs"
							options={(fileData()?.attachments ?? []).map((a) => ({
								value: a.id,
								label: a.originalName ?? a.id,
							}))}
							values={documents()}
							onChange={setDocuments}
						/>
						<p class="hint">{m.maintenance_doc_hint()}</p>
					</div>
					<AttachmentUploader
						itemId={props.itemId}
						level={props.level}
						kinds={['receipt']}
						onBusyChange={setUploading}
						onUploaded={(a) => setDocuments((ids) => [...ids, a.id])}
					/>
				</Show>
			</form>
		</Modal>
	)
}
