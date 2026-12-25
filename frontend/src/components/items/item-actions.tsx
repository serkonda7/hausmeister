// Actions on the item page, each shown only at the level that allows it
// (ItemDetail.permissions): move and status (use), change type (edit), owner,
// visibility and delete (manage), duplicate (may create items). Every write sends the version it read; on
// VERSION_CONFLICT the item is reloaded and the user told.
import { SegmentedControl } from '@serkonda7/solid-components'
import { createForm } from '@tanstack/solid-form'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { useNavigate } from '@tanstack/solid-router'
import type { SessionUser } from 'backend/src/auth/rpc'
import type { ItemStatus } from 'shared/src/items/constants'
import { parseItemsError } from 'shared/src/items/errors'
import type { ItemDetail, TypeChangeResult } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createMemo, createSignal, For, Match, Show, Switch } from 'solid-js'
import { Portal } from 'solid-js/web'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { AttributeFields } from '~/components/item-types/attribute-fields'
import { typeOptions } from '~/components/item-types/type-options'
import { ShareLinks } from '~/components/share/share-links'
import { TransferForm } from '~/components/transfers/transfer'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { Icon } from '~/components/ui/icons'
import { Modal } from '~/components/ui/modal'
import { useChangeScope, useUnsavedChanges } from '~/components/unsaved-changes'
import { itemTypeQuery, itemTypesQuery } from '~/lib/item-types/queries'
import { statusLabel } from '~/lib/items/labels'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { itemTransferQuery } from '~/lib/transfers/queries'
import { applyAttributeErrors } from './item-form'
import { ItemSharing } from './item-sharing'
import { containerName, LocationPicker, type Placement, placementInput } from './location-picker'
import { OwnerSelect, type OwnerValue } from './owner-picker'
import { StatusField } from './status-field'
import { useItemWrite, useRefreshItems } from './use-item-write'
import { VisibilityChoice } from './visibility-choice'

type Action = 'status' | 'type' | 'owner' | 'access' | 'delete'
type DetailProps = { detail: ItemDetail; user: SessionUser }
type DialogProps = { detail: ItemDetail; onClose: () => void }

export function ItemActionMenu(props: DetailProps) {
	const [action, select] = createSignal<Action>()
	const close = () => select(undefined)
	const perms = () => props.detail.permissions
	const navigate = useNavigate()
	const pending = useQuery(() => itemTransferQuery(props.detail.item.id))
	const canOffer = () => perms().canTransfer && pending.isSuccess && !pending.data
	const ownerLabel = () =>
		perms().canChangeOwner ? m.item_action_owner() : m.transfers_action_start()
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					variant="ghost"
					size="icon"
					aria-label={m.item_actions()}
					title={m.item_actions()}
				>
					<Icon name="dots-vertical" />
				</DropdownMenuTrigger>
				<DropdownMenuContent>
					<Show when={perms().canUse && !perms().canEdit}>
						<DropdownMenuItem onSelect={() => select('status')}>
							{m.item_action_status()}
						</DropdownMenuItem>
					</Show>
					<Show when={perms().canEdit}>
						<DropdownMenuItem onSelect={() => select('type')}>
							{m.item_action_type()}
						</DropdownMenuItem>
					</Show>
					<Show when={can(props.user, 'items.write')}>
						<DropdownMenuItem
							onSelect={() =>
								void navigate({
									to: '/items/new',
									search: { from: props.detail.item.id },
								})
							}
						>
							{m.item_action_duplicate()}
						</DropdownMenuItem>
					</Show>
					<Show when={perms().canChangeOwner || canOffer()}>
						<DropdownMenuItem onSelect={() => select('owner')}>
							{ownerLabel()}
						</DropdownMenuItem>
					</Show>
					<Show when={perms().canManage}>
						<DropdownMenuItem onSelect={() => select('access')}>
							{m.item_action_access()}
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem class="danger" onSelect={() => select('delete')}>
							{m.item_action_delete()}
						</DropdownMenuItem>
					</Show>
				</DropdownMenuContent>
			</DropdownMenu>
			{/* Keep native dialogs in the top layer when a form query suspends the route. */}
			<Portal>
				<Show when={action() === 'status'}>
					<StatusAction detail={props.detail} onClose={close} />
				</Show>
				<Show when={action() === 'type' && perms().canEdit}>
					<TypeAction detail={props.detail} onClose={close} />
				</Show>
				<Show when={action() === 'owner' && (perms().canChangeOwner || canOffer())}>
					<OwnershipDialog
						detail={props.detail}
						user={props.user}
						canOffer={canOffer()}
						onClose={close}
					/>
				</Show>
				<Show when={action() === 'access' && perms().canManage}>
					<AccessDialog detail={props.detail} user={props.user} onClose={close} />
				</Show>
				<Show when={action() === 'delete' && perms().canManage}>
					<DeleteAction detail={props.detail} onClose={close} />
				</Show>
			</Portal>
		</>
	)
}

function OwnershipDialog(props: DetailProps & DialogProps & { canOffer: boolean }) {
	const [mode, setMode] = createSignal<'direct' | 'offer'>('direct')
	const direct = () => props.detail.permissions.canChangeOwner
	const { Scope, discard } = useChangeScope()
	return (
		<Scope>
			<Modal
				open
				onClose={() => discard(props.onClose)}
				title={
					direct()
						? m.item_action_owner()
						: m.transfers_start_title({ name: props.detail.item.name })
				}
			>
				<div class="stack gap-4">
					<Show when={direct() && props.canOffer}>
						<SegmentedControl
							ariaLabel={m.item_action_owner()}
							value={mode()}
							onChange={(next) => discard(() => setMode(next))}
							options={[
								{ value: 'direct', label: m.item_owner_direct() },
								{ value: 'offer', label: m.transfers_action_start_confirm() },
							]}
						/>
					</Show>
					<Show
						when={direct() && (!props.canOffer || mode() === 'direct')}
						fallback={<TransferForm {...props} />}
					>
						<OwnerForm {...props} />
					</Show>
				</div>
			</Modal>
		</Scope>
	)
}

function AccessDialog(props: DetailProps & DialogProps) {
	const [mode, setMode] = createSignal<'visibility' | 'share' | 'link'>('visibility')
	const { Scope, discard } = useChangeScope()
	return (
		<Scope>
			<Modal open onClose={() => discard(props.onClose)} title={m.item_action_access()}>
				<div class="stack gap-4">
					<Show when={props.detail.grants}>
						<SegmentedControl
							ariaLabel={m.item_action_access()}
							value={mode()}
							onChange={(next) => discard(() => setMode(next))}
							options={[
								{ value: 'visibility' as const, label: m.item_action_visibility() },
								{ value: 'share' as const, label: m.item_share() },
								...(can(props.user, 'links')
									? [{ value: 'link' as const, label: m.share_link_tab() }]
									: []),
							]}
						/>
					</Show>
					<Switch fallback={<VisibilityForm {...props} />}>
						<Match when={mode() === 'share' && props.detail.grants}>
							{(g) => (
								<ItemSharing
									itemId={props.detail.item.id}
									itemName={props.detail.item.name}
									grants={g()}
									owner={props.detail.owner}
									meId={props.user.id}
								/>
							)}
						</Match>
						<Match when={mode() === 'link'}>
							<ShareLinks target={{ kind: 'item', id: props.detail.item.id }} />
						</Match>
					</Switch>
				</div>
			</Modal>
		</Scope>
	)
}

export function MoveAction(props: { detail: ItemDetail }) {
	const { write, busy } = useItemWrite()
	const [open, setOpen] = createSignal(false)
	const initial = (): Placement => ({
		locationId: props.detail.item.locationId,
		containerItemId: props.detail.item.containerItemId,
	})
	const [place, setPlace] = createSignal<Placement>(initial())
	const discard = useUnsavedChanges(
		() =>
			open() &&
			(place().locationId !== initial().locationId ||
				place().containerItemId !== initial().containerItemId),
	)
	const requestClose = () => discard(() => setOpen(false))
	async function submit() {
		const it = props.detail.item
		const r = await write(
			() => rpc.items.move({ id: it.id, version: it.version, ...placementInput(place()) }),
			{ success: m.item_moved() },
		)
		if (r) setOpen(false)
	}
	return (
		<>
			<Button
				variant="outline"
				onClick={() => {
					setPlace(initial())
					setOpen(true)
				}}
			>
				{m.item_action_move()}
			</Button>
			<Modal
				title={m.item_action_move()}
				open={open()}
				onClose={requestClose}
				footer={
					<DialogActions onCancel={requestClose}>
						<Button
							disabled={busy() || place().containerItemId === ''}
							onClick={submit}
						>
							{m.item_action_move_confirm()}
						</Button>
					</DialogActions>
				}
			>
				<LocationPicker
					id="move-place"
					value={place()}
					onChange={setPlace}
					excludeItemId={props.detail.item.id}
					containerName={containerName(props.detail)}
				/>
			</Modal>
		</>
	)
}

function StatusAction(props: DialogProps) {
	const { write, busy } = useItemWrite()
	const [status, setStatus] = createSignal<ItemStatus>(props.detail.item.status)
	const discard = useUnsavedChanges(() => status() !== props.detail.item.status)
	const requestClose = () => discard(props.onClose)
	async function submit() {
		const it = props.detail.item
		const r = await write(
			() => rpc.items.setStatus({ id: it.id, version: it.version, status: status() }),
			{ success: m.item_status_changed({ status: statusLabel(status()) }) },
		)
		if (r) props.onClose()
	}
	return (
		<Modal
			open
			onClose={requestClose}
			title={m.item_action_status()}
			footer={
				<DialogActions onCancel={requestClose}>
					<Button
						disabled={busy() || status() === props.detail.item.status}
						onClick={submit}
					>
						{m.common_save()}
					</Button>
				</DialogActions>
			}
		>
			<StatusField
				id="quick-status"
				detail={props.detail}
				value={status()}
				onChange={setStatus}
			/>
		</Modal>
	)
}

function TypeAction(props: DialogProps) {
	const { write, busy } = useItemWrite()
	const types = useQuery(() => itemTypesQuery(false))
	const [to, setTo] = createSignal('')
	const [preview, setPreview] = createSignal<Extract<TypeChangeResult, { status: 'preview' }>>()
	const target = useQuery(() => ({ ...itemTypeQuery(to()), enabled: !!to() }))
	const form = createForm(() => ({
		defaultValues: { attributes: {} as Record<string, unknown> },
		onSubmit: ({ value }) => confirm(value.attributes),
	}))
	const oldLabel = (k: string) =>
		props.detail.type.effectiveFields.find((f) => f.key === k)?.label ?? k
	const newLabel = (k: string) =>
		target.data?.effectiveFields.find((f) => f.key === k)?.label ?? k
	const missingFields = createMemo(() =>
		(target.data?.effectiveFields ?? []).filter((f) =>
			preview()?.plan.missingRequired.includes(f.key),
		),
	)

	const discard = useUnsavedChanges(() => !!to())
	const requestClose = () => discard(props.onClose)
	async function loadPreview() {
		const it = props.detail.item
		const r = await write(() =>
			rpc.items.changeType({ id: it.id, version: it.version, typeId: to() }),
		)
		if (r?.status === 'preview') setPreview(r)
	}

	async function confirm(values: Record<string, unknown>) {
		const it = props.detail.item
		const extra = Object.fromEntries(
			Object.entries(values).filter(([k]) => preview()?.plan.missingRequired.includes(k)),
		)
		const r = await write(
			() =>
				rpc.items.changeType({
					id: it.id,
					version: it.version,
					typeId: to(),
					confirm: true,
					attributes: extra,
				}),
			{
				success: m.item_type_changed({ type: target.data?.name ?? '' }),
				onError: (err) => {
					const p = parseItemsError(err)
					if (p.code === 'ATTRIBUTES_INVALID')
						applyAttributeErrors(form, p.fieldErrors, { idPrefix: 'type-attr' })
					if (p.code === 'VERSION_CONFLICT') setPreview(undefined)
					return false
				},
			},
		)
		if (r?.status === 'saved') {
			props.onClose()
		}
	}

	const List = (p: {
		title: string
		keys: string[]
		label: (k: string) => string
		testId: string
	}) => (
		<Show when={p.keys.length}>
			<div class="stack gap-1" data-testid={p.testId}>
				<h3 class="label-text">{p.title}</h3>
				<ul class="bullets small">
					<For each={p.keys}>{(k) => <li>{p.label(k)}</li>}</For>
				</ul>
			</div>
		</Show>
	)

	return (
		<Modal
			open
			onClose={requestClose}
			title={m.item_action_type()}
			footer={
				<DialogActions onCancel={requestClose}>
					<Show
						when={preview()}
						fallback={
							<Button disabled={!to() || busy()} onClick={loadPreview}>
								{m.item_type_preview()}
							</Button>
						}
					>
						<Button disabled={busy()} onClick={() => void form.handleSubmit()}>
							{m.item_type_confirm()}
						</Button>
					</Show>
				</DialogActions>
			}
		>
			<div class="stack">
				<p class="hint">{m.item_type_change_intro()}</p>
				<label for="type-change-to" class="label-text">
					{m.item_type_new()}
				</label>
				<Combobox
					id="type-change-to"
					value={to()}
					options={typeOptions(types.data ?? [], (t) => t.id !== props.detail.type.id)}
					emptyLabel={m.item_type_pick()}
					onChange={(v) => {
						setTo(v)
						setPreview(undefined)
					}}
				/>
			</div>
			<Show when={preview()}>
				{(p) => (
					<div class="soft-box gap-3" data-testid="type-preview" aria-live="polite">
						<p class="small">
							{m.item_type_preview_intro({ type: target.data?.name ?? '' })}
						</p>
						<List
							title={m.item_type_kept()}
							keys={p().plan.kept}
							label={newLabel}
							testId="plan-kept"
						/>
						<List
							title={m.item_type_converted()}
							keys={p().plan.converted}
							label={newLabel}
							testId="plan-converted"
						/>
						<List
							title={m.item_type_legacy()}
							keys={p().plan.legacy}
							label={oldLabel}
							testId="plan-legacy"
						/>
						<List
							title={m.item_type_removed()}
							keys={p().plan.removed}
							label={oldLabel}
							testId="plan-removed"
						/>
						<Show
							when={
								!p().plan.kept.length &&
								!p().plan.converted.length &&
								!p().plan.legacy.length &&
								!p().plan.removed.length
							}
						>
							<p class="hint">{m.item_type_nothing_to_move()}</p>
						</Show>
						<Show when={missingFields().length}>
							<div class="stack">
								<h3 class="label-text">{m.item_type_missing()}</h3>
								<AttributeFields
									typeId={to()}
									form={form}
									fields={missingFields()}
									idPrefix="type-attr"
								/>
							</div>
						</Show>
					</div>
				)}
			</Show>
		</Modal>
	)
}

function OwnerForm(props: DialogProps & DetailProps) {
	const { write, busy } = useItemWrite()
	const current = (): OwnerValue => ({
		ownerKind: props.detail.owner.kind,
		ownerId: props.detail.owner.id,
	})
	const [owner, setOwner] = createSignal<OwnerValue>(current())
	const discard = useUnsavedChanges(
		() => owner().ownerKind !== current().ownerKind || owner().ownerId !== current().ownerId,
	)
	const requestClose = () => discard(props.onClose)
	async function submit() {
		const it = props.detail.item
		const r = await write(
			() => rpc.items.changeOwner({ id: it.id, version: it.version, owner: owner() }),
			{ success: m.item_owner_changed() },
		)
		if (r) props.onClose()
	}
	return (
		<div class="stack gap-4">
			<div class="stack">
				<label for="owner-change" class="label-text">
					{m.item_field_owner()}
				</label>
				<OwnerSelect
					id="owner-change"
					user={props.user}
					value={owner()}
					onChange={setOwner}
					currentName={props.detail.owner.name}
					describedBy="owner-change-hint"
				/>
				<Show
					when={
						owner().ownerKind === 'household' &&
						props.detail.item.visibility === 'private'
					}
				>
					<p id="owner-change-hint" class="hint">
						{m.item_owner_household_visibility()}
					</p>
				</Show>
			</div>
			<DialogActions onCancel={requestClose}>
				<Button disabled={busy()} onClick={submit}>
					{m.common_save()}
				</Button>
			</DialogActions>
		</div>
	)
}

function VisibilityForm(props: DialogProps) {
	const { write, busy } = useItemWrite()
	const [v, setV] = createSignal(props.detail.item.visibility)
	const discard = useUnsavedChanges(() => v() !== props.detail.item.visibility)
	const requestClose = () => discard(props.onClose)
	async function submit() {
		const it = props.detail.item
		const r = await write(
			() => rpc.items.setVisibility({ id: it.id, version: it.version, visibility: v() }),
			{ success: m.item_visibility_changed() },
		)
		if (r) props.onClose()
	}
	return (
		<div class="stack gap-4">
			<VisibilityChoice
				name="visibility-change"
				value={v()}
				onChange={setV}
				householdOwned={props.detail.owner.kind === 'household'}
			/>
			<DialogActions onCancel={requestClose}>
				<Button disabled={busy() || v() === props.detail.item.visibility} onClick={submit}>
					{m.common_save()}
				</Button>
			</DialogActions>
		</div>
	)
}

function DeleteAction(props: DialogProps) {
	const qc = useQueryClient()
	const refresh = useRefreshItems()
	const navigate = useNavigate()
	return (
		<Show
			when={!props.detail.lent}
			fallback={
				<Modal open onClose={props.onClose} title={m.item_action_delete()}>
					<p>{m.items_error_lent()}</p>
				</Modal>
			}
		>
			<ConfirmDialog
				label={m.item_action_delete()}
				question={m.item_delete_question({ name: props.detail.item.name })}
				destructive
				open
				onClose={props.onClose}
				onConfirm={async () => {
					const it = props.detail.item
					const r = await runAction(
						() => rpc.items.delete({ id: it.id, version: it.version }),
						{
							success: m.item_deleted({ name: it.name }),
							onError: (err) => {
								if (parseItemsError(err).code === 'VERSION_CONFLICT') void refresh()
								return false
							},
						},
					)
					if (!r) return
					await navigate({ to: '/items', replace: true })
					qc.removeQueries({ queryKey: ['items', 'detail', it.id] })
					await refresh()
				}}
			/>
		</Show>
	)
}
