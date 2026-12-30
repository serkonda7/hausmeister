// One loan with the actions the caller may take (LoanRow.actions): approve, decline, hand over, return, withdraw, change the due date.
// Used on the item page and the loans overview.
import { DropdownMenu, type DropdownMenuItem } from '@serkonda7/solid-components'
import { formatIsoDay, isoDayInBerlin } from 'shared/src/format'
import type { LoanListRow, LoanRow } from 'shared/src/loans/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, type JSX, Show, untrack } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { ItemTitleLink } from '~/components/items/item-title-link'
import { useItemWrite } from '~/components/items/use-item-write'
import { Button, buttonVariants } from '~/components/ui/button'
import { DialogActions } from '~/components/ui/dialog-actions'
import { Icon, iconOf } from '~/components/ui/icons'
import { inputClass } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { loanStatusLabel, loanSummary } from '~/lib/loans/labels'
import { rpc } from '~/lib/rpc'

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

function DueDialog(props: { loan: LoanRow; onClose: () => void }) {
	const { write, busy } = useItemWrite({ inbox: true })
	const initial = untrack(() => props.loan.dueOn ?? '')
	const [due, setDue] = createSignal(initial)
	const discard = useUnsavedChanges(() => due() !== initial)
	const requestClose = () => discard(props.onClose)
	async function save() {
		const r = await write(
			() => rpc.loans.setDue({ loanId: props.loan.id, dueOn: due() || null }),
			{ success: m.loans_due_saved() },
		)
		if (r) props.onClose()
	}
	return (
		<Modal
			open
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
	)
}

type LoanDialog = 'due' | 'decline' | 'cancel'

/** Dialogs of the actions that ask first; `open` names the one that is shown. */
function LoanDialogs(props: {
	loan: LoanRow
	itemName: string
	open: LoanDialog | undefined
	onClose: () => void
}) {
	const { write } = useItemWrite({ inbox: true })
	const id = () => props.loan.id
	return (
		<>
			<Show when={props.open === 'due'}>
				<DueDialog loan={props.loan} onClose={props.onClose} />
			</Show>
			<ConfirmDialog
				label={m.loans_action_decline()}
				question={m.loans_decline_question({ name: props.loan.borrower.name })}
				open={props.open === 'decline'}
				onClose={props.onClose}
				onConfirm={() =>
					write(() => rpc.loans.decline({ loanId: id() }), {
						success: m.loans_declined_toast(),
					})
				}
			/>
			<ConfirmDialog
				label={m.loans_action_cancel()}
				question={m.loans_cancel_question({ name: props.itemName })}
				open={props.open === 'cancel'}
				onClose={props.onClose}
				onConfirm={() =>
					write(() => rpc.loans.cancel({ loanId: id() }), {
						success: m.loans_cancelled_toast(),
					})
				}
			/>
		</>
	)
}

/** The next steps of a loan, then `extra` actions as plain buttons. */
function LoanActionButtons(props: { loan: LoanRow; itemName: string; extra: DropdownMenuItem[] }) {
	const { write } = useItemWrite({ inbox: true })
	const a = () => props.loan.actions
	const id = () => props.loan.id
	return (
		<div class="cluster">
			<Show when={a().approve}>
				<Button
					size="sm"
					onClick={() =>
						void write(() => rpc.loans.approve({ loanId: id(), handOver: true }), {
							success: m.loans_lent_toast({ name: props.itemName }),
						})
					}
				>
					{m.loans_action_approve_hand_over()}
				</Button>
				<Button
					size="sm"
					variant="outline"
					onClick={() =>
						void write(() => rpc.loans.approve({ loanId: id() }), {
							success: m.loans_approved_toast(),
						})
					}
				>
					{m.loans_action_approve()}
				</Button>
			</Show>
			<Show when={a().handOver}>
				<Button
					size="sm"
					onClick={() =>
						void write(() => rpc.loans.handOver({ loanId: id() }), {
							success: props.loan.mine
								? m.loans_borrowed_toast({ name: props.itemName })
								: m.loans_lent_toast({ name: props.itemName }),
						})
					}
				>
					{props.loan.mine ? m.loans_action_picked_up() : m.loans_action_hand_over()}
				</Button>
			</Show>
			<Show when={a().return}>
				<Button
					size="sm"
					onClick={() =>
						void write(() => rpc.loans.return({ loanId: id() }), {
							success: m.loans_returned_toast({ name: props.itemName }),
						})
					}
				>
					{m.loans_action_return()}
				</Button>
			</Show>
			<For each={props.extra}>
				{(action) => (
					<Button size="sm" variant="outline" onClick={action.onSelect}>
						{action.label}
					</Button>
				)}
			</For>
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
	const [dialog, setDialog] = createSignal<LoanDialog>()
	const actions = createMemo(() => {
		const a = l().actions
		const decline: DropdownMenuItem = {
			label: m.loans_action_decline(),
			icon: iconOf('x'),
			onSelect: () => setDialog('decline'),
		}
		const more: DropdownMenuItem[] = []
		if (a.changeDue)
			more.push({
				label: m.loans_action_due(),
				icon: iconOf('calendar'),
				onSelect: () => setDialog('due'),
			})
		// Declining answers an open request, so it stays beside approving.
		if (a.decline && !a.approve) more.push(decline)
		if (a.cancel)
			more.push({
				label: m.loans_action_cancel(),
				icon: iconOf('x'),
				onSelect: () => setDialog('cancel'),
			})
		const answer = a.decline && a.approve ? [decline] : []
		// A menu for one action would only add a tap.
		return more.length > 1
			? { buttons: answer, menu: more }
			: { buttons: [...answer, ...more], menu: [] }
	})
	const hasButtons = () => {
		const a = l().actions
		return a.approve || a.handOver || a.return || actions().buttons.length > 0
	}
	return (
		<li
			class={props.framed ? 'stack card gap-2 loan-card' : 'stack list-row gap-2'}
			data-testid="loan"
		>
			<Show when={props.title}>{props.title}</Show>
			<div class="row">
				<span class="grow break">
					{loanSummary(l(), { stock: props.stock, unit: props.unit })}
				</span>
				<Pill
					variant={l().status === 'out' || l().overdue ? 'accent' : 'neutral'}
					tone={l().overdue ? 'destructive' : undefined}
				>
					{l().overdue ? m.loans_overdue() : loanStatusLabel(l())}
				</Pill>
				<DropdownMenu
					class={buttonVariants({ variant: 'ghost', size: 'icon' })}
					ariaLabel={m.loans_actions({
						item: props.itemName,
						borrower: l().borrower.name,
					})}
					title={m.item_actions()}
					items={actions().menu}
				>
					<Icon name="dots-vertical" size={16} />
				</DropdownMenu>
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
			<Show when={hasButtons()}>
				<LoanActionButtons loan={l()} itemName={props.itemName} extra={actions().buttons} />
			</Show>
			<LoanDialogs
				loan={l()}
				itemName={props.itemName}
				open={dialog()}
				onClose={() => setDialog(undefined)}
			/>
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
			title={<ItemTitleLink item={it()} />}
		/>
	)
}
