// Home: search, quick add, loan summary, low stock, warranties ending soon (each only when not empty), my items, recently changed.
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, redirect } from '@tanstack/solid-router'
import { formatIsoDay } from 'shared/src/format'
import type { SearchItemsInput } from 'shared/src/items/inputs'
import type { LoanOverview } from 'shared/src/loans/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createMemo, createSignal, For, type JSX, Show } from 'solid-js'
import { AreaTitle } from '~/components/area-logo'
import { ItemResults } from '~/components/items/item-card'
import { TransferCard } from '~/components/transfers/transfer'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { SearchBar } from '~/components/ui/search-bar'
import { areaFor, isAppStart } from '~/lib/area'
import { itemListQuery } from '~/lib/items/queries'
import { useQuickSearch } from '~/lib/items/use-quick-search'
import { loanOverviewQuery } from '~/lib/loans/queries'
import { transferOverviewQuery } from '~/lib/transfers/queries'

const MINE: SearchItemsInput = { mine: true, sort: 'updated_desc', limit: 6 }
const RECENT: SearchItemsInput = { sort: 'updated_desc', limit: 6 }
const LOW: SearchItemsInput = { lowStock: true, sort: 'name_asc', limit: 6 }
const UPCOMING_DATES: SearchItemsInput = { upcomingDates: true, sort: 'name_asc', limit: 6 }

export const Route = createFileRoute('/_authed/')({
	// Opening the app here (installed app, bookmark, after login) leads to the area
	// last used. Preloads (hovering a link) don't count as opening it.
	beforeLoad: ({ context, preload }) => {
		if (!preload && isAppStart() && areaFor(context.user) === 'spurnase')
			throw redirect({ to: '/spurnase', replace: true })
	},
	// Loader warms the Query cache; the component reads via useQuery.
	loader: ({ context }) => {
		const qc = context.queryClient
		const lists = [RECENT, LOW]
		if (context.user && can(context.user, 'items.write')) lists.push(MINE)
		if (context.user && can(context.user, 'items.read')) lists.push(UPCOMING_DATES)
		return Promise.all([
			qc.ensureQueryData(loanOverviewQuery()),
			qc.ensureQueryData(transferOverviewQuery()),
			...lists.map((i) => qc.ensureInfiniteQueryData(itemListQuery(i))),
		])
	},
	component: Home,
})

function Teaser(props: {
	id: string
	title: string
	more?: JSX.Element
	input: SearchItemsInput
	empty: JSX.Element
	hideWhenEmpty?: boolean
}) {
	const [total, setTotal] = createSignal<number>()
	return (
		<section
			class="page-section"
			aria-labelledby={props.id}
			hidden={props.hideWhenEmpty && total() === 0}
		>
			<div class="cluster align-baseline">
				<h2 id={props.id} class="push-left section-title">
					{props.title}
				</h2>
				<Show when={(total() ?? 0) > 0}>{props.more}</Show>
			</div>
			<ItemResults
				input={props.input}
				view="list"
				label={props.title}
				firstPageOnly
				hideLowStock={props.input.lowStock}
				onTotal={setTotal}
				empty={props.empty}
			/>
		</section>
	)
}

function LoanSummary(props: { overview: LoanOverview }) {
	const summary = createMemo(() => {
		const { mine, requests, lentOut } = props.overview
		const rows = [...mine, ...requests, ...lentOut]
		let due: string | null = null
		let overdue = false
		for (const row of rows) {
			if (row.status === 'out' && row.dueOn && (!due || row.dueOn < due)) {
				due = row.dueOn
				overdue = row.overdue
			}
		}
		return { count: new Set(rows.map((row) => row.id)).size, due, overdue }
	})
	return (
		<Show when={summary().count}>
			<section class="page-section">
				<div class="cluster align-baseline">
					<h2 class="section-title">
						{m.loans_summary()} ({summary().count})
					</h2>
					<Show when={summary().due}>
						{(day) => (
							<span class={summary().overdue ? 'error-text' : 'hint'}>
								{summary().overdue
									? m.loans_overdue_since({ date: formatIsoDay(day()) })
									: m.loans_next_due({ date: formatIsoDay(day()) })}
							</span>
						)}
					</Show>
					<Link to="/loans" class="link small">
						{m.home_show_all()}
					</Link>
				</div>
			</section>
		</Show>
	)
}

const moreLink = (search: Record<string, unknown>, label: string) => (
	<Link to="/items" search={search as never} class="link small">
		{label}
	</Link>
)

function Home() {
	const ctx = Route.useRouteContext()
	const loans = useQuery(() => loanOverviewQuery())
	const transfers = useQuery(() => transferOverviewQuery())
	const canAdd = () => can(ctx().user, 'items.write')
	/** Otherwise there is only what others share with the user. */
	const seesHousehold = () => can(ctx().user, 'items.read')
	const { q, setQ, onSubmit } = useQuickSearch()

	return (
		<div class="stack gap-4">
			<header class="page-header stack gap-4">
				<AreaTitle area="hausmeister" />
				<form class="stack" onSubmit={onSubmit}>
					<div class="row">
						<SearchBar
							class="grow"
							placeholder={m.items_search_placeholder()}
							value={q()}
							onInput={setQ}
						/>
						<Button type="submit" variant="secondary">
							{m.items_search_submit()}
						</Button>
					</div>
				</form>

				<div class="quick-actions">
					<Show when={canAdd()}>
						<Link to="/items/new" class={buttonVariants({ size: 'lg' })}>
							<Icon name="plus" size={18} /> {m.nav_add_item()}
						</Link>
					</Show>
					<Link to="/scan" class={buttonVariants({ size: 'lg', variant: 'secondary' })}>
						{m.home_scan()}
					</Link>
				</div>
			</header>
			<Show when={transfers.data?.incoming.length}>
				<section class="page-section" aria-labelledby="home-transfers">
					<h2 id="home-transfers" class="section-title">
						{m.transfers_group_incoming()}
					</h2>
					<ul class="stack">
						<For each={transfers.data?.incoming}>{(t) => <TransferCard t={t} />}</For>
					</ul>
				</section>
			</Show>
			<Show when={loans.data}>{(overview) => <LoanSummary overview={overview()} />}</Show>

			<Teaser
				id="home-low"
				title={m.home_low_stock()}
				input={LOW}
				hideWhenEmpty
				more={moreLink({ low: true }, m.home_show_all())}
				empty={null}
			/>

			<Show when={seesHousehold()}>
				<Teaser
					id="home-upcoming-dates"
					title={m.home_upcoming_dates()}
					input={UPCOMING_DATES}
					hideWhenEmpty
					more={
						<>
							<Show when={canAdd()}>
								<Link to="/maintenance" class="link small">
									{m.maintenance_title()}
								</Link>
							</Show>
							{moreLink({ upcomingDates: true }, m.home_show_all())}
						</>
					}
					empty={null}
				/>
			</Show>

			<Show when={canAdd()}>
				<Teaser
					id="home-mine"
					title={m.home_my_items()}
					input={MINE}
					more={moreLink({ mine: true, sort: 'updated_desc' }, m.home_show_all())}
					empty={<p class="hint">{m.home_my_items_empty()}</p>}
				/>
			</Show>

			<Teaser
				id="home-recent"
				title={seesHousehold() ? m.home_recent() : m.home_shared_with_me()}
				input={RECENT}
				more={moreLink({ sort: 'updated_desc' }, m.home_show_all())}
				empty={
					<p class="hint">
						{seesHousehold() ? m.home_recent_empty() : m.home_shared_empty()}
					</p>
				}
			/>
		</div>
	)
}
