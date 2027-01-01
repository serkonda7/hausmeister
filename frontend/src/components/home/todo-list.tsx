// Start page: everything that waits for the user (loans, transfers, maintenance, upcoming dates) in one list, each with its next step.
import { useQuery } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import type { SessionUser } from 'backend/src/auth/rpc'
import { isoDayInBerlin } from 'shared/src/format'
import type { LoanListRow } from 'shared/src/loans/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import type { TransferListRow } from 'shared/src/transfers/types'
import { createMemo, createSignal, For, type JSX, Match, Show, Switch } from 'solid-js'
import { unwrap } from 'solid-js/store'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { TypeIcon } from '~/components/item-types/type-icon'
import { useLoanSteps } from '~/components/loans/use-loan-steps'
import { useTransferSteps } from '~/components/transfers/use-transfer-steps'
import { Button } from '~/components/ui/button'
import { Pill } from '~/components/ui/pill'
import { type MaintenanceRow, type TodoAction, type TodoRow, todoRows } from '~/lib/home-todo'
import { loanOverviewQuery } from '~/lib/loans/queries'
import { todoMaintenanceQuery } from '~/lib/maintenance/queries'
import { upcomingDatesQuery } from '~/lib/reminders/queries'
import { runAction } from '~/lib/run-action'
import { steadyData } from '~/lib/steady-data'
import { transferOverviewQuery } from '~/lib/transfers/queries'

const SHOWN = 6

function RowButton(props: {
	label: string
	itemName: string
	ghost?: boolean
	disabled?: boolean
	onClick: () => void
}) {
	return (
		<Button
			size="sm"
			variant={props.ghost ? 'ghost' : 'outline'}
			aria-label={`${props.label}: ${props.itemName}`}
			disabled={props.disabled}
			onClick={() => props.onClick()}
		>
			{props.label}
		</Button>
	)
}

/** Decline (asks first) and agree. */
function AnswerButtons(props: {
	itemName: string
	busy: boolean
	decline?: { label: string; question: string; run: () => unknown }
	agree?: { label: string; run: () => unknown }
}) {
	const [asking, setAsking] = createSignal(false)
	return (
		<>
			<Show when={props.decline}>
				{(d) => (
					<>
						<RowButton
							ghost
							label={d().label}
							itemName={props.itemName}
							disabled={props.busy}
							onClick={() => setAsking(true)}
						/>
						<ConfirmDialog
							label={d().label}
							question={d().question}
							open={asking()}
							onClose={() => setAsking(false)}
							onConfirm={() => d().run()}
						/>
					</>
				)}
			</Show>
			<Show when={props.agree}>
				{(a) => (
					<RowButton
						label={a().label}
						itemName={props.itemName}
						disabled={props.busy}
						onClick={() => void a().run()}
					/>
				)}
			</Show>
		</>
	)
}

function LoanButtons(props: { loan: LoanListRow; kind: 'answerLoan' | 'handOver' | 'return' }) {
	const name = () => props.loan.item.name
	const steps = useLoanSteps(() => props.loan, name)
	return (
		<Switch>
			<Match when={props.kind === 'answerLoan'}>
				<AnswerButtons
					itemName={name()}
					busy={steps.busy()}
					decline={
						props.loan.actions.decline
							? {
									label: m.loans_action_decline(),
									question: m.loans_decline_question({
										name: props.loan.borrower.name,
									}),
									run: steps.decline,
								}
							: undefined
					}
					agree={{ label: m.loans_action_approve(), run: steps.approve }}
				/>
			</Match>
			<Match when={props.kind === 'handOver'}>
				<RowButton
					label={
						props.loan.mine ? m.loans_action_picked_up() : m.loans_action_hand_over()
					}
					itemName={name()}
					disabled={steps.busy()}
					onClick={() => void steps.handOver()}
				/>
			</Match>
			<Match when={props.kind === 'return'}>
				<RowButton
					label={m.loans_action_return()}
					itemName={name()}
					disabled={steps.busy()}
					onClick={() => void steps.giveBack()}
				/>
			</Match>
		</Switch>
	)
}

function TransferButtons(props: { transfer: TransferListRow }) {
	const name = () => props.transfer.item.name
	const steps = useTransferSteps(() => props.transfer.id, name)
	const a = () => props.transfer.actions
	return (
		<AnswerButtons
			itemName={name()}
			busy={steps.busy()}
			decline={
				a().decline
					? {
							label: m.transfers_action_decline(),
							question: m.transfers_decline_question({ name: name() }),
							run: steps.decline,
						}
					: undefined
			}
			agree={
				a().accept ? { label: m.transfers_action_accept(), run: steps.accept } : undefined
			}
		/>
	)
}

function RowActions(props: { action: TodoAction; onComplete: (task: MaintenanceRow) => unknown }) {
	const loan = () => ('loan' in props.action ? props.action : undefined)
	const transfer = () => ('transfer' in props.action ? props.action.transfer : undefined)
	const task = () => ('task' in props.action ? props.action.task : undefined)
	return (
		<Switch>
			<Match when={loan()}>{(l) => <LoanButtons loan={l().loan} kind={l().kind} />}</Match>
			<Match when={transfer()}>{(t) => <TransferButtons transfer={t()} />}</Match>
			<Match when={task()}>
				{(t) => (
					<RowButton
						label={m.home_todo_done()}
						itemName={`${t().item.name}, ${t().title}`}
						disabled={t().lastCompletedOn === isoDayInBerlin()}
						onClick={() => void props.onComplete(t())}
					/>
				)}
			</Match>
		</Switch>
	)
}

function Row(props: { row: TodoRow; onComplete: (task: MaintenanceRow) => unknown }) {
	const r = () => props.row
	return (
		<li class="todo-row" data-testid="todo">
			<span class="item-thumb item-thumb-glyph todo-glyph">
				<TypeIcon name={r().item.typeIcon} />
			</span>
			<div class="stack gap-half todo-text">
				<Show when={r().item.visible} fallback={<p class="medium">{r().item.name}</p>}>
					<p class="medium">
						<Link
							to="/items/$itemId"
							params={{ itemId: r().item.id }}
							class="hover-link"
						>
							{r().item.name}
						</Link>
					</p>
				</Show>
				<p class="fine-print">{r().detail}</p>
				<Show when={r().note}>
					<p class="pre-line fine-print">{r().note}</p>
				</Show>
			</div>
			<Pill
				class="todo-pill"
				variant={r().pill.tone || r().pill.accent ? 'accent' : 'neutral'}
				tone={r().pill.tone}
			>
				{r().pill.label}
			</Pill>
			<Show when={r().action}>
				{(action) => (
					<div class="row todo-actions">
						<RowActions action={action()} onComplete={props.onComplete} />
					</div>
				)}
			</Show>
		</li>
	)
}

export function TodoList(props: { user: SessionUser }) {
	const canWrite = () => can(props.user, 'items.write')
	const loans = useQuery(() => loanOverviewQuery())
	const loanData = steadyData(loans)
	const transfers = useQuery(() => transferOverviewQuery())
	const transferData = steadyData(transfers)
	const maintenance = useQuery(() => ({ ...todoMaintenanceQuery(), enabled: canWrite() }))
	const maintenanceData = steadyData(maintenance)
	const dates = useQuery(() => ({
		...upcomingDatesQuery(),
		enabled: can(props.user, 'items.read'),
	}))
	const dateData = steadyData(dates)
	const rows = createMemo(() => {
		const list = todoRows(
			{
				loans: loanData(),
				incoming: transferData()?.incoming,
				maintenance: maintenanceData(),
				dates: dateData(),
			},
			isoDayInBerlin(),
		)
		return new Map(list.map((row) => [row.key, row]))
	})
	const [all, setAll] = createSignal(false)
	// Rows are kept by key, so a refetch doesn't close a dialog in use.
	const keys = createMemo(() => {
		const list = Array.from(rows().keys())
		return all() ? list : list.slice(0, SHOWN)
	})
	const hiddenCount = () => rows().size - keys().length

	let list!: HTMLUListElement
	function showAll() {
		const first = keys().length
		setAll(true)
		// The button is gone; keyboard users go on at the first new row.
		list.children[first]?.querySelector<HTMLElement>('a, button')?.focus()
	}

	const [dialog, setDialog] = createSignal<() => JSX.Element>()
	/** The dialog brings the upload code, so it is loaded when it is needed. */
	async function complete(task: MaintenanceRow) {
		const loaded = await runAction(() => import('~/components/items/maintenance-dialog'))
		if (!loaded) return
		const copy = { ...unwrap(task) }
		setDialog(() => () => (
			<loaded.MaintenanceDialog
				itemId={copy.item.id}
				level={copy.item.level}
				state={{ action: 'complete', task: copy }}
				close={() => setDialog(undefined)}
			/>
		))
	}

	return (
		<>
			<Show when={rows().size > 0}>
				<section class="page-section" aria-labelledby="home-todo" data-testid="todo-list">
					<div class="cluster align-baseline gap-3">
						<h2 id="home-todo" class="push-left section-title">
							{m.home_todo()} ({rows().size})
						</h2>
						<Link to="/loans" class="link small">
							{m.home_todo_loans()}
						</Link>
						<Show when={canWrite()}>
							<Link to="/maintenance" class="link small">
								{m.maintenance_title()}
							</Link>
						</Show>
					</div>
					<ul class="todo-list" aria-labelledby="home-todo" ref={list}>
						<For each={keys()}>
							{(key) => {
								const row = createMemo<TodoRow | undefined>(
									(last) => rows().get(key) ?? last,
								)
								return (
									<Show when={row()}>
										{(r) => <Row row={r()} onComplete={complete} />}
									</Show>
								)
							}}
						</For>
					</ul>
					<Show when={hiddenCount() > 0}>
						<Button variant="outline" size="sm" class="self-start" onClick={showAll}>
							{m.home_todo_more({ count: hiddenCount() })}
						</Button>
					</Show>
				</section>
			</Show>
			<Show when={dialog()}>{(render) => render()()}</Show>
		</>
	)
}
