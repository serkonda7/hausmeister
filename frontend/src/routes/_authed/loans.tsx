// Loans and transfers: offers of items to the caller, loan requests waiting for them, what they lent out (overdue first), what they borrow, and offers they made.
// Contacts for external borrowers are one click away.

import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import type { LoanListRow } from 'shared/src/loans/types'
import { m } from 'shared/src/paraglide/messages'
import type { TransferListRow } from 'shared/src/transfers/types'
import { For, type JSX, Show } from 'solid-js'
import { LoanListCard } from '~/components/loans/loan-actions'
import { TransferCard } from '~/components/transfers/transfer'
import { PageHeader } from '~/components/ui/page-header'
import { QueryStatus } from '~/components/ui/query-status'
import { loanOverviewQuery } from '~/lib/loans/queries'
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

function LoansPage() {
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
				<Show when={ctx().user.role !== 'guest'}>
					<Link to="/contacts" class="link small">
						{m.contacts_title()}
					</Link>
				</Show>
			</PageHeader>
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
