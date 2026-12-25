// The bibliography: every work and web page the map entries cite, and where.
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound } from '@tanstack/solid-router'
import { citationText } from 'shared/src/bibliography/citation'
import type { EntryRow } from 'shared/src/bibliography/types'
import { normalizeSearchText } from 'shared/src/normalize'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { EntryDialog } from '~/components/bibliography/entry-dialog'
import { ConfirmButton } from '~/components/confirm-dialog'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { QueryStatus } from '~/components/ui/query-status'
import { SearchBar } from '~/components/ui/search-bar'
import { bibliographyQuery } from '~/lib/bibliography/queries'
import { rpc } from '~/lib/rpc'
import { actionErrorText } from '~/lib/run-action'
import { steadyData } from '~/lib/steady-data'

export const Route = createFileRoute('/_authed/bibliography')({
	beforeLoad: ({ context }) => {
		if (!context.user.canOpenMap) throw notFound()
	},
	loader: async ({ context }) => {
		await context.queryClient.ensureQueryData(bibliographyQuery())
	},
	head: () => ({ meta: [{ title: `${m.bib_title()} · ${m.app_name()}` }] }),
	component: BibliographyPage,
})

function BibliographyPage() {
	const ctx = Route.useRouteContext()
	const q = useQuery(() => bibliographyQuery())
	const all = steadyData(q)
	const writer = () => can(ctx().user, 'map.write')
	const [text, setText] = createSignal('')
	/** The id of the entry being edited, or 'new'. */
	const [editing, setEditing] = createSignal<string>()
	const edited = () => all()?.find((e) => e.id === editing())
	const shown = createMemo(() => {
		const words = normalizeSearchText(text()).split(' ').filter(Boolean)
		return (all() ?? []).filter((e) => {
			const haystack = normalizeSearchText(
				[citationText(e), e.url, e.item?.name, ...e.sites.map((s) => s.name)].join(' '),
			)
			return words.every((w) => haystack.includes(w))
		})
	})

	return (
		<div class="stack gap-4">
			<PageHeader title={m.bib_title()} description={m.bib_intro()}>
				<Show when={writer()}>
					<Button onClick={() => setEditing('new')}>
						<Icon name="plus" size={18} /> {m.bib_add()}
					</Button>
				</Show>
			</PageHeader>
			<Show when={all()?.length}>
				<SearchBar class="full-width" value={text()} onInput={setText} />
			</Show>
			<QueryStatus
				pending={q.isPending}
				error={q.isError ? actionErrorText(q.error) : undefined}
				empty={
					!all()?.length
						? m.bib_empty()
						: !shown().length
							? m.common_no_matches()
							: undefined
				}
			/>
			<Show when={shown().length}>
				<ul class="page-section" aria-label={m.bib_title()}>
					<For each={shown()}>
						{(entry) => <Entry entry={entry} onEdit={() => setEditing(entry.id)} />}
					</For>
				</ul>
			</Show>
			<EntryDialog
				open={!!editing()}
				entry={edited()}
				onClose={() => setEditing(undefined)}
			/>
		</div>
	)
}

function Entry(props: { entry: EntryRow; onEdit: () => void }) {
	const { write } = useSiteWrite()
	const e = () => props.entry
	return (
		<li class="stack list-row gap-1">
			<div class="split">
				<p class="grow break medium">{citationText(e())}</p>
				<Show when={e().canEdit}>
					<div class="row no-shrink">
						<Button
							variant="ghost"
							size="icon"
							aria-label={m.bib_edit_label({ title: e().title })}
							onClick={props.onEdit}
						>
							<Icon name="pencil" size={16} />
						</Button>
						<Show when={!e().sites.length}>
							<ConfirmButton
								label={m.bib_delete()}
								ariaLabel={m.bib_delete_label({ title: e().title })}
								question={m.bib_delete_question({ title: e().title })}
								confirmLabel={m.bib_delete()}
								variant="ghost"
								size="icon"
								destructive
								onConfirm={() =>
									write(() => rpc.bibliography.delete({ id: e().id }))
								}
							>
								<Icon name="trash" size={16} />
							</ConfirmButton>
						</Show>
					</div>
				</Show>
			</div>
			<Show when={e().url}>
				{(url) => (
					<a
						href={url()}
						class="link small break-all touch-line"
						target="_blank"
						rel="noopener noreferrer"
					>
						{url()}
					</a>
				)}
			</Show>
			<Show when={e().item}>
				{(item) => (
					<Link
						to="/items/$itemId"
						params={{ itemId: item().id }}
						class="link small touch-line"
					>
						{m.bib_item({ name: item().name })}
					</Link>
				)}
			</Show>
			<Show when={e().sites.length} fallback={<p class="hint">{m.bib_uncited()}</p>}>
				<p class="hint">
					{m.bib_cited_in()}{' '}
					<For each={e().sites}>
						{(site, i) => (
							<>
								{i() ? ', ' : ''}
								<Link to="/sites/$siteId" params={{ siteId: site.id }} class="link">
									{site.name}
								</Link>
							</>
						)}
					</For>
				</p>
			</Show>
		</li>
	)
}
