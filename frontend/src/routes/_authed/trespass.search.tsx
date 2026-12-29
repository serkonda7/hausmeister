// Search in the sites and the bibliography at once. `q` is in the URL, which the top bar changes, too.
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createEffect, createMemo, createSignal, on, Show } from 'solid-js'
import { siteSearchText } from '~/components/sites/map-text'
import { SiteRows } from '~/components/sites/site-row'
import { SourceRows } from '~/components/trespass/entry-rows'
import { Section } from '~/components/trespass/section'
import { Button } from '~/components/ui/button'
import { PageHeader } from '~/components/ui/page-header'
import { QueryStatus } from '~/components/ui/query-status'
import { SearchBar } from '~/components/ui/search-bar'
import { DEFAULT_ENTRY_SORT, filterEntries, sortEntries } from '~/lib/bibliography/entry-list'
import { bibliographyQuery } from '~/lib/bibliography/queries'
import { actionErrorText } from '~/lib/run-action'
import { str } from '~/lib/search-params'
import { filterSites } from '~/lib/sites/list-search'
import { createSiteSearch, sitesQuery } from '~/lib/sites/queries'
import { createSearchText } from '~/lib/sites/search-text'
import { steadyData } from '~/lib/steady-data'
import { loadTrespass } from '~/lib/trespass/load'

const MAX_ROWS = 10

export const Route = createFileRoute('/_authed/trespass/search')({
	validateSearch: (raw: Record<string, unknown>): { q?: string } => ({ q: str(raw.q, 100, 1) }),
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.read')) throw notFound()
	},
	loader: ({ context }) => loadTrespass(context.queryClient),
	head: () => ({ meta: [{ title: `${m.trespass_search_title()} · ${m.area_trespass()}` }] }),
	component: TrespasSearch,
})

function TrespasSearch() {
	const search = Route.useSearch()
	const navigate = useNavigate({ from: '/trespass/search' })
	const q = () => search().q?.trim() ?? ''
	const box = createSearchText(
		() => search().q,
		(q) => void navigate({ search: { q }, replace: true, resetScroll: false }),
	)

	const sitesQ = useQuery(() => sitesQuery())
	const allSites = steadyData(sitesQ)
	const server = createSiteSearch(q)
	const sites = createMemo(() =>
		q() ? filterSites(allSites() ?? [], { q: q() }, siteSearchText, server.found()) : [],
	)
	const searching = () => sitesQ.isPending || server.pending()
	/** Not while more sites may be missing. */
	const siteCount = () =>
		searching() || server.failed() || !allSites() ? undefined : sites().length

	const entriesQ = useQuery(() => bibliographyQuery())
	const allEntries = steadyData(entriesQ)
	const entries = createMemo(() =>
		q() ? sortEntries(filterEntries(allEntries() ?? [], { q: q() }), DEFAULT_ENTRY_SORT) : [],
	)
	const [showAll, setShowAll] = createSignal(false)
	createEffect(on(q, () => setShowAll(false), { defer: true }))

	return (
		<div class="stack gap-4">
			<PageHeader title={m.trespass_search_title()} />
			<form
				onSubmit={(e) => {
					e.preventDefault()
					box.apply()
				}}
			>
				<SearchBar
					class="full-width"
					ariaLabel={m.trespass_search_label()}
					placeholder={m.area_search_trespass()}
					value={box.text()}
					onInput={box.input}
				/>
			</form>

			<Show when={q()} fallback={<p class="hint">{m.trespass_search_hint()}</p>}>
				<Section
					id="trespass-sites"
					title={m.nav_sites()}
					count={siteCount()}
					more={
						<Show when={sites().length > MAX_ROWS}>
							<Link to="/sites" search={{ q: q() }} class="link small">
								{m.home_show_all()}
							</Link>
						</Show>
					}
				>
					<Show when={sites().length}>
						<SiteRows sites={sites().slice(0, MAX_ROWS)} label={m.nav_sites()} />
					</Show>
					<QueryStatus
						pending={searching()}
						error={
							sitesQ.isError
								? actionErrorText(sitesQ.error)
								: server.failed()
									? m.trespass_search_incomplete()
									: undefined
						}
						empty={sites().length ? undefined : m.common_no_matches()}
					/>
				</Section>

				<Section
					id="trespass-sources"
					title={m.nav_bibliography()}
					count={allEntries() ? entries().length : undefined}
					more={
						<Show when={entries().length > MAX_ROWS && !showAll()}>
							<Button
								variant="link"
								class="inline-link-button small"
								onClick={() => setShowAll(true)}
							>
								{m.home_show_all()}
							</Button>
						</Show>
					}
				>
					<Show when={entries().length}>
						<SourceRows
							entries={showAll() ? entries() : entries().slice(0, MAX_ROWS)}
							label={m.nav_bibliography()}
						/>
					</Show>
					<QueryStatus
						pending={entriesQ.isPending}
						error={entriesQ.isError ? actionErrorText(entriesQ.error) : undefined}
						empty={entries().length ? undefined : m.common_no_matches()}
					/>
				</Section>
			</Show>
		</div>
	)
}
