// Stock on the item page and in scan results: the quantity, the minimum, quick −1 / +1 and a dialog for amounts and counts.
// Needs `use` (ItemDetail.permissions.canUse).
// Stock changes need no version.
import { SegmentedControl } from '@serkonda7/solid-components'
import { formatNumber, parseDecimalDe } from 'shared/src/format'
import { isLowStock, STOCK_ADJUST_REASONS } from 'shared/src/items/constants'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, type JSX, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { DialogActions } from '~/components/ui/dialog-actions'
import { inputClass } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { stockReasonLabel } from '~/lib/items/labels'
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

export function StockControl(props: { item: StockItem; canUse: boolean; compact?: boolean }) {
	const { write, busy } = useItemWrite()
	const low = () => isLowStock(props.item)

	async function step(delta: number) {
		const wasLow = low()
		await write(
			() =>
				rpc.stock.adjust({
					id: props.item.id,
					delta,
					reason: delta < 0 ? 'used' : 'restocked',
				}),
			{ success: (r) => (r.lowStock && !wasLow ? m.stock_became_low() : '') },
		)
	}

	return (
		<div class="stack" data-testid="stock-control">
			<div class="cluster stock-line">
				<p class="stat-value" aria-live="polite" data-testid="stock-qty">
					<span class="sr-only">{m.stock_current()}: </span>
					{stockQuantity(props.item.quantity, props.item.unit)}
				</p>
				<Show when={props.item.minQuantity !== null}>
					<span class="hint">
						{m.item_min_quantity_short({
							n: formatNumber(props.item.minQuantity ?? 0, 3),
						})}
					</span>
				</Show>
				<Show when={low()}>
					<Pill tone="warning">{m.items_low_stock_badge()}</Pill>
				</Show>
			</div>
			<Show when={props.canUse}>
				<div class="cluster">
					<Button
						variant="outline"
						size={props.compact ? 'default' : 'lg'}
						disabled={busy() || props.item.quantity < 1}
						aria-label={m.stock_take_one({ name: props.item.name })}
						onClick={() => void step(-1)}
					>
						−1
					</Button>
					<Button
						variant="outline"
						size={props.compact ? 'default' : 'lg'}
						disabled={busy()}
						aria-label={m.stock_add_one({ name: props.item.name })}
						onClick={() => void step(1)}
					>
						+1
					</Button>
					<StockDialog item={props.item} />
				</div>
			</Show>
		</div>
	)
}

type AdjustReason = (typeof STOCK_ADJUST_REASONS)[number]

/** Asks what happened to the stock. Without `trigger` it brings its own button. */
export function StockDialog(props: {
	item: StockItem
	/** Chosen when the dialog opens; the amount then has the focus. */
	initialReason?: AdjustReason
	/** The button that opens the dialog. */
	trigger?: (open: () => void) => JSX.Element
}) {
	const initialReason = () => props.initialReason ?? 'used'
	const { write, busy } = useItemWrite()
	const [open, setOpen] = createSignal(false)
	const [reason, setReason] = createSignal<AdjustReason>(initialReason())
	const [amount, setAmount] = createSignal('')
	const [note, setNote] = createSignal('')
	const discard = useUnsavedChanges(
		() => open() && (reason() !== initialReason() || !!amount() || !!note()),
	)
	const requestClose = () => discard(() => setOpen(false))
	const [error, setError] = createSignal<string>()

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
		setOpen(true)
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault()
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
											props.item.quantity,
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
