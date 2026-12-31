// Multi-select in item lists (<ItemResults selectable>): the selection, the
// sticky action bar and the dialogs to move and tag the selected items. Only
// loaded rows count as selected, so nothing hidden is ever acted on.

import { useNavigate, useRouteContext } from '@tanstack/solid-router'
import { BULK_ITEMS_MAX } from 'shared/src/items/constants'
import { itemsErrorText, parseItemsError } from 'shared/src/items/errors'
import type { ItemListRow, ItemPage } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createEffect, createMemo, createSignal, type JSX, on, Show, Suspense } from 'solid-js'
import { Portal } from 'solid-js/web'
import { Button } from '~/components/ui/button'
import { MultiCombobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { Modal } from '~/components/ui/modal'
import { showToast } from '~/components/ui/toast'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { itemCountText } from '~/lib/items/labels'
import { labelItemsTarget } from '~/lib/label-selection'
import { rpc } from '~/lib/rpc'
import { LocationPicker, type Placement, placementInput } from './location-picker'
import { TagInput } from './tag-input'
import { useItemWrite, useRefreshItems } from './use-item-write'

/** What one labels page takes (backend/src/labels). */
const LABELS_MAX = 400

export type Selection = ReturnType<typeof createSelection>

/**
 * `pages`: the loaded pages. `resetKey`: the list's filters; a change clears the
 * selection. `settled`: the rows are complete, so ids not among them are dropped.
 */
export function createSelection(
	pages: () => ItemPage[],
	resetKey: () => string,
	settled: () => boolean,
) {
	const context = useRouteContext({ from: '/_authed' })
	const [active, setActive] = createSignal(false)
	const [ids, setIds] = createSignal<ReadonlySet<string>>(new Set())
	// Browsing and loading more pages needs no flattened copy of the inventory.
	const rows = createMemo(() => (active() ? pages().flatMap((p) => p.items) : []))
	const selected = createMemo(() => {
		const picked = ids()
		return picked.size ? rows().filter((r) => picked.has(r.id)) : []
	})
	createEffect(on(resetKey, () => setIds(new Set<string>()), { defer: true }))
	createEffect(() => {
		if (!active() || !settled()) return
		const current = rows()
		setIds((previous) => {
			if (!previous.size) return previous
			const loaded = new Set(current.map((r) => r.id))
			const kept = [...previous].filter((id) => loaded.has(id))
			return kept.length === previous.size ? previous : new Set(kept)
		})
	})
	const writes = () => can(context().user, 'items.write')
	const canMove = createMemo(
		() => writes() || pages().some((p) => p.items.some((r) => r.level !== 'view')),
	)
	return {
		active,
		selected,
		has: (id: string) => ids().has(id),
		toggle(id: string) {
			const next = new Set(ids())
			if (!next.delete(id)) next.add(id)
			setIds(next)
		},
		allSelected: () => rows().length > 0 && selected().length === rows().length,
		selectAll: () => setIds(new Set(rows().map((r) => r.id))),
		deselect(remove: readonly ItemListRow[]) {
			const next = new Set(ids())
			for (const r of remove) next.delete(r.id)
			setIds(next)
		},
		clear: () => setIds(new Set<string>()),
		start: () => setActive(true),
		finish() {
			setActive(false)
			setIds(new Set<string>())
		},
		canMove,
		/** Tags need `edit`, which only roles that write items ever get. */
		canTag: writes,
		canLabel: writes,
		/** False: there is no action to offer, so no reason to select. */
		available: () => writes() || canMove(),
	}
}

export function SelectionBar(props: { selection: Selection }) {
	const navigate = useNavigate()
	const [dialog, setDialog] = createSignal<'move' | 'tags'>()
	const s = () => props.selection
	const count = () => s().selected().length
	const overBulk = () => count() > BULK_ITEMS_MAX
	const printLabels = () => {
		const { item, state } = labelItemsTarget(
			s()
				.selected()
				.map((r) => r.id),
		)
		void navigate({ to: '/labels', search: { item, location: [] }, state })
	}
	return (
		<div
			class="save-bar save-bar-sticky selection-bar stack gap-2"
			role="region"
			aria-label={m.items_bulk_bar()}
		>
			<div class="row gap-1">
				<span class="push-left medium" role="status">
					{m.items_bulk_count({ count: count() })}
				</span>
				<Button
					variant="ghost"
					onClick={() => (s().allSelected() ? s().clear() : s().selectAll())}
				>
					{s().allSelected() ? m.items_bulk_clear() : m.items_bulk_select_all()}
				</Button>
				<Button variant="ghost" onClick={() => s().finish()}>
					{m.items_bulk_done()}
				</Button>
			</div>
			<div class="row gap-2 selection-actions">
				<Show when={s().canMove()}>
					<Button disabled={!count() || overBulk()} onClick={() => setDialog('move')}>
						{m.items_bulk_move()}
					</Button>
				</Show>
				<Show when={s().canTag()}>
					<Button disabled={!count() || overBulk()} onClick={() => setDialog('tags')}>
						{m.items_bulk_tags()}
					</Button>
				</Show>
				<Show when={s().canLabel()}>
					<Button disabled={!count() || count() > LABELS_MAX} onClick={printLabels}>
						{m.items_bulk_labels()}
					</Button>
				</Show>
			</div>
			<Show when={overBulk() && (s().canMove() || s().canTag())}>
				<p class="hint">{m.items_bulk_limit({ max: BULK_ITEMS_MAX })}</p>
			</Show>
			<Show when={count() > LABELS_MAX && s().canLabel()}>
				<p class="hint">{m.items_bulk_labels_limit({ max: LABELS_MAX })}</p>
			</Show>
			{/* Like the item actions: stays in the top layer outside the sticky bar. */}
			<Portal>
				<Show when={dialog() === 'move'}>
					<MoveDialog selection={s()} onClose={() => setDialog(undefined)} />
				</Show>
				<Show when={dialog() === 'tags'}>
					<TagDialog selection={s()} onClose={() => setDialog(undefined)} />
				</Show>
			</Portal>
		</div>
	)
}

type DialogProps = { selection: Selection; onClose: () => void }

/** Runs a bulk write; errors name the item that stopped it. */
function createBulkWrite(selection: Selection) {
	const { write, busy } = useItemWrite()
	const refresh = useRefreshItems()
	async function run(
		fn: (items: { id: string; version: number }[]) => Promise<{ count: number }>,
		success: (count: number) => string,
	) {
		const rows = selection.selected()
		const r = await write(() => fn(rows.map(({ id, version }) => ({ id, version }))), {
			onError: (err) => {
				const { code, detail } = parseItemsError(err)
				const row = rows.find((x) => x.id === detail)
				if (!row) return false
				// A version conflict already reloads (useItemWrite).
				if (code !== 'VERSION_CONFLICT') void refresh()
				showToast({
					title: m.items_bulk_error_item({ name: row.name, error: itemsErrorText(err) }),
					variant: 'error',
				})
				return true
			},
		})
		if (!r) return
		showToast({ title: success(r.count), variant: 'success' })
		selection.finish()
	}
	return { run, busy }
}

const NAMED_MAX = 5

function names(rows: ItemListRow[]) {
	const named = rows
		.slice(0, NAMED_MAX)
		.map((r) => r.name)
		.join(', ')
	const more = rows.length - NAMED_MAX
	return more > 0 ? m.items_bulk_and_more({ names: named, count: more }) : named
}

/** Selected items the caller may not change this way, with a way to drop them. */
function Blocked(props: {
	selection: Selection
	rows: ItemListRow[]
	text: (names: string) => string
}) {
	return (
		<Show when={props.rows.length}>
			<div class="note note-danger stack gap-2" role="alert">
				<p class="break">{props.text(names(props.rows))}</p>
				<Button
					variant="outline"
					class="self-start"
					onClick={() => props.selection.deselect(props.rows)}
				>
					{m.items_bulk_deselect()}
				</Button>
			</div>
		</Show>
	)
}

function BulkDialog(props: {
	title: string
	confirm: string
	disabled: boolean
	dirty: () => boolean
	onConfirm: () => void
	onClose: () => void
	children: JSX.Element
}) {
	const discard = useUnsavedChanges(() => props.dirty())
	const close = () => discard(props.onClose)
	return (
		<Modal
			open
			onClose={close}
			title={props.title}
			footer={
				<DialogActions onCancel={close}>
					<Button disabled={props.disabled} onClick={() => props.onConfirm()}>
						{props.confirm}
					</Button>
				</DialogActions>
			}
		>
			{/* The pickers' queries must not suspend the page behind the dialog. */}
			<Suspense fallback={<p class="hint">{m.common_loading()}</p>}>
				<div class="stack gap-4 inline-fields">{props.children}</div>
			</Suspense>
		</Modal>
	)
}

function MoveDialog(props: DialogProps) {
	const [place, setPlace] = createSignal<Placement>({ locationId: null, containerItemId: null })
	// Nothing is preselected: "no location" for many items must be a choice.
	const [chosen, setChosen] = createSignal(false)
	const { run, busy } = createBulkWrite(props.selection)
	const rows = () => props.selection.selected()
	const blocked = createMemo(() => rows().filter((r) => r.level === 'view'))
	const submit = () =>
		run(
			(items) => rpc.items.bulkMove({ items, ...placementInput(place()) }),
			(count) =>
				count
					? m.items_bulk_moved({ items: itemCountText(count) })
					: m.items_bulk_moved_none(),
		)
	return (
		<BulkDialog
			title={m.items_bulk_move_title({ count: rows().length })}
			confirm={m.item_action_move_confirm()}
			disabled={
				busy() ||
				!chosen() ||
				place().containerItemId === '' ||
				!rows().length ||
				!!blocked().length
			}
			dirty={chosen}
			onConfirm={() => void submit()}
			onClose={props.onClose}
		>
			<Blocked
				selection={props.selection}
				rows={blocked()}
				text={(names) => m.items_bulk_blocked_move({ names })}
			/>
			<LocationPicker
				id="bulk-place"
				compact
				value={place()}
				onChange={(p) => {
					setPlace(p)
					setChosen(true)
				}}
			/>
			<p class="hint">{m.items_bulk_move_hint()}</p>
		</BulkDialog>
	)
}

function TagDialog(props: DialogProps) {
	const [add, setAdd] = createSignal<string[]>([])
	const [remove, setRemove] = createSignal<string[]>([])
	const { run, busy } = createBulkWrite(props.selection)
	const rows = () => props.selection.selected()
	const blocked = createMemo(() =>
		rows().filter((r) => r.level !== 'edit' && r.level !== 'manage'),
	)
	const present = createMemo(() => {
		const names = new Set(rows().flatMap((r) => r.tags.map((t) => t.name)))
		return [...names]
			.sort((a, b) => a.localeCompare(b, 'de'))
			.map((name) => ({ value: name, label: name }))
	})
	const dirty = () => add().length > 0 || remove().length > 0
	const submit = () =>
		run(
			(items) => rpc.items.bulkTag({ items, add: add(), remove: remove() }),
			(count) =>
				count
					? m.items_bulk_tagged({ items: itemCountText(count) })
					: m.items_bulk_tagged_none(),
		)
	return (
		<BulkDialog
			title={m.items_bulk_tag_title({ count: rows().length })}
			confirm={m.common_save()}
			disabled={busy() || !dirty() || !rows().length || !!blocked().length}
			dirty={dirty}
			onConfirm={() => void submit()}
			onClose={props.onClose}
		>
			<Blocked
				selection={props.selection}
				rows={blocked()}
				text={(names) => m.items_bulk_blocked_tags({ names })}
			/>
			<div class="stack">
				<label for="bulk-tags-add" class="label-text">
					{m.items_bulk_tag_add()}
				</label>
				<TagInput id="bulk-tags-add" value={add()} onChange={setAdd} />
			</div>
			<div class="stack">
				<label for="bulk-tags-remove" class="label-text">
					{m.items_bulk_tag_remove()}
				</label>
				<MultiCombobox
					id="bulk-tags-remove"
					values={remove()}
					options={present()}
					onChange={setRemove}
					disabled={!present().length}
				/>
				<Show when={!present().length}>
					<p class="hint">{m.items_bulk_tag_none()}</p>
				</Show>
			</div>
		</BulkDialog>
	)
}
