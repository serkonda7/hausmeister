// Stock on the item page and in scan results: the quantity, the minimum, quick −1 / +1 and a dialog for amounts and counts.
// Needs `use` (ItemDetail.permissions.canUse).
// Stock changes need no version.
// On a split item each portion has its own quantity and minimum, and every change names one.
import { SegmentedControl } from '@serkonda7/solid-components'
import { useRouteContext } from '@tanstack/solid-router'
import { formatNumber, parseDecimalDe } from 'shared/src/format'
import { isLowStock, STOCK_ADJUST_REASONS } from 'shared/src/items/constants'
import type { StockPortion } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, type JSX, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { inputClass } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { stockReasonLabel } from '~/lib/items/labels'
import { defaultPortion, orderedPortions, portionKey, portionLabel } from '~/lib/items/portions'
import { rpc } from '~/lib/rpc'
import { useItemWrite } from './use-item-write'

type StockItem = {
	id: string
	name: string
	quantity: number
	unit: string | null
	minQuantity: number | null
}

/** A quantity with its unit, e.g. "2,5 kg". */
export const stockQuantity = (n: number, unit: string | null) =>
	`${formatNumber(n, 3)}${unit ? ` ${unit}` : ''}`

const useUserId = () => {
	const ctx = useRouteContext({ from: '/_authed' })
	return () => ctx().user.id
}

/** A quantity with its minimum and the low pill: the whole stock or one portion. */
function StockLine(props: {
	quantity: number
	minQuantity: number | null
	unit: string | null
	/** Whose portion; without it the line is the whole stock. */
	label?: string
}) {
	return (
		<div class="cluster stock-line">
			<Show when={props.label}>
				<span class="label-text break">{props.label}</span>
			</Show>
			<p class="stat-value" data-testid="stock-qty">
				<Show when={!props.label}>
					<span class="sr-only">{m.stock_current()}: </span>
				</Show>
				{stockQuantity(props.quantity, props.unit)}
			</p>
			<Show when={props.minQuantity !== null}>
				<span class="hint">
					{m.item_min_quantity_short({ n: formatNumber(props.minQuantity ?? 0, 3) })}
				</span>
			</Show>
			<Show when={isLowStock(props)}>
				<Pill tone="warning">{m.items_low_stock_badge()}</Pill>
			</Show>
		</div>
	)
}

export function StockControl(props: {
	item: StockItem
	portions: StockPortion[] | null
	canUse: boolean
	compact?: boolean
	/** More buttons for the row, e.g. to split the stock. */
	actions?: JSX.Element
}) {
	const { write, busy } = useItemWrite()
	const userId = useUserId()
	const target = () => props.portions && defaultPortion(props.portions, userId())
	const rows = createMemo(
		() =>
			new Map(orderedPortions(props.portions ?? [], userId()).map((p) => [portionKey(p), p])),
	)
	// Rows are kept by key, so a refetch doesn't replace the button in use.
	const keys = createMemo(() => Array.from(rows().keys()))

	async function step(delta: number) {
		const portion = target()
		const wasLow = isLowStock(portion ?? props.item)
		await write(
			() =>
				rpc.stock.adjust({
					id: props.item.id,
					delta,
					reason: delta < 0 ? 'used' : 'restocked',
					...(portion ? { portion: portion.userId } : {}),
				}),
			{ success: (r) => (r.lowStock && !wasLow ? m.stock_became_low() : '') },
		)
	}

	const steps = (quantity: () => number, name: () => string) => (
		<>
			<Button
				variant="outline"
				size={props.compact ? 'default' : 'lg'}
				disabled={busy() || quantity() < 1}
				aria-label={m.stock_take_one({ name: name() })}
				onClick={() => void step(-1)}
			>
				−1
			</Button>
			<Button
				variant="outline"
				size={props.compact ? 'default' : 'lg'}
				disabled={busy()}
				aria-label={m.stock_add_one({ name: name() })}
				onClick={() => void step(1)}
			>
				+1
			</Button>
		</>
	)

	return (
		<div class="stack" data-testid="stock-control">
			<Show
				when={props.portions}
				fallback={
					<div aria-live="polite">
						<StockLine
							quantity={props.item.quantity}
							minQuantity={props.item.minQuantity}
							unit={props.item.unit}
						/>
					</div>
				}
			>
				<ul class="divided" aria-label={m.stock_portions()} aria-live="polite">
					<For each={keys()}>
						{(key) => {
							const row = createMemo<StockPortion>((last) => rows().get(key) ?? last!)
							const label = () => portionLabel(row(), userId())
							const isTarget = () => {
								const t = target()
								return !!t && portionKey(t) === key
							}
							return (
								<li class="row stock-portion" data-testid="stock-portion">
									<div class="grow">
										<StockLine
											label={label()}
											quantity={row().quantity}
											minQuantity={row().minQuantity}
											unit={props.item.unit}
										/>
									</div>
									<Show when={props.canUse && isTarget()}>
										<div class="row no-shrink">
											{steps(
												() => row().quantity,
												() => `${props.item.name} (${label()})`,
											)}
										</div>
									</Show>
								</li>
							)
						}}
					</For>
				</ul>
				<p class="medium" data-testid="stock-total">
					{m.stock_total({
						quantity: stockQuantity(props.item.quantity, props.item.unit),
					})}
				</p>
			</Show>
			{/* Whoever may edit may also use, so `actions` needs no row of its own. */}
			<Show when={props.canUse}>
				<div class="cluster">
					<Show when={!props.portions}>
						{steps(
							() => props.item.quantity,
							() => props.item.name,
						)}
					</Show>
					<StockDialog item={props.item} portions={props.portions} />
					{props.actions}
				</div>
			</Show>
		</div>
	)
}

type AdjustReason = (typeof STOCK_ADJUST_REASONS)[number]

/** Asks what happened to the stock. Without `trigger` it brings its own button. */
export function StockDialog(props: {
	item: StockItem
	portions: StockPortion[] | null
	/** Whose portion is chosen when the dialog opens (`portionKey`); default: own, else shared. */
	initialPortion?: string
	/** Chosen when the dialog opens; the amount then has the focus. */
	initialReason?: AdjustReason
	/** The button that opens the dialog. */
	trigger?: (open: () => void) => JSX.Element
}) {
	const initialReason = () => props.initialReason ?? 'used'
	const { write, busy } = useItemWrite()
	const userId = useUserId()
	const [open, setOpen] = createSignal(false)
	const [portion, setPortion] = createSignal<string>()
	const [openedWith, setOpenedWith] = createSignal<string>()
	const [reason, setReason] = createSignal<AdjustReason>(initialReason())
	const [amount, setAmount] = createSignal('')
	const [note, setNote] = createSignal('')
	const discard = useUnsavedChanges(
		() =>
			open() &&
			(reason() !== initialReason() || portion() !== openedWith() || !!amount() || !!note()),
	)
	const requestClose = () => discard(() => setOpen(false))
	const [error, setError] = createSignal<string>()

	const choices = createMemo(() =>
		orderedPortions(props.portions ?? [], userId()).map((p) => ({
			value: portionKey(p),
			label: portionLabel(p, userId()),
		})),
	)
	const chosen = () => props.portions?.find((p) => portionKey(p) === portion())
	const [tried, setTried] = createSignal(false)
	const portionError = () => tried() && !!props.portions && !chosen()

	const amountLabel = () =>
		reason() === 'counted'
			? m.stock_amount_counted()
			: reason() === 'used'
				? m.stock_amount_used()
				: m.stock_amount_added()

	function openDialog() {
		setReason(initialReason())
		setAmount('')
		setNote('')
		setError(undefined)
		setTried(false)
		const preferred = props.portions && defaultPortion(props.portions, userId())
		const first = props.initialPortion ?? (preferred ? portionKey(preferred) : undefined)
		setOpenedWith(first)
		setPortion(first)
		setOpen(true)
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault()
		// With neither an own nor a shared portion nothing is preselected.
		setTried(true)
		if (portionError()) return
		const whose = chosen()
		const n = parseDecimalDe(amount())
		if (n === null || n < 0 || (reason() !== 'counted' && n === 0)) {
			setError(m.stock_error_amount())
			document.getElementById('stock-amount')?.focus()
			return
		}
		setError(undefined)
		const r = await write(
			() =>
				rpc.stock.adjust({
					id: props.item.id,
					reason: reason(),
					note: note().trim() || null,
					...(whose ? { portion: whose.userId } : {}),
					...(reason() === 'counted'
						? { quantity: n }
						: { delta: reason() === 'used' ? -n : n }),
				}),
			{ success: m.stock_saved() },
		)
		if (r) setOpen(false)
	}

	return (
		<>
			{props.trigger?.(openDialog) ?? (
				<Button variant="secondary" onClick={openDialog}>
					{m.stock_adjust()}
				</Button>
			)}
			<Modal
				open={open()}
				onClose={requestClose}
				title={m.stock_adjust_title({ name: props.item.name })}
				footer={
					<DialogActions onCancel={requestClose}>
						<Button type="submit" form="stock-form" disabled={busy()}>
							{m.common_save()}
						</Button>
					</DialogActions>
				}
			>
				<form id="stock-form" class="stack gap-4" noValidate onSubmit={submit}>
					<Show when={props.portions}>
						<div class="stack">
							<label id="stock-portion-label" for="stock-portion" class="label-text">
								{m.stock_portion()}
							</label>
							<Show
								when={choices().length <= 4}
								fallback={
									<Combobox
										id="stock-portion"
										value={portion() ?? ''}
										options={choices()}
										invalid={portionError()}
										describedBy={
											portionError() ? 'stock-portion-error' : undefined
										}
										onChange={(v) => v && setPortion(v)}
									/>
								}
							>
								<SegmentedControl
									class="portion-choice"
									labelledBy="stock-portion-label"
									name="stock-portion"
									layout="grid"
									options={choices()}
									value={portion()}
									onChange={setPortion}
								/>
							</Show>
							<Show when={portionError()}>
								<p id="stock-portion-error" class="error-text">
									{m.stock_error_portion_required()}
								</p>
							</Show>
						</div>
					</Show>
					<div class="stack">
						<span id="stock-reason" class="label-text">
							{m.stock_reason()}
						</span>
						<SegmentedControl
							labelledBy="stock-reason"
							name="stock-reason"
							layout="grid"
							options={STOCK_ADJUST_REASONS.map((r) => ({
								value: r,
								label: stockReasonLabel(r),
							}))}
							value={reason()}
							onChange={setReason}
						/>
					</div>
					<div class="stack">
						<label for="stock-amount" class="label-text">
							{amountLabel()}
							<Show when={props.item.unit}> ({props.item.unit})</Show>
						</label>
						<input
							id="stock-amount"
							class={inputClass}
							inputmode="decimal"
							autocomplete="off"
							autofocus={props.initialReason !== undefined}
							value={amount()}
							onInput={(e) => setAmount(e.currentTarget.value)}
							aria-invalid={error() ? true : undefined}
							aria-describedby={error() ? 'stock-amount-error' : 'stock-amount-hint'}
						/>
						<Show
							when={error()}
							fallback={
								<p id="stock-amount-hint" class="hint">
									{m.stock_now({
										quantity: stockQuantity(
											(chosen() ?? props.item).quantity,
											props.item.unit,
										),
									})}
								</p>
							}
						>
							<p id="stock-amount-error" class="error-text">
								{error()}
							</p>
						</Show>
					</div>
					<div class="stack">
						<label for="stock-note" class="label-text">
							{m.stock_note()}
						</label>
						<input
							id="stock-note"
							class={inputClass}
							maxLength={200}
							value={note()}
							onInput={(e) => setNote(e.currentTarget.value)}
						/>
					</div>
				</form>
			</Modal>
		</>
	)
}
