// One loan with the actions the caller may take (LoanRow.actions): approve, decline, hand over, return, withdraw, change the due date.
// Used on the item page and the loans overview.
import { useQueryClient } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { formatIsoDay, isoDayInBerlin } from 'shared/src/format'
import type { LoanListRow, LoanRow } from 'shared/src/loans/types'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, type JSX, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { TypeIcon } from '~/components/item-types/type-icon'
import { useItemWrite } from '~/components/items/use-item-write'
import { Button } from '~/components/ui/button'
import { DialogActions } from '~/components/ui/dialog-actions'
import { inputClass } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { loanStatusLabel, loanSummary } from '~/lib/loans/labels'
import { rpc } from '~/lib/rpc'

/** useItemWrite plus the inbox (loan answers notify people). */
export function useLoanWrite() {
	const write = useItemWrite()
	const qc = useQueryClient()
	return async <T,>(fn: () => Promise<T>, success: string) => {
		const r = await write(fn, { success })
		if (r !== undefined) void qc.invalidateQueries({ queryKey: ['notifications'] })
		return r
	}
}

/** A date field for due dates ('YYYY-MM-DD'; empty = none). */
export function DueField(props: {
	id: string
	value: string
	onInput: (v: string) => void
	label?: string
}) {
	return (
		<div class="stack">
			<label for={props.id} class="label-text">
				{props.label ?? m.loans_due_label()}
			</label>
			<input
				id={props.id}
				type="date"
				class={inputClass}
				min={isoDayInBerlin()}
				value={props.value}
				onInput={(e) => props.onInput(e.currentTarget.value)}
			/>
		</div>
	)
}

function DueDialog(props: { loan: LoanRow }) {
	const write = useLoanWrite()
	const [open, setOpen] = createSignal(false)
	const [due, setDue] = createSignal('')
	const discard = useUnsavedChanges(() => open() && due() !== (props.loan.dueOn ?? ''))
	const requestClose = () => discard(() => setOpen(false))
	const [busy, setBusy] = createSignal(false)
	async function save() {
		setBusy(true)
		const r = await write(
			() => rpc.loans.setDue({ loanId: props.loan.id, dueOn: due() || null }),
			m.loans_due_saved(),
		)
		setBusy(false)
		if (r) setOpen(false)
	}
	return (
		<>
			<Button
				variant="outline"
				size="sm"
				onClick={() => {
					setDue(props.loan.dueOn ?? '')
					setOpen(true)
				}}
			>
				{m.loans_action_due()}
			</Button>
			<Modal
				open={open()}
				onClose={requestClose}
				title={m.loans_action_due()}
				footer={
					<DialogActions onCancel={requestClose}>
						<Button disabled={busy()} onClick={save}>
							{m.common_save()}
						</Button>
					</DialogActions>
				}
			>
				<DueField id={`due-${props.loan.id}`} value={due()} onInput={setDue} />
			</Modal>
		</>
	)
}

export function LoanActionButtons(props: { loan: LoanRow; itemName: string }) {
	const write = useLoanWrite()
	const a = () => props.loan.actions
	const id = () => props.loan.id
	return (
		<div class="cluster">
			<Show when={a().approve}>
				<Button
					size="sm"
					onClick={() =>
						void write(
							() => rpc.loans.approve({ loanId: id(), handOver: true }),
							m.loans_lent_toast({ name: props.itemName }),
						)
					}
				>
					{m.loans_action_approve_hand_over()}
				</Button>
				<Button
					size="sm"
					variant="outline"
					onClick={() =>
						void write(
							() => rpc.loans.approve({ loanId: id() }),
							m.loans_approved_toast(),
						)
					}
				>
					{m.loans_action_approve()}
				</Button>
			</Show>
			<Show when={a().handOver}>
				<Button
					size="sm"
					onClick={() =>
						void write(
							() => rpc.loans.handOver({ loanId: id() }),
							props.loan.mine
								? m.loans_borrowed_toast({ name: props.itemName })
								: m.loans_lent_toast({ name: props.itemName }),
						)
					}
				>
					{props.loan.mine ? m.loans_action_picked_up() : m.loans_action_hand_over()}
				</Button>
			</Show>
			<Show when={a().return}>
				<Button
					size="sm"
					onClick={() =>
						void write(
							() => rpc.loans.return({ loanId: id() }),
							m.loans_returned_toast({ name: props.itemName }),
						)
					}
				>
					{m.loans_action_return()}
				</Button>
			</Show>
			<Show when={a().decline}>
				<ConfirmButton
					label={m.loans_action_decline()}
					question={m.loans_decline_question({ name: props.loan.borrower.name })}
					onConfirm={() =>
						write(() => rpc.loans.decline({ loanId: id() }), m.loans_declined_toast())
					}
				/>
			</Show>
			<Show when={a().cancel}>
				<ConfirmButton
					label={m.loans_action_cancel()}
					question={m.loans_cancel_question({ name: props.itemName })}
					onConfirm={() =>
						write(() => rpc.loans.cancel({ loanId: id() }), m.loans_cancelled_toast())
					}
				/>
			</Show>
			<Show when={a().changeDue}>
				<DueDialog loan={props.loan} />
			</Show>
		</div>
	)
}

/** A loan as a card: who, how much, until when, status, note, actions. */
export function LoanCard(props: {
	framed?: boolean
	loan: LoanRow
	itemName: string
	title?: JSX.Element
	stock?: boolean
	unit?: string | null
}) {
	const l = () => props.loan
	return (
		<li
			class={props.framed ? 'stack card gap-2 loan-card' : 'stack list-row gap-2'}
			data-testid="loan"
		>
			<Show when={props.title}>{props.title}</Show>
			<div class="cluster">
				<span class="grow break">
					{loanSummary(l(), { stock: props.stock, unit: props.unit })}
				</span>
				<Pill
					variant={l().status === 'out' || l().overdue ? 'accent' : 'neutral'}
					tone={l().overdue ? 'destructive' : undefined}
				>
					{l().overdue ? m.loans_overdue() : loanStatusLabel(l())}
				</Pill>
			</div>
			<Show when={l().note}>
				<p class="pre-line hint">{l().note}</p>
			</Show>
			<Show when={l().requestedBy && l().status === 'requested' && !l().mine}>
				<p class="hint">
					{m.loans_requested_at({
						date: formatIsoDay(isoDayInBerlin(l().createdAt)),
					})}
				</p>
			</Show>
			<LoanActionButtons loan={l()} itemName={props.itemName} />
		</li>
	)
}

/** A loan of the overview, with a link to its item (when visible). */
export function LoanListCard(props: { loan: LoanListRow; framed?: boolean }) {
	const it = () => props.loan.item
	return (
		<LoanCard
			framed={props.framed}
			loan={props.loan}
			itemName={it().name}
			stock={props.loan.quantity !== 1}
			title={
				<p class="medium">
					<TypeIcon name={it().typeIcon} class="icon-inline" />
					<Show when={it().visible} fallback={<span>{it().name}</span>}>
						<Link to="/items/$itemId" params={{ itemId: it().id }} class="hover-link">
							{it().name}
						</Link>
					</Show>
				</p>
			}
		/>
	)
}
