// "Aufteilen": who holds which part of a stock item, each with its own minimum. Needs `edit`.
import { useQuery } from '@tanstack/solid-query'
import { formatNumber, parseDecimalDe } from 'shared/src/format'
import { STOCK_PORTIONS_MAX } from 'shared/src/items/constants'
import { parseItemsError } from 'shared/src/items/errors'
import type { SplitStockInput } from 'shared/src/items/inputs'
import type { StockPortion } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { createStore, produce } from 'solid-js/store'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { inputClass } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { orderedPortions, portionKey, portionLabel } from '~/lib/items/portions'
import { principalsQuery } from '~/lib/items/queries'
import { rpc } from '~/lib/rpc'
import { steadyData } from '~/lib/steady-data'
import { stockQuantity } from './stock-control'
import { useItemWrite } from './use-item-write'

type SplitItem = {
	id: string
	name: string
	version: number
	quantity: number
	unit: string | null
	minQuantity: number | null
}

type Field = 'quantity' | 'minQuantity'
type Row = {
	userId: string | null
	name: string
	quantity: string
	minQuantity: string
	errors: Partial<Record<Field, string>>
}

const plain = (n: number | null) => (n === null ? '' : formatNumber(n, 6))

const row = (
	userId: string | null,
	name: string,
	quantity = 0,
	minQuantity: number | null = null,
): Row => ({
	userId,
	name,
	quantity: plain(quantity),
	minQuantity: plain(minQuantity),
	errors: {},
})

/** An amount field's value: null when empty, undefined when it isn't a valid amount. */
function amount(text: string) {
	if (!text.trim()) return null
	const n = parseDecimalDe(text)
	return n === null || n < 0 || n > 1e9 ? undefined : n
}

const inputId = (r: Row, field: Field) => `split-${portionKey(r)}-${field}`

export function SplitDialog(props: {
	item: SplitItem
	portions: StockPortion[] | null
	userId: string
}) {
	const { write, busy } = useItemWrite()
	const [open, setOpen] = createSignal(false)
	const [rows, setRows] = createStore<Row[]>([])
	const [initial, setInitial] = createSignal('')
	/** The version the rows were filled from: a later change must not be overwritten. */
	const [version, setVersion] = createSignal(0)
	const [conflict, setConflict] = createSignal(false)

	const snapshot = () => JSON.stringify(rows.map((r) => [r.userId, r.quantity, r.minQuantity]))
	const discard = useUnsavedChanges(() => open() && snapshot() !== initial())
	const requestClose = () => discard(() => setOpen(false))

	const principals = useQuery(() => ({ ...principalsQuery(), enabled: open() }))
	const people = steadyData(principals)
	const candidates = createMemo(() => {
		const taken = new Set(rows.map((r) => r.userId))
		return (people()?.users ?? [])
			.filter((u) => !taken.has(u.id))
			.map((u) => ({
				value: u.id,
				label:
					u.id === props.userId
						? m.item_owner_me({ name: u.displayName })
						: u.displayName,
			}))
	})
	const full = () => rows.length >= STOCK_PORTIONS_MAX
	const hasShared = () => rows.some((r) => r.userId === null)
	const total = () => rows.reduce((sum, r) => sum + (amount(r.quantity) ?? 0), 0)

	function init() {
		const { item, portions } = props
		setRows(
			portions
				? orderedPortions(portions, props.userId).map((p) =>
						row(p.userId, p.name, p.quantity, p.minQuantity),
					)
				: [row(null, '', item.quantity, item.minQuantity), row(props.userId, '')],
		)
		setInitial(snapshot())
		setVersion(item.version)
		setConflict(false)
	}
	function openDialog() {
		init()
		setOpen(true)
	}

	const add = (userId: string | null) =>
		setRows(
			produce((list) => {
				const name = people()?.users.find((u) => u.id === userId)?.displayName
				list.push(row(userId, name ?? ''))
			}),
		)

	function fail(index: number, field: Field) {
		setRows(index, 'errors', field, m.stock_error_amount())
		document.getElementById(inputId(rows[index]!, field))?.focus()
	}

	/** Takes a portion out; its stock moves to the shared one so nothing gets lost. */
	function remove(index: number) {
		const r = rows[index]!
		const quantity = amount(r.quantity)
		if (quantity === undefined) return fail(index, 'quantity')
		if (r.userId !== null && quantity) {
			const shared = rows.findIndex((x) => x.userId === null)
			if (shared < 0) add(null)
			const target = shared < 0 ? rows.length - 1 : shared
			const before = amount(rows[target]!.quantity)
			if (before === undefined) return fail(target, 'quantity')
			setRows(target, 'quantity', plain((before ?? 0) + quantity))
		}
		setRows(produce((list) => list.splice(index, 1)))
		document.getElementById(inputId(rows[0]!, 'quantity'))?.focus()
	}

	async function send(portions: SplitStockInput['portions'], success: string) {
		const r = await write(
			() => rpc.stock.split({ id: props.item.id, version: version(), portions }),
			{
				success,
				onError: (err) => {
					if (parseItemsError(err).code === 'VERSION_CONFLICT') setConflict(true)
				},
			},
		)
		if (r) setOpen(false)
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault()
		let first: string | undefined
		const portions = rows.map((r, i) => {
			const quantity = amount(r.quantity)
			const minQuantity = amount(r.minQuantity)
			const errors: Row['errors'] = {}
			if (quantity === null || quantity === undefined)
				errors.quantity = m.stock_error_amount()
			if (minQuantity === undefined) errors.minQuantity = m.stock_error_amount()
			setRows(i, 'errors', { quantity: errors.quantity, minQuantity: errors.minQuantity })
			const field = errors.quantity ? 'quantity' : errors.minQuantity && 'minQuantity'
			if (field) first ??= inputId(r, field)
			return { userId: r.userId, quantity: quantity ?? 0, minQuantity: minQuantity ?? null }
		})
		if (first) {
			document.getElementById(first)?.focus()
			return
		}
		await send(portions, m.stock_split_saved())
	}

	const field = (r: Row, index: () => number, name: Field, label: string) => (
		<div class="stack">
			<label for={inputId(r, name)} class="label-text">
				{label}
			</label>
			<input
				id={inputId(r, name)}
				class={inputClass}
				inputmode="decimal"
				autocomplete="off"
				value={r[name]}
				onInput={(e) => {
					setRows(index(), name, e.currentTarget.value)
					setRows(index(), 'errors', name, undefined)
				}}
				aria-invalid={r.errors[name] ? true : undefined}
				aria-describedby={r.errors[name] ? `${inputId(r, name)}-error` : undefined}
			/>
			<Show when={r.errors[name]}>
				<p id={`${inputId(r, name)}-error`} class="error-text">
					{r.errors[name]}
				</p>
			</Show>
		</div>
	)

	return (
		<>
			<Button variant="ghost" onClick={openDialog}>
				{props.portions ? m.stock_split_change() : m.stock_split_start()}
			</Button>
			<Modal
				open={open()}
				onClose={requestClose}
				title={m.stock_split_title({ name: props.item.name })}
				footer={
					<DialogActions onCancel={requestClose}>
						<Button type="submit" form="split-form" disabled={busy() || conflict()}>
							{m.common_save()}
						</Button>
					</DialogActions>
				}
			>
				<form
					id="split-form"
					class="stack gap-4 inline-fields"
					noValidate
					onSubmit={submit}
				>
					<Show when={conflict()}>
						<div class="stack" role="alert">
							<p class="error-text">{m.stock_split_conflict()}</p>
							<div>
								<Button variant="outline" onClick={init}>
									{m.item_conflict_reload()}
								</Button>
							</div>
						</div>
					</Show>
					<ul class="divided">
						<For each={rows}>
							{(r, index) => {
								const label = () => portionLabel(r, props.userId)
								// The shared portion has nowhere to move its stock to.
								const kept = () => r.userId === null && amount(r.quantity) !== 0
								return (
									<li class="stack split-portion" data-testid="split-portion">
										<div role="group" aria-label={label()} class="stack">
											<div class="row">
												<span class="medium grow break">{label()}</span>
												<Show when={rows.length > 1}>
													<Button
														variant="ghost"
														size="sm"
														disabled={kept()}
														aria-label={m.common_remove_named({
															label: label(),
														})}
														aria-describedby={
															kept() ? 'split-shared-hint' : undefined
														}
														onClick={() => remove(index())}
													>
														{m.common_remove()}
													</Button>
												</Show>
											</div>
											{field(
												r,
												index,
												'quantity',
												props.item.unit
													? `${m.item_field_quantity()} (${props.item.unit})`
													: m.item_field_quantity(),
											)}
											{field(
												r,
												index,
												'minQuantity',
												m.item_field_min_quantity(),
											)}
											<Show when={kept() && rows.length > 1}>
												<p id="split-shared-hint" class="hint">
													{m.stock_split_shared_hint()}
												</p>
											</Show>
										</div>
									</li>
								)
							}}
						</For>
					</ul>
					<div class="stack">
						<p class="medium" data-testid="split-total">
							{m.stock_total({ quantity: stockQuantity(total(), props.item.unit) })}
						</p>
						<Show when={rows.length > 1}>
							<p class="hint">{m.stock_split_remove_hint()}</p>
						</Show>
					</div>
					<Show when={!full()}>
						<div class="stack">
							<label for="split-add" class="label-text">
								{m.stock_split_add()}
							</label>
							<Combobox
								id="split-add"
								value=""
								options={candidates()}
								placeholder={m.item_share_pick()}
								onChange={(id) => id && add(id)}
							/>
						</div>
					</Show>
					<div class="cluster">
						<Show when={!full() && !hasShared()}>
							<Button variant="outline" onClick={() => add(null)}>
								{m.stock_split_add_shared()}
							</Button>
						</Show>
						<Show when={props.portions}>
							<ConfirmButton
								variant="ghost"
								size="default"
								label={m.stock_split_end()}
								question={m.stock_split_end_question({
									quantity: stockQuantity(props.item.quantity, props.item.unit),
								})}
								onConfirm={() => send([], m.stock_split_ended())}
							/>
						</Show>
					</div>
				</form>
			</Modal>
		</>
	)
}
