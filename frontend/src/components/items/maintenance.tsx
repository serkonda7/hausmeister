import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import type { Level } from 'backend/src/authz'
import { fileUrl } from 'shared/src/attachments/rules'
import { formatCents, formatIsoDay, isoDayInBerlin, parseEuroToCents } from 'shared/src/format'
import { isValidIsoDate } from 'shared/src/iso-date'
import { m } from 'shared/src/paraglide/messages'
import {
	addDays,
	maintenanceNoticeDays,
	nextMaintenanceDay,
	REMINDER_NOTICE_DAYS,
} from 'shared/src/reminders'
import { createSignal, For, Show } from 'solid-js'
import { unwrap } from 'solid-js/store'
import { attachmentsQuery } from '~/components/attachments/queries'
import { AttachmentUploader } from '~/components/attachments/uploader'
import { Button } from '~/components/ui/button'
import { Combobox, MultiCombobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { inputClass } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { useFormChanges } from '~/components/unsaved-changes'
import { maintenanceQuery } from '~/lib/maintenance/queries'
import { rpc } from '~/lib/rpc'
import { useItemWrite } from './use-item-write'

type Data = Awaited<ReturnType<typeof rpc.maintenance.list>>
type Task = Data['tasks'][number]
type Dialog =
	| { action: 'create'; task?: undefined }
	| { action: 'edit' | 'postpone' | 'complete' | 'stop'; task: Task }
type Props = { itemId: string; level: Level }

function interval(t: Task) {
	if (t.every === 1) return t.unit === 'months' ? m.maintenance_monthly() : m.maintenance_daily()
	return m.maintenance_interval({
		count: t.every,
		unit: t.unit === 'months' ? m.maintenance_months() : m.maintenance_days(),
	})
}
export function Maintenance(props: Props) {
	const q = useQuery(() => maintenanceQuery(props.itemId))
	const files = useQuery(() => attachmentsQuery(props.itemId))
	const [dialog, open] = createSignal<Dialog>()
	return (
		<section class="page-section">
			<div class="cluster">
				<h2 class="section-title push-left">{m.maintenance_title()}</h2>
				<Button
					variant="outline"
					disabled={!q.data}
					onClick={() => open({ action: 'create' })}
				>
					{m.maintenance_add()}
				</Button>
			</div>
			<Show when={q.isError}>
				<p class="error-text">{m.error_generic()}</p>
			</Show>
			<Show when={q.data}>
				{(d) => (
					<>
						<For
							each={d().tasks}
							fallback={<p class="hint">{m.maintenance_empty()}</p>}
						>
							{(t) => (
								<div class="stack gap-2">
									<div class="cluster">
										<strong class="break">{t.title}</strong>
										<Pill
											variant={
												t.dueOn <=
												addDays(
													isoDayInBerlin(),
													maintenanceNoticeDays(t.every, t.unit),
												)
													? 'accent'
													: 'neutral'
											}
										>
											{t.dueOn < isoDayInBerlin()
												? m.maintenance_overdue()
												: m.maintenance_due()}{' '}
											{formatIsoDay(t.dueOn)}
										</Pill>
									</div>
									<p class="hint">
										{interval(t)} ·{' '}
										{d().editors.find((e) => e.id === t.assigneeId)?.name ??
											m.maintenance_none()}
									</p>
									<div class="cluster gap-2">
										<Button
											variant="secondary"
											disabled={d().history.some(
												(h) =>
													h.taskId === t.id &&
													h.completedOn === isoDayInBerlin(),
											)}
											onClick={() =>
												open({ action: 'complete', task: { ...unwrap(t) } })
											}
										>
											{m.maintenance_complete()}
										</Button>
										<Button
											variant="outline"
											onClick={() =>
												open({ action: 'postpone', task: { ...unwrap(t) } })
											}
										>
											{m.maintenance_postpone()}
										</Button>
										<Button
											variant="ghost"
											onClick={() =>
												open({ action: 'edit', task: { ...unwrap(t) } })
											}
										>
											{m.maintenance_edit()}
										</Button>
										<Button
											variant="ghost"
											onClick={() =>
												open({ action: 'stop', task: { ...unwrap(t) } })
											}
										>
											{m.maintenance_stop()}
										</Button>
									</div>
								</div>
							)}
						</For>
						<Show when={d().history.length}>
							<details>
								<summary>
									{m.maintenance_history()} ({d().history.length})
								</summary>
								<div class="stack gap-3">
									<For each={d().history}>
										{(h) => (
											<div class="stack gap-1">
												<div class="cluster">
													<strong class="break">
														{formatIsoDay(h.completedOn)} · {h.title}
													</strong>
													<Show when={h.costCents !== null}>
														{formatCents(h.costCents ?? 0)}
													</Show>
												</div>
												<p class="hint">
													{h.actor ?? m.history_unknown_actor()} ·{' '}
													{m.maintenance_due()} {formatIsoDay(h.dueOn)}
												</p>
												<Show when={h.note}>
													<p class="break">{h.note}</p>
												</Show>
												<For
													each={files.data?.attachments.filter((a) =>
														h.documents.includes(a.id),
													)}
												>
													{(a) => (
														<a
															class="link break"
															href={fileUrl(a.id)}
															target="_blank"
															rel="noopener noreferrer"
														>
															{a.originalName ?? a.id}
														</a>
													)}
												</For>
											</div>
										)}
									</For>
								</div>
							</details>
						</Show>
						<Show when={dialog()} keyed>
							{(state) => (
								<MaintenanceDialog
									{...props}
									state={state}
									data={d()}
									close={() => open(undefined)}
								/>
							)}
						</Show>
					</>
				)}
			</Show>
		</section>
	)
}

function MaintenanceDialog(props: Props & { state: Dialog; data: Data; close: () => void }) {
	const { action, task } = props.state
	const files = useQuery(() => attachmentsQuery(props.itemId))
	const { write, busy } = useItemWrite()
	const today = isoDayInBerlin()
	const earliest = addDays(task && task.dueOn > today ? task.dueOn : today, 1)
	const last = props.data.history.find((h) => h.taskId === task?.id)
	const [completed, setCompleted] = createSignal(today)
	const [unit, setUnit] = createSignal(task?.unit ?? 'months')
	const [documents, setDocuments] = createSignal<string[]>([])
	const [uploading, setUploading] = createSignal(false)
	const [error, setError] = createSignal('')
	const changes = useFormChanges(
		() =>
			unit() !== (task?.unit ?? 'months') || completed() !== today || documents().length > 0,
	)
	const requestClose = () => changes.discard(props.close)
	const titles = {
		create: m.maintenance_add(),
		edit: m.maintenance_edit(),
		complete: m.maintenance_complete(),
		postpone: m.maintenance_postpone(),
		stop: m.maintenance_stop(),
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
			every: Number(read('every')),
			unit: unit(),
			assigneeId: read('assignee') || null,
			dueOn,
		}
		const result = await write(() => {
			if (action === 'create') return rpc.maintenance.change({ action, itemId, ...schedule })
			const ref = { itemId, taskId: task.id, version: task.version }
			switch (action) {
				case 'edit':
					return rpc.maintenance.change({ action, ...ref, ...schedule })
				case 'postpone':
					return rpc.maintenance.change({ action, ...ref, dueOn })
				case 'stop':
					return rpc.maintenance.change({ action, ...ref })
				case 'complete':
					return rpc.maintenance.change({
						action,
						...ref,
						completedOn: completed(),
						costCents,
						note: read('note'),
						documents: documents(),
					})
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
						variant={action === 'stop' ? 'destructive' : 'default'}
						disabled={busy() || uploading()}
					>
						{action === 'stop' ? titles.stop : m.common_save()}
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
				<Show when={action === 'complete' || action === 'postpone'}>
					<strong class="break">{task?.title}</strong>
				</Show>
				<Show when={action === 'create' || action === 'edit'}>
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
							value={task?.title ?? ''}
						/>
					</div>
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
							value={task?.every ?? 12}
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
					<div class="stack">
						<label class="label-text" for="mt-owner">
							{m.maintenance_owner()}
						</label>
						<Combobox
							id="mt-owner"
							name="assignee"
							defaultValue={
								props.data.editors.find((u) => u.id === task?.assigneeId)?.id ?? ''
							}
							options={[
								{ value: '', label: m.maintenance_none() },
								...props.data.editors.map((u) => ({ value: u.id, label: u.name })),
							]}
						/>
					</div>
					<p class="hint">{m.maintenance_hint({ days: REMINDER_NOTICE_DAYS })}</p>
				</Show>
				<Show when={action !== 'stop' && action !== 'complete'}>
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
				<Show when={action === 'complete'}>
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
							min={last ? addDays(last.completedOn, 1) : undefined}
							value={completed()}
							onInput={(e) => setCompleted(e.currentTarget.value)}
						/>
						<Show when={task && isValidIsoDate(completed())}>
							<p class="hint">
								{m.maintenance_next({
									date: formatIsoDay(
										nextMaintenanceDay(completed(), task?.every ?? 1, unit()),
									),
								})}
							</p>
						</Show>
					</div>
					<div class="stack">
						<label class="label-text" for="mt-cost">
							{m.maintenance_cost()}
						</label>
						<input id="mt-cost" class={inputClass} name="cost" inputmode="decimal" />
						<Show when={error()}>
							<p class="error-text">{error()}</p>
						</Show>
					</div>
					<div class="stack">
						<label class="label-text" for="mt-note">
							{m.maintenance_note()}
						</label>
						<textarea class={inputClass} id="mt-note" name="note" maxlength={2000} />
					</div>
					<div class="stack">
						<label class="label-text" for="mt-docs">
							{m.maintenance_docs()}
						</label>
						<MultiCombobox
							id="mt-docs"
							options={(files.data?.attachments ?? []).map((a) => ({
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
