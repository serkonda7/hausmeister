// Create, edit, move and delete locations. The server enforces the rights
// (admins and members write; members delete only empty locations).
import { useQueryClient } from '@tanstack/solid-query'
import { useNavigate } from '@tanstack/solid-router'
import {
	DEFAULT_LOCATION_KIND,
	LOCATION_KINDS,
	type LocationKind,
} from 'shared/src/items/constants'
import type { LocationDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createEffect, createSignal, on, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { LocationSelect } from '~/components/items/location-picker'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Modal } from '~/components/ui/modal'
import { Textarea } from '~/components/ui/textarea'
import { useFormChanges, useUnsavedChanges } from '~/components/unsaved-changes'
import { LOCATION_KIND_ICONS, locationKindLabel } from '~/lib/items/labels'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

export function useRefreshLocations() {
	const qc = useQueryClient()
	return () =>
		Promise.all([
			qc.invalidateQueries({ queryKey: ['locations'] }),
			qc.invalidateQueries({ queryKey: ['items'] }),
		])
}

function KindSelect(props: { id: string; value: LocationKind; name?: string }) {
	return (
		<Combobox
			id={props.id}
			name={props.name ?? 'kind'}
			defaultValue={props.value}
			options={LOCATION_KINDS.map((k) => ({
				value: k,
				label: locationKindLabel(k),
				icon: iconOf(LOCATION_KIND_ICONS[k]),
			}))}
		/>
	)
}

const readForm = (el: HTMLFormElement) => {
	const f = new FormData(el)
	return {
		name: String(f.get('name') ?? ''),
		kind: String(f.get('kind') ?? DEFAULT_LOCATION_KIND) as LocationKind,
		notes: String(f.get('notes') ?? ''),
	}
}

/** Name, parent and kind for a new location; the parent starts at `parentId` (null = top level). */
export function CreateLocationForm(props: {
	parentId: string | null
	idPrefix: string
	title?: string
	onCreated?: () => void
	onCancel?: () => void
}) {
	const refresh = useRefreshLocations()
	const [busy, setBusy] = createSignal(false)
	const [parent, setParent] = createSignal<string | null>(props.parentId)
	let initialParent = props.parentId
	const changes = useFormChanges(() => parent() !== initialParent)
	const requestClose = () =>
		changes.discard(() => {
			initialParent = parent()
			changes.reset()
			props.onCancel?.()
		})
	// Same form instance when navigating between locations: follow the page.
	createEffect(
		on(
			() => props.parentId,
			(value) => {
				initialParent = value
				setParent(value)
			},
			{ defer: true },
		),
	)
	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		const el = e.currentTarget as HTMLFormElement
		const v = readForm(el)
		setBusy(true)
		const r = await runAction(() => rpc.locations.create({ ...v, parentId: parent() }), {
			success: m.locations_created({ name: v.name.trim() }),
		})
		setBusy(false)
		if (r) {
			// Clear only the name; `form.reset()` would blank the comboboxes' text inputs
			// while their selected values stay. Parent and type carry over to the next one.
			const name = el.elements.namedItem('name') as HTMLInputElement
			name.value = ''
			initialParent = parent()
			changes.reset()
			name.focus()
			await refresh()
			props.onCreated?.()
		}
	}
	const Fields = () => (
		<form
			ref={changes.ref}
			class={
				props.onCreated ? 'stack gap-4 location-modal-form' : 'inline-form location-form'
			}
			onSubmit={onSubmit}
		>
			<div class="stack">
				<Label for={`${props.idPrefix}-name`}>{m.locations_name()}</Label>
				<Input
					id={`${props.idPrefix}-name`}
					name="name"
					maxLength={80}
					required
					autocomplete="off"
					data-protonpass-ignore="true"
				/>
			</div>
			<div class="stack">
				<Label for={`${props.idPrefix}-parent`}>{m.locations_parent()}</Label>
				<LocationSelect
					id={`${props.idPrefix}-parent`}
					value={parent()}
					onChange={setParent}
					noneLabel={m.locations_top_level()}
				/>
			</div>
			<div class="stack">
				<Label for={`${props.idPrefix}-kind`}>{m.locations_kind()}</Label>
				<KindSelect id={`${props.idPrefix}-kind`} value={DEFAULT_LOCATION_KIND} />
			</div>
			<DialogActions onCancel={props.onCancel && requestClose}>
				<Button type="submit" disabled={busy()}>
					{m.locations_create()}
				</Button>
			</DialogActions>
		</form>
	)
	return props.title ? (
		<Modal open onClose={requestClose} title={props.title}>
			<Fields />
		</Modal>
	) : (
		<Fields />
	)
}

export function EditLocationDialog(props: { location: LocationDetail }) {
	const refresh = useRefreshLocations()
	const [open, setOpen] = createSignal(false)
	const changes = useFormChanges()
	const requestClose = () => changes.discard(() => setOpen(false))
	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		const v = readForm(e.currentTarget as HTMLFormElement)
		const r = await runAction(() => rpc.locations.update({ id: props.location.id, ...v }), {
			success: m.locations_saved(),
		})
		if (r) {
			setOpen(false)
			await refresh()
		}
	}
	return (
		<>
			<Button variant="outline" onClick={() => setOpen(true)}>
				{m.locations_edit()}
			</Button>
			<Modal open={open()} onClose={requestClose} title={m.locations_edit()}>
				<form ref={changes.ref} class="stack gap-4" onSubmit={onSubmit}>
					<div class="stack">
						<Label for="loc-edit-name">{m.locations_name()}</Label>
						<Input
							id="loc-edit-name"
							name="name"
							maxLength={80}
							required
							value={props.location.name}
						/>
					</div>
					<div class="stack">
						<Label for="loc-edit-kind">{m.locations_kind()}</Label>
						<KindSelect id="loc-edit-kind" value={props.location.kind} />
					</div>
					<div class="stack">
						<Label for="loc-edit-notes">{m.locations_notes()}</Label>
						<Textarea
							id="loc-edit-notes"
							name="notes"
							maxLength={2000}
							value={props.location.notes ?? ''}
						/>
					</div>
					<DialogActions onCancel={requestClose}>
						<Button type="submit">{m.common_save()}</Button>
					</DialogActions>
				</form>
			</Modal>
		</>
	)
}

export function MoveLocationDialog(props: { location: LocationDetail }) {
	const refresh = useRefreshLocations()
	const [open, setOpen] = createSignal(false)
	const [parent, setParent] = createSignal<string | null>(props.location.parentId)
	const discard = useUnsavedChanges(() => open() && parent() !== props.location.parentId)
	const requestClose = () => discard(() => setOpen(false))
	async function submit() {
		const r = await runAction(
			() => rpc.locations.move({ id: props.location.id, parentId: parent() }),
			{ success: m.locations_moved() },
		)
		if (r) {
			setOpen(false)
			await refresh()
		}
	}
	return (
		<>
			<Button
				variant="outline"
				onClick={() => {
					setParent(props.location.parentId)
					setOpen(true)
				}}
			>
				{m.locations_move()}
			</Button>
			<Modal
				open={open()}
				onClose={requestClose}
				title={m.locations_move_title({ name: props.location.name })}
				footer={
					<DialogActions onCancel={requestClose}>
						<Button disabled={parent() === props.location.parentId} onClick={submit}>
							{m.locations_move()}
						</Button>
					</DialogActions>
				}
			>
				<div class="stack">
					<Label for="loc-move-parent">{m.locations_parent()}</Label>
					<LocationSelect
						id="loc-move-parent"
						value={parent()}
						onChange={setParent}
						noneLabel={m.locations_top_level()}
						excludeSubtreeOf={props.location.id}
					/>
				</div>
			</Modal>
		</>
	)
}

export function DeleteLocationButton(props: { location: LocationDetail; isAdmin: boolean }) {
	const refresh = useRefreshLocations()
	const navigate = useNavigate()
	const qc = useQueryClient()
	const notEmpty = () => props.location.totalCount > 0 || props.location.children.length > 0
	return (
		<Show
			when={props.location.canDelete}
			fallback={
				<Show when={props.location.canEdit && notEmpty()}>
					<p class="hint full-row">{m.locations_delete_member_hint()}</p>
				</Show>
			}
		>
			<ConfirmButton
				label={m.locations_delete()}
				question={
					props.isAdmin && notEmpty()
						? m.locations_delete_question_contents({ name: props.location.name })
						: m.locations_delete_question({ name: props.location.name })
				}
				destructive
				variant="destructive"
				size="default"
				onConfirm={async () => {
					const r = await runAction(
						() => rpc.locations.delete({ id: props.location.id }),
						{
							success: m.locations_deleted({ name: props.location.name }),
						},
					)
					if (!r) return
					const parentId = props.location.parentId
					if (parentId)
						await navigate({
							to: '/locations/$locationId',
							params: { locationId: parentId },
						})
					else await navigate({ to: '/locations' })
					qc.removeQueries({ queryKey: ['locations', 'detail', props.location.id] })
					await refresh()
				}}
			/>
		</Show>
	)
}
