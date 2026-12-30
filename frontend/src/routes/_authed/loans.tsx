// Loans and transfers: offers of items to the caller, loan requests waiting for them, what they lent out (overdue first), what they borrow, and offers they made.
// Contacts for external borrowers are one click away.

import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import type { LoanListRow } from 'shared/src/loans/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import type { TransferListRow } from 'shared/src/transfers/types'
import { createSignal, For, type JSX, Show } from 'solid-js'
import { ItemPicker, searchVisibleItems } from '~/components/item-types/pickers'
import { LoanStartActions } from '~/components/loans/item-loans'
import { LoanListCard } from '~/components/loans/loan-actions'
import { TransferCard } from '~/components/transfers/transfer'
import { Button } from '~/components/ui/button'
import { PageHeader } from '~/components/ui/page-header'
import { QueryStatus } from '~/components/ui/query-status'
import { itemQuery } from '~/lib/items/queries'
import { itemLoansQuery, loanOverviewQuery } from '~/lib/loans/queries'
import { actionErrorText } from '~/lib/run-action'
import { transferOverviewQuery } from '~/lib/transfers/queries'

export const Route = createFileRoute('/_authed/loans')({
	loader: ({ context }) =>
		Promise.all([
			context.queryClient.ensureQueryData(loanOverviewQuery()),
			context.queryClient.ensureQueryData(transferOverviewQuery()),
		]),
	head: () => ({ meta: [{ title: `${m.loans_title()} · ${m.app_name()}` }] }),
	component: LoansPage,
})

function OverviewGroup<T>(props: {
	id: string
	title: string
	rows: T[]
	children: (row: T) => JSX.Element
}) {
	return (
		<Show when={props.rows.length}>
			<section class="stack gap-2" aria-labelledby={props.id}>
				<h2 id={props.id} class="section-title">
					{props.title} ({props.rows.length})
				</h2>
				<ul class="loan-grid">
					<For each={props.rows}>{props.children}</For>
				</ul>
			</section>
		</Show>
	)
}

function LoanGroup(props: { id: string; title: string; rows: LoanListRow[] }) {
	return <OverviewGroup {...props}>{(loan) => <LoanListCard loan={loan} framed />}</OverviewGroup>
}

function TransferGroup(props: { id: string; title: string; rows: TransferListRow[] }) {
	return <OverviewGroup {...props}>{(t) => <TransferCard t={t} framed />}</OverviewGroup>
}

function SelectedItem(props: { id: string }) {
	const ctx = Route.useRouteContext()
	const detail = useQuery(() => itemQuery(props.id))
	const loans = useQuery(() => itemLoansQuery(props.id))
	return (
		<>
			<QueryStatus
				pending={detail.isPending || loans.isPending}
				error={
					detail.isError
						? actionErrorText(detail.error)
						: loans.isError
							? actionErrorText(loans.error)
							: undefined
				}
			/>
			<Show when={detail.data}>
				{(d) => (
					<Show when={loans.data}>
						{(l) => (
							<LoanStartActions
								detail={d()}
								loans={l()}
								user={ctx().user}
								showUnavailable
							/>
						)}
					</Show>
				)}
			</Show>
		</>
	)
}

function NewLoan() {
	const [id, setId] = createSignal<string>()
	return (
		<section class="page-section inline-fields">
			<div class="stack">
				<label class="label-text" for="loan-item">
					{m.field_kind_item()}
				</label>
				<ItemPicker
					id="loan-item"
					label={m.field_kind_item()}
					value={id()}
					search={searchVisibleItems}
					onChange={(v) => setId(typeof v === 'string' ? v : undefined)}
				/>
			</div>
			<Show when={id()} keyed>
				{(value) => <SelectedItem id={value} />}
			</Show>
		</section>
	)
}

function LoansPage() {
	const [creating, setCreating] = createSignal(false)
	const ctx = Route.useRouteContext()
	const q = useQuery(() => loanOverviewQuery())
	const tq = useQuery(() => transferOverviewQuery())
	const empty = () =>
		!!q.data &&
		!!tq.data &&
		!q.data.mine.length &&
		!q.data.requests.length &&
		!q.data.lentOut.length &&
		!tq.data.incoming.length &&
		!tq.data.outgoing.length
	return (
		<div class="stack gap-4">
			<PageHeader title={m.loans_title()}>
				<div class="cluster gap-4">
					<Show when={can(ctx().user, 'lending')}>
						<Link to="/contacts" class="link small">
							{m.contacts_title()}
						</Link>
					</Show>
					<Button aria-expanded={creating()} onClick={() => setCreating((v) => !v)}>
						{m.loans_new()}
					</Button>
				</div>
			</PageHeader>
			<Show when={creating()}>
				<NewLoan />
			</Show>
			<QueryStatus
				pending={q.isPending || tq.isPending}
				error={
					q.isError
						? actionErrorText(q.error)
						: tq.isError
							? actionErrorText(tq.error)
							: undefined
				}
				empty={empty() ? m.loans_empty() : undefined}
			/>
			<TransferGroup
				id="transfers-incoming"
				title={m.transfers_group_incoming()}
				rows={tq.data?.incoming ?? []}
			/>
			<Show when={q.data}>
				{(d) => (
					<>
						<LoanGroup
							id="loans-requests"
							title={m.loans_group_requests()}
							rows={d().requests}
						/>
						<LoanGroup
							id="loans-lent"
							title={m.loans_group_lent_out()}
							rows={d().lentOut}
						/>
						<LoanGroup id="loans-mine" title={m.loans_group_mine()} rows={d().mine} />
					</>
				)}
			</Show>
			<TransferGroup
				id="transfers-outgoing"
				title={m.transfers_group_outgoing()}
				rows={tq.data?.outgoing ?? []}
			/>
		</div>
	)
}
