// Item relations on the item page: grouped by role ("Passende Teile" with their stock, "Passt zu", "Zubehör" …), with add and remove.
// The server checks every rule again (backend/src/relations/service.ts).

import { useQuery } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { formatNumber } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import {
	RELATION_ROLES,
	type RelationInput,
	type RelationRow,
	relationRoleChoice,
	relationRoleLabel,
	roleToken,
} from 'shared/src/relations/types'
import { formatShortCode } from 'shared/src/short-code'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { ItemPicker } from '~/components/item-types/pickers'
import { TypeIcon } from '~/components/item-types/type-icon'
import { useItemWrite } from '~/components/items/use-item-write'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { statusLabel } from '~/lib/items/labels'
import { itemRelationsQuery } from '~/lib/relations/queries'
import { rpc } from '~/lib/rpc'

/** The stored relation behind a row seen from `itemId`. */
const toInput = (itemId: string, r: RelationRow): RelationInput =>
	r.direction === 'out'
		? { fromItemId: itemId, toItemId: r.other.id, kind: r.kind }
		: { fromItemId: r.other.id, toItemId: itemId, kind: r.kind }

function RelatedRow(props: { itemId: string; row: RelationRow }) {
	const write = useItemWrite()
	const o = () => props.row.other
	return (
		<li class="relation-row" data-testid="relation-row">
			<Link
				to="/items/$itemId"
				params={{ itemId: o().id }}
				class="stack gap-half grow relation-link focus-ring"
			>
				<span class="truncate medium">
					<TypeIcon name={o().typeIcon} class="icon-inline" />
					{o().name}
				</span>
				<span class="truncate fine-print">
					{o().typeName}
					<Show when={o().shortCode}>
						{(code) => (
							<>
								{' '}
								· <span class="mono short-code">{formatShortCode(code())}</span>
							</>
						)}
					</Show>
				</span>
			</Link>
			<div class="cluster gap-1 no-shrink relation-tools">
				<Show when={o().tracking === 'stock' || o().minQuantity != null}>
					<span class="small" data-testid="relation-stock">
						{m.relations_stock({
							quantity: formatNumber(o().quantity, 3),
							unit: o().unit ?? '',
						})}
					</span>
				</Show>
				<Show when={o().lowStock}>
					<Pill tone="warning">{m.items_low_stock_badge()}</Pill>
				</Show>
				<Show when={o().status !== 'available'}>
					<Pill variant="neutral">{statusLabel(o().status)}</Pill>
				</Show>
				<Show when={props.row.canRemove}>
					<ConfirmButton
						label={m.relations_remove()}
						ariaLabel={m.relations_remove_label({ name: o().name })}
						question={m.relations_remove_question({
							role: relationRoleLabel(props.row.kind, props.row.direction),
							name: o().name,
						})}
						confirmLabel={m.relations_remove()}
						variant="ghost"
						onConfirm={() =>
							write(() => rpc.relations.remove(toInput(props.itemId, props.row)), {
								success: m.relations_removed_toast(),
							})
						}
					/>
				</Show>
			</div>
		</li>
	)
}

function AddRelation(props: { itemId: string; itemName: string }) {
	const write = useItemWrite()
	const [open, setOpen] = createSignal(false)
	const [role, setRole] = createSignal(roleToken(RELATION_ROLES[0]!))
	const [other, setOther] = createSignal<string>()
	const discard = useUnsavedChanges(
		() => open() && (!!other() || role() !== roleToken(RELATION_ROLES[0]!)),
	)
	const requestClose = () => discard(() => setOpen(false))
	const [error, setError] = createSignal<string>()
	const [busy, setBusy] = createSignal(false)
	const search = (q: string) => rpc.search.pick({ q, excludeId: props.itemId })

	async function submit() {
		const target = other()
		if (!target) return setError(m.relations_error_pick())
		const r = RELATION_ROLES.find((x) => roleToken(x) === role()) ?? RELATION_ROLES[0]!
		const data: RelationInput =
			r.direction === 'out'
				? { fromItemId: props.itemId, toItemId: target, kind: r.kind }
				: { fromItemId: target, toItemId: props.itemId, kind: r.kind }
		setBusy(true)
		const done = await write(() => rpc.relations.add(data), {
			success: m.relations_added_toast(),
		})
		setBusy(false)
		if (done) setOpen(false)
	}

	return (
		<>
			<Button
				variant="outline"
				onClick={() => {
					setRole(roleToken(RELATION_ROLES[0]!))
					setOther(undefined)
					setError(undefined)
					setOpen(true)
				}}
			>
				{m.relations_add()}
			</Button>
			<Modal
				open={open()}
				onClose={requestClose}
				title={m.relations_add_title({ name: props.itemName })}
				footer={
					<DialogActions onCancel={requestClose}>
						<Button onClick={() => void submit()} disabled={busy()}>
							{m.relations_add_submit()}
						</Button>
					</DialogActions>
				}
			>
				<p class="hint">{m.relations_add_intro()}</p>
				<div class="stack">
					<label for="relation-role" class="label-text">
						{m.relations_role()}
					</label>
					<Combobox
						id="relation-role"
						value={role()}
						options={RELATION_ROLES.map((r) => ({
							value: roleToken(r),
							label: relationRoleChoice(r.kind, r.direction),
						}))}
						onChange={(v) => v && setRole(v)}
					/>
				</div>
				<div class="stack">
					<label for="relation-item" class="label-text">
						{m.relations_other()}
					</label>
					<ItemPicker
						id="relation-item"
						label={m.relations_other()}
						value={other()}
						invalid={!!error()}
						describedBy={error() ? 'relation-item-error' : undefined}
						onChange={(v) => {
							setError(undefined)
							setOther(typeof v === 'string' ? v : undefined)
						}}
						search={search}
					/>
					<Show when={error()}>
						<p id="relation-item-error" class="error-text">
							{error()}
						</p>
					</Show>
				</div>
			</Modal>
		</>
	)
}

/** The "Beziehungen" section; hidden when there is nothing to show and nothing the caller may add. */
export function ItemRelationsSection(props: { itemId: string; itemName: string }) {
	const q = useQuery(() => itemRelationsQuery(props.itemId))
	const groups = createMemo(() => {
		const rows = q.data?.relations ?? []
		return RELATION_ROLES.map((r) => ({
			...r,
			rows: rows.filter((x) => x.kind === r.kind && x.direction === r.direction),
		})).filter((g) => g.rows.length)
	})
	return (
		<Show when={q.data && (q.data.relations.length || q.data.canAdd)}>
			<section class="page-section" aria-labelledby="item-relations">
				<div class="cluster">
					<h2 id="item-relations" class="push-left section-title">
						{m.relations_title()}
					</h2>
					<Show when={q.data?.canAdd}>
						<AddRelation itemId={props.itemId} itemName={props.itemName} />
					</Show>
				</div>
				<Show when={groups().length} fallback={<p class="hint">{m.relations_empty()}</p>}>
					<For each={groups()}>
						{(g) => (
							<div class="stack gap-1">
								<h3 class="subheading">{relationRoleLabel(g.kind, g.direction)}</h3>
								<ul
									class="stack gap-1"
									aria-label={relationRoleLabel(g.kind, g.direction)}
								>
									<For each={g.rows}>
										{(row) => <RelatedRow itemId={props.itemId} row={row} />}
									</For>
								</ul>
							</div>
						)}
					</For>
				</Show>
			</section>
		</Show>
	)
}
