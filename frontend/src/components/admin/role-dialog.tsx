// Create or edit a role: its name and what its users may do (shared/src/roles/rights.ts).
import type { RoleRow } from 'backend/src/admin/roles'
import { m } from 'shared/src/paraglide/messages'
import { ROLE_DESCRIPTION_MAX, ROLE_NAME_MAX } from 'shared/src/roles/constants'
import type { Access, Rights, TypeAccess } from 'shared/src/roles/rights'
import { createSignal } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { FormRow } from '~/components/ui/form-row'
import { Input } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { accessLabel, typeAccessLabel } from '~/lib/labels'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

const NEW: Rights = {
	items: 'read',
	map: 'none',
	types: 'none',
	lending: false,
	tags: false,
	links: false,
}
const ACCESS: Access[] = ['none', 'read', 'write']
const TYPES: TypeAccess[] = ['none', 'own', 'all']

const ITEMS_HINT: Record<Access, () => string> = {
	none: m.roles_items_hint_none,
	read: m.roles_items_hint_read,
	write: m.roles_items_hint_write,
}
const MAP_HINT: Record<Access, () => string> = {
	none: m.roles_map_hint_none,
	read: m.roles_map_hint_read,
	write: m.roles_map_hint_write,
}
const TYPES_HINT: Record<TypeAccess, () => string> = {
	none: m.roles_types_hint_none,
	own: m.roles_types_hint_own,
	all: m.roles_types_hint_all,
}

/** Mount it to open it. Without `role` it creates one. */
export function RoleDialog(props: {
	role?: RoleRow
	onClose: () => void
	refresh: () => Promise<void>
}) {
	const before = props.role
	const [name, setName] = createSignal(before?.name ?? '')
	const [description, setDescription] = createSignal(before?.description ?? '')
	const [rights, setRights] = createSignal<Rights>({ ...(before?.rights ?? NEW) })
	const set = (patch: Partial<Rights>) => setRights((r) => ({ ...r, ...patch }))
	const [saving, setSaving] = createSignal(false)

	const start = JSON.stringify([name(), description(), rights()])
	const dirty = () => JSON.stringify([name(), description(), rights()]) !== start
	const discard = useUnsavedChanges(dirty)
	const requestClose = () => {
		if (!saving()) discard(props.onClose)
	}

	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		if (saving()) return
		setSaving(true)
		const input = { name: name(), description: description(), rights: rights() }
		const ok = await runAction(
			async () => {
				if (before) await rpc.admin.updateRole({ id: before.id, ...input })
				else await rpc.admin.createRole(input)
				return true
			},
			{ success: m.roles_saved() },
		)
		setSaving(false)
		if (ok) {
			props.onClose()
			await props.refresh()
		}
	}

	return (
		<Modal
			open
			onClose={requestClose}
			title={before ? m.roles_edit_named({ name: before.name }) : m.roles_add()}
			footer={
				<DialogActions onCancel={requestClose}>
					<Button
						type="submit"
						form="role-form"
						disabled={saving() || !name().trim() || (!!before && !dirty())}
					>
						{m.common_save()}
					</Button>
				</DialogActions>
			}
		>
			<form id="role-form" class="inline-fields stack gap-3" onSubmit={onSubmit}>
				<FormRow id="role-name" label={m.roles_name()} required>
					{(a) => (
						<Input
							{...a}
							value={name()}
							onInput={(e) => setName(e.currentTarget.value)}
							maxLength={ROLE_NAME_MAX}
							autocomplete="off"
						/>
					)}
				</FormRow>
				<FormRow id="role-description" label={m.roles_description()}>
					{(a) => (
						<Input
							{...a}
							value={description()}
							onInput={(e) => setDescription(e.currentTarget.value)}
							maxLength={ROLE_DESCRIPTION_MAX}
							autocomplete="off"
						/>
					)}
				</FormRow>
				<FormRow
					id="role-items"
					label={m.roles_items()}
					hint={ITEMS_HINT[rights().items]()}
				>
					{(a) => (
						<Combobox
							id={a.id}
							describedBy={a['aria-describedby']}
							value={rights().items}
							options={ACCESS.map((v) => ({ value: v, label: accessLabel(v) }))}
							onChange={(v) => v && set({ items: v as Access })}
							required
						/>
					)}
				</FormRow>
				<FormRow id="role-map" label={m.map_access()} hint={MAP_HINT[rights().map]()}>
					{(a) => (
						<Combobox
							id={a.id}
							describedBy={a['aria-describedby']}
							value={rights().map}
							options={ACCESS.map((v) => ({
								value: v,
								label: v === 'none' ? m.roles_map_none() : accessLabel(v),
							}))}
							onChange={(v) => v && set({ map: v as Access })}
							required
						/>
					)}
				</FormRow>
				<FormRow
					id="role-types"
					label={m.roles_types()}
					hint={TYPES_HINT[rights().types]()}
				>
					{(a) => (
						<Combobox
							id={a.id}
							describedBy={a['aria-describedby']}
							value={rights().types}
							options={TYPES.map((v) => ({ value: v, label: typeAccessLabel(v) }))}
							onChange={(v) => v && set({ types: v as TypeAccess })}
							required
						/>
					)}
				</FormRow>
				<div class="stack" role="group" aria-labelledby="role-more">
					<span id="role-more" class="label-text">
						{m.roles_more()}
					</span>
					<div>
						<Checkbox
							label={m.roles_lending()}
							checked={rights().lending}
							onChange={(lending) => set({ lending })}
						/>
						<Checkbox
							label={m.roles_tags()}
							checked={rights().tags}
							onChange={(tags) => set({ tags })}
						/>
						<Checkbox
							label={m.roles_links()}
							checked={rights().links}
							onChange={(links) => set({ links })}
						/>
					</div>
				</div>
			</form>
		</Modal>
	)
}
