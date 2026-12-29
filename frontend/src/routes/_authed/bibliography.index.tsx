// The bibliography: every work and web page the map entries cite, and where.
import type {
	DataTableColumn,
	DataTableSort,
	FilterTableFilter,
	FilterTableValues,
} from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import type { EntryRow } from 'shared/src/bibliography/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createEffect, createMemo, createSignal, Show } from 'solid-js'
import { AuthorLinks } from '~/components/bibliography/author-links'
import { DocumentLink } from '~/components/bibliography/document-link'
import { EntryDialog } from '~/components/bibliography/entry-dialog'
import { EntryDrawer } from '~/components/bibliography/entry-drawer'
import type { NextStep } from '~/components/sites/form-dialog'
import { Button, buttonVariants } from '~/components/ui/button'
import { FilterTable } from '~/components/ui/filter-table'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { QueryStatus } from '~/components/ui/query-status'
import {
	authorOptions,
	DEFAULT_ENTRY_SORT,
	filterEntries,
	siteOptions,
	sortEntries,
} from '~/lib/bibliography/entry-list'
import { bibliographyQuery } from '~/lib/bibliography/queries'
import { actionErrorText } from '~/lib/run-action'
import { savedFiltersQuery, useSavedFilters } from '~/lib/saved-filters'
import { id, listOf, str } from '~/lib/search-params'
import { steadyData } from '~/lib/steady-data'

/** The author filter is in the URL, so that an author's name can link to their works. */
type BibliographySearch = {
	author?: string[]
	/** Opens the drawer with this entry; the page then takes it out of the URL. */
	entry?: string
}

export const Route = createFileRoute('/_authed/bibliography/')({
	validateSearch: (raw: Record<string, unknown>): BibliographySearch => {
		const author = listOf(raw.author, 100, (v) => str(v, 300, 1))
		return { author: author.length ? author : undefined, entry: id(raw.entry) }
	},
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.read')) throw notFound()
	},
	loader: async ({ context }) => {
		void context.queryClient.prefetchQuery(savedFiltersQuery('bibliography'))
		await context.queryClient.ensureQueryData(bibliographyQuery())
	},
	head: () => ({ meta: [{ title: `${m.bib_title()} · ${m.area_spurnase()}` }] }),
	component: BibliographyPage,
})

function BibliographyPage() {
	const ctx = Route.useRouteContext()
	const search = Route.useSearch()
	const navigate = useNavigate({ from: '/bibliography/' })
	/** The id of the entry in the drawer. */
	const [viewing, setViewing] = createSignal<string>()
	createEffect(() => {
		const { entry, author } = search()
		if (!entry) return
		setViewing(entry)
		void navigate({ search: { author }, replace: true })
	})
	/** The drawer is uploading a PDF, which going to another entry would cancel. */
	const [uploading, setUploading] = createSignal(false)
	const q = useQuery(() => ({
		...bibliographyQuery(),
		// The drawer shows how far the text recognition is.
		refetchInterval: ({ state }) => {
			const status = state.data?.find((e) => e.id === viewing())?.document?.status
			return (status === 'waiting' || status === 'running') && 10_000
		},
	}))
	const all = steadyData(q)
	const writer = () => can(ctx().user, 'map.write')
	/** All filters but the author. */
	const [otherFilters, setOtherFilters] = createSignal<FilterTableValues>({})
	const filterValues = createMemo((): FilterTableValues => {
		const { author } = search()
		return author ? { ...otherFilters(), author: [...author] } : otherFilters()
	})
	function setFilterValues({ author, ...others }: FilterTableValues) {
		setOtherFilters(others)
		const next = author?.length ? [author].flat() : undefined
		if (next?.join(';') === search().author?.join(';')) return
		void navigate({ search: { author: next }, replace: true, resetScroll: false })
	}
	const savedFilters = useSavedFilters('bibliography')
	const [sort, setSort] = createSignal<DataTableSort>(DEFAULT_ENTRY_SORT)
	/** The id of the entry being edited, or 'new'. */
	const [editing, setEditing] = createSignal<string>()
	const find = (id: string | undefined) => all()?.find((e) => e.id === id)
	/** Filtered here and not by the table: the drawer pages through the same rows. */
	const shown = createMemo(() => sortEntries(filterEntries(all() ?? [], filterValues()), sort()))
	const authors = createMemo(() => authorOptions(all() ?? []))
	const sites = createMemo(() => siteOptions(all() ?? []))

	const filters: FilterTableFilter<EntryRow>[] = [
		{
			key: 'author',
			label: m.bib_field_author(),
			type: 'select',
			exclude: false,
			get options() {
				return authors()
			},
		},
		{ key: 'year', label: m.bib_field_year(), type: 'number-range' },
		{ key: 'document', label: m.bib_filter_document(), type: 'boolean' },
		{ key: 'check', label: m.bib_doc_short_ready(), type: 'boolean' },
		{
			key: 'sites',
			label: m.bib_cited_in(),
			type: 'select',
			exclude: false,
			get options() {
				return sites()
			},
		},
	]

	/** After saving: another new entry, or the next one of the table as it is shown now. */
	const nextStep = (): NextStep | undefined => {
		const id = editing()
		if (!id) return
		if (id === 'new') return { label: m.bib_save_add_next(), go: () => setEditing('new') }
		if (uploading()) return
		const rows = shown()
		const index = rows.findIndex((e) => e.id === id)
		const nextId = index < 0 ? undefined : rows.slice(index + 1).find((e) => e.canEdit)?.id
		if (!nextId) return
		return {
			label: m.bib_save_next(),
			go: () => {
				// Someone may have deleted it in the meantime: then the dialog closes.
				const next = find(nextId)?.id
				if (viewing()) setViewing(next)
				setEditing(next)
			},
		}
	}

	const columns: DataTableColumn<EntryRow>[] = [
		{
			key: 'title',
			label: m.bib_col_entry(),
			sortable: true,
			class: 'entry-title',
			getValue: (e) => (
				<button type="button" class="entry-open" onClick={() => setViewing(e.id)}>
					<span class="medium">{e.title}</span>
					<Show when={e.subtitle}>
						<span class="hint">{e.subtitle}</span>
					</Show>
				</button>
			),
		},
		{
			key: 'author',
			label: m.bib_field_author(),
			sortable: true,
			class: 'entry-author',
			getValue: (e) => (
				<>
					<Show when={e.author} fallback={<None />}>
						<AuthorLinks author={e.author} plain />
					</Show>
					<span class="entry-card-year">
						{e.author && e.year ? ' · ' : ''}
						{e.year}
					</span>
				</>
			),
		},
		{
			key: 'year',
			label: m.bib_field_year(),
			sortable: true,
			class: 'entry-year',
			getValue: (e) => e.year ?? <None />,
		},
		{
			key: 'document',
			label: m.bib_document(),
			sortable: true,
			class: 'entry-document',
			getValue: (e) => (
				<Show when={e.document} fallback={<None />}>
					{(d) => <DocumentLink entry={e} document={d()} />}
				</Show>
			),
		},
		{
			key: 'sites',
			label: m.bib_cited_in(),
			sortable: true,
			class: 'entry-sites',
			getValue: (e) => <CitedIn entry={e} onMore={() => setViewing(e.id)} />,
		},
	]

	return (
		<div class="stack gap-4">
			<PageHeader title={m.bib_title()} description={m.bib_intro()}>
				<Show when={writer()}>
					<Button onClick={() => setEditing('new')}>
						<Icon name="plus" size={18} /> {m.bib_add()}
					</Button>
				</Show>
			</PageHeader>
			<QueryStatus
				pending={q.isPending}
				error={q.isError ? actionErrorText(q.error) : undefined}
				empty={!all()?.length ? m.bib_empty() : undefined}
			/>
			<Show when={all()?.length}>
				<FilterTable
					class="admin-table entry-table"
					filters={filters}
					filterValues={filterValues}
					onFilterValuesChange={setFilterValues}
					{...savedFilters}
					manualFiltering
					quickSearchDebounce={0}
					emptyContent={m.common_no_matches()}
					rows={shown}
					columns={columns}
					getRowId={(e) => e.id}
					sortKey={() => sort().key}
					sortDirection={() => sort().direction}
					onSortChange={(next) => setSort(next ?? DEFAULT_ENTRY_SORT)}
					actionsLabel={m.item_actions()}
					rowActions={(e) => (
						<div class="row gap-0">
							<Show when={e.url}>
								{(url) => (
									<a
										href={url()}
										class={`${buttonVariants({ variant: 'ghost', size: 'icon' })} entry-url`}
										target="_blank"
										rel="noopener noreferrer"
										title={m.bib_open_url()}
										aria-label={m.bib_open_url_label({ title: e.title })}
									>
										<Icon name="external-link" size={16} />
									</a>
								)}
							</Show>
							<Show when={e.canEdit}>
								<Button
									variant="ghost"
									size="icon"
									title={m.bib_edit()}
									aria-label={m.bib_edit_label({ title: e.title })}
									onClick={() => setEditing(e.id)}
								>
									<Icon name="pencil" size={16} />
								</Button>
							</Show>
						</div>
					)}
				/>
			</Show>
			<EntryDrawer
				entry={find(viewing())}
				entries={shown()}
				onShow={setViewing}
				onClose={() => setViewing(undefined)}
				onEdit={() => setEditing(viewing())}
				onUploading={setUploading}
				onAuthor={(author) => void navigate({ search: { author: [author] } })}
			/>
			<EntryDialog
				open={!!editing()}
				entry={find(editing())}
				next={nextStep()}
				onClose={() => setEditing(undefined)}
			/>
		</div>
	)
}

/** An empty cell; the cards of narrow screens leave it out. */
const None = () => <span class="muted entry-none">–</span>

/** The first place and how many more there are, or only their number where space is short. */
function CitedIn(props: { entry: EntryRow; onMore: () => void }) {
	const sites = () => props.entry.sites
	return (
		<Show when={sites()[0]} fallback={<span class="hint">{m.bib_uncited()}</span>}>
			{(first) => (
				<>
					<Button
						variant="link"
						class="inline-link-button entry-sites-count"
						onClick={props.onMore}
					>
						{sites().length === 1
							? m.bib_sites_one()
							: m.bib_sites_other({ count: sites().length })}
					</Button>
					<span class="entry-sites-names">
						<span class="muted entry-sites-label">{m.bib_cited_in()} </span>
						<Link to="/sites/$siteId" params={{ siteId: first().id }} class="link">
							{first().name}
						</Link>
						<Show when={sites().length > 1}>
							{' '}
							<Button
								variant="link"
								class="inline-link-button"
								aria-label={m.bib_sites_more({ count: sites().length - 1 })}
								onClick={props.onMore}
							>
								+{sites().length - 1}
							</Button>
						</Show>
					</span>
				</>
			)}
		</Show>
	)
}
