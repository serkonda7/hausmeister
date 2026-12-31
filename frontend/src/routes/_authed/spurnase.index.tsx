// Start page of the history area: search, latest changes and what waits for someone.
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createMemo, createSignal, Show } from 'solid-js'
import { AreaTitle } from '~/components/area-logo'
import { SiteRows } from '~/components/sites/site-row'
import { ScanRows } from '~/components/spurnase/entry-rows'
import { Section } from '~/components/spurnase/section'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { QueryStatus } from '~/components/ui/query-status'
import { SearchBar } from '~/components/ui/search-bar'
import { DEFAULT_ENTRY_SORT, isStopped, sortEntries } from '~/lib/bibliography/entry-list'
import { bibliographyQuery } from '~/lib/bibliography/queries'
import { actionErrorText } from '~/lib/run-action'
import { sitesQuery } from '~/lib/sites/queries'
import { loadSpurnase } from '~/lib/spurnase/load'
import { steadyData } from '~/lib/steady-data'

const MAX_ROWS = 6

export const Route = createFileRoute('/_authed/spurnase/')({
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.read')) throw notFound()
	},
	loader: ({ context }) => loadSpurnase(context.queryClient),
	head: () => ({ meta: [{ title: `${m.nav_home()} · ${m.area_spurnase()}` }] }),
	component: SpurnaseHome,
})

function SpurnaseHome() {
	const ctx = Route.useRouteContext()
	const navigate = useNavigate()
	const sitesQ = useQuery(() => sitesQuery())
	const sites = steadyData(sitesQ)
	const entriesQ = useQuery(() => bibliographyQuery())
	const entries = steadyData(entriesQ)
	const writer = () => can(ctx().user, 'map.write')

	const newest = createMemo(() =>
		[...(sites() ?? [])].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()),
	)
	const unconfirmed = createMemo(() => (writer() ? newest().filter((s) => s.unconfirmed) : []))
	const scans = createMemo(() =>
		sortEntries((entries() ?? []).filter(isStopped), DEFAULT_ENTRY_SORT),
	)
	const [allScans, setAllScans] = createSignal(false)

	const [text, setText] = createSignal('')
	const search = (e: SubmitEvent) => {
		e.preventDefault()
		void navigate({ to: '/spurnase/search', search: { q: text().trim() || undefined } })
	}

	return (
		<div class="stack gap-4 start-page">
			<header class="page-header stack gap-4">
				<AreaTitle area="spurnase" />
				<form class="row" onSubmit={search}>
					<SearchBar
						class="grow"
						ariaLabel={m.spurnase_search_label()}
						placeholder={m.area_search_spurnase()}
						value={text()}
						onInput={setText}
					/>
					<Button type="submit" variant="secondary">
						{m.common_search()}
					</Button>
				</form>
				<Show when={writer()}>
					<div class="quick-actions">
						<Link to="/map/new" class={buttonVariants({ size: 'lg' })}>
							<Icon name="plus" size={18} /> {m.nav_map_add()}
						</Link>
						<Link
							to="/map/pin"
							class={buttonVariants({ size: 'lg', variant: 'secondary' })}
						>
							<Icon name="map-pin" size={18} /> {m.mappin_add()}
						</Link>
						<Link
							to="/map/import"
							class={buttonVariants({ size: 'lg', variant: 'secondary' })}
						>
							<Icon name="upload" size={18} /> {m.siteimport_open()}
						</Link>
					</div>
				</Show>
			</header>

			<Show when={entriesQ.isError}>
				<QueryStatus pending={false} error={actionErrorText(entriesQ.error)} />
			</Show>
			<div class="start-columns">
				<Section
					id="spurnase-recent"
					title={m.home_recent()}
					more={
						<Show when={newest().length}>
							<Link to="/sites" search={{ sort: 'updated' }} class="link small">
								{m.home_show_all()}
							</Link>
						</Show>
					}
				>
					<QueryStatus
						pending={sitesQ.isPending}
						error={sitesQ.isError ? actionErrorText(sitesQ.error) : undefined}
						empty={
							sites()?.length
								? undefined
								: writer()
									? `${m.mappage_empty()} ${m.mappage_empty_hint()}`
									: m.mappage_empty_guest()
						}
					/>
					<Show when={newest().length}>
						<SiteRows entries={newest().slice(0, MAX_ROWS)} label={m.home_recent()} />
					</Show>
				</Section>

				<Show when={unconfirmed().length}>
					<Section
						id="spurnase-unconfirmed"
						title={m.spurnase_unconfirmed()}
						count={unconfirmed().length}
						more={
							<Link
								to="/sites"
								search={{ check: ['unconfirmed'] }}
								class="link small"
							>
								{m.home_show_all()}
							</Link>
						}
					>
						<SiteRows
							entries={unconfirmed().slice(0, MAX_ROWS)}
							label={m.spurnase_unconfirmed()}
						/>
					</Section>
				</Show>

				<Show when={scans().length}>
					<Section
						id="spurnase-scans"
						title={m.spurnase_scans()}
						count={scans().length}
						more={
							<Show when={scans().length > MAX_ROWS && !allScans()}>
								<Button
									variant="link"
									class="inline-link-button small"
									onClick={() => setAllScans(true)}
								>
									{m.home_show_all()}
								</Button>
							</Show>
						}
					>
						<ScanRows
							entries={allScans() ? scans() : scans().slice(0, MAX_ROWS)}
							label={m.spurnase_scans()}
						/>
					</Section>
				</Show>
			</div>
		</div>
	)
}
