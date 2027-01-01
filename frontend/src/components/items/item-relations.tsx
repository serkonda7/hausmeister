// Item relations on the item page: grouped by role ("Passende Teile" with their stock, "Passt zu", "Zubehör" …), with add and remove.
// The server checks every rule again (backend/src/relations/service.ts).

import { useQuery } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { formatNumber } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import {
	RELATION_ROLES,
	type RelationInput,
	relationRoleChoice,
	relationRoleLabel,
	type RelationRow,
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
import { Icon } from '~/components/ui/icons'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { statusLabel } from '~/lib/items/labels'
import { itemRelationsQuery } from '~/lib/relations/queries'
import { rpc } from '~/lib/rpc'
import { steadyData } from '~/lib/steady-data'

/** The stored relation between `itemId` and `otherId`, seen from `itemId`. */
const relationInput = (
	itemId: string,
	r: Pick<RelationRow, 'direction' | 'kind'>,
	otherId: string,
): RelationInput =>
	r.direction === 'out'
		? { fromItemId: itemId, toItemId: otherId, kind: r.kind }
		: { fromItemId: otherId, toItemId: itemId, kind: r.kind }

function RelatedRow(props: { itemId: string; row: RelationRow }) {
	const { write } = useItemWrite()
	const o = () => props.row.other
	return (
		<li class="relation-row" data-testid="relation-row">
			<div class="cluster grow gap-1">
				<Link
					to="/items/$itemId"
					params={{ itemId: o().id }}
					class="stack gap-half relation-link focus-ring"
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
				<div class="cluster gap-1">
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
				</div>
			</div>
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
					size="icon"
					onConfirm={() =>
						write(
							() =>
								rpc.relations.remove(
									relationInput(props.itemId, props.row, o().id),
								),
							{
								success: m.relations_removed_toast(),
							},
						)
					}
				>
					<Icon name="x" size={16} />
				</ConfirmButton>
			</Show>
		</li>
	)
}

function AddRelation(props: { itemId: string; itemName: string }) {
	const { write, busy } = useItemWrite()
	const [open, setOpen] = createSignal(false)
	const [role, setRole] = createSignal(roleToken(RELATION_ROLES[0]!))
	const [other, setOther] = createSignal<string>()
	const discard = useUnsavedChanges(
		() => open() && (!!other() || role() !== roleToken(RELATION_ROLES[0]!)),
	)
	const requestClose = () => discard(() => setOpen(false))
	const [error, setError] = createSignal<string>()
	const search = (q: string) => rpc.search.pick({ q, excludeId: props.itemId })

	async function submit() {
		const target = other()
		if (!target) return setError(m.relations_error_pick())
		const r = RELATION_ROLES.find((x) => roleToken(x) === role()) ?? RELATION_ROLES[0]!
		const done = await write(() => rpc.relations.add(relationInput(props.itemId, r, target)), {
			success: m.relations_added_toast(),
		})
		if (done) setOpen(false)
	}

	return (
		<>
			<Button
				variant="outline"
				size="sm"
				aria-label={m.relations_add()}
				onClick={() => {
					setRole(roleToken(RELATION_ROLES[0]!))
					setOther(undefined)
					setError(undefined)
					setOpen(true)
				}}
			>
				<Icon name="plus" size={16} />
				{m.common_add()}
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
	const data = steadyData(q)
	const groups = createMemo(() => {
		const rows = data()?.relations ?? []
		return RELATION_ROLES.map((r) => ({
			...r,
			rows: rows.filter((x) => x.kind === r.kind && x.direction === r.direction),
		})).filter((g) => g.rows.length)
	})
	return (
		<Show when={data()?.relations.length || data()?.canAdd}>
			<section class="page-section" aria-labelledby="item-relations">
				<div class="cluster">
					<h2 id="item-relations" class="push-left section-title">
						{m.relations_title()}
					</h2>
					<Show when={data()?.canAdd}>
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
