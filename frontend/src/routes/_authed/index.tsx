// Home: search, quick add, to-do list, low stock (each only when not empty), my items, recently changed.
import { createFileRoute, Link, redirect } from '@tanstack/solid-router'
import type { SearchItemsInput } from 'shared/src/items/inputs'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createSignal, type JSX, Show } from 'solid-js'
import { AreaTitle } from '~/components/area-logo'
import { LowStock } from '~/components/home/low-stock'
import { TodoList } from '~/components/home/todo-list'
import { ItemResults } from '~/components/items/item-card'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { SearchBar } from '~/components/ui/search-bar'
import { areaFor, isAppStart } from '~/lib/area'
import { LOW_STOCK } from '~/lib/items/low-stock'
import { itemListQuery } from '~/lib/items/queries'
import { useQuickSearch } from '~/lib/items/use-quick-search'
import { loanOverviewQuery } from '~/lib/loans/queries'
import { todoMaintenanceQuery } from '~/lib/maintenance/queries'
import { upcomingDatesQuery } from '~/lib/reminders/queries'
import { transferOverviewQuery } from '~/lib/transfers/queries'

const MINE: SearchItemsInput = { mine: true, sort: 'updated_desc', limit: 6 }
const RECENT: SearchItemsInput = { sort: 'updated_desc', limit: 6 }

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
		const canWrite = !!context.user && can(context.user, 'items.write')
		const canRead = !!context.user && can(context.user, 'items.read')
		const lists = [RECENT, LOW_STOCK]
		if (canWrite) lists.push(MINE)
		return Promise.all([
			qc.ensureQueryData(loanOverviewQuery()),
			qc.ensureQueryData(transferOverviewQuery()),
			canWrite && qc.ensureQueryData(todoMaintenanceQuery()),
			canRead && qc.ensureQueryData(upcomingDatesQuery()),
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
}) {
	const [total, setTotal] = createSignal<number>()
	return (
		<section class="page-section" aria-labelledby={props.id}>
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
				onTotal={setTotal}
				empty={props.empty}
			/>
		</section>
	)
}

const moreLink = (search: Record<string, unknown>, label: string) => (
	<Link to="/items" search={search as never} class="link small">
		{label}
	</Link>
)

function Home() {
	const ctx = Route.useRouteContext()
	const canAdd = () => can(ctx().user, 'items.write')
	/** Otherwise there is only what others share with the user. */
	const seesHousehold = () => can(ctx().user, 'items.read')
	const { q, setQ, onSubmit } = useQuickSearch()

	return (
		<div class="stack gap-4 start-page">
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
			<TodoList user={ctx().user} />
			<div class="start-columns">
				<LowStock />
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
		</div>
	)
}
