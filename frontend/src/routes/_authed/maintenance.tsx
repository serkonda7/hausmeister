// Maintenance across all items the caller may edit: open tasks (the most overdue first) and what was done, with cost totals per year.
import { SegmentedControl } from '@serkonda7/solid-components'
import { useInfiniteQuery, useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound } from '@tanstack/solid-router'
import { formatCents } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { unwrap } from 'solid-js/store'
import { type MaintenanceAction, MaintenanceDialog } from '~/components/items/maintenance-dialog'
import { MaintenanceHistoryEntry } from '~/components/items/maintenance-entry'
import { DuePill, intervalText, TaskActions } from '~/components/items/maintenance-task'
import { Button } from '~/components/ui/button'
import { PageHeader } from '~/components/ui/page-header'
import { QueryStatus } from '~/components/ui/query-status'
import {
	maintenanceCostsQuery,
	maintenanceHistoryQuery,
	openMaintenanceQuery,
} from '~/lib/maintenance/queries'
import { actionErrorText } from '~/lib/run-action'
import { flag, oneOf } from '~/lib/search-params'

type Search = { view?: 'done'; mine?: true }

const parseSearch = (raw: Record<string, unknown>): Search => ({
	view: oneOf(['done'], raw.view),
	mine: flag(raw.mine),
})

export const Route = createFileRoute('/_authed/maintenance')({
	validateSearch: parseSearch,
	beforeLoad: ({ context }) => {
		// Maintenance needs `edit` on an item, which nobody reaches without this right.
		if (!can(context.user, 'items.write')) throw notFound()
	},
	loaderDeps: ({ search }) => search,
	loader: ({ context, deps }) => {
		const qc = context.queryClient
		if (deps.view === 'done') {
			void qc.prefetchInfiniteQuery(maintenanceHistoryQuery())
			void qc.prefetchQuery(maintenanceCostsQuery())
		} else void qc.prefetchQuery(openMaintenanceQuery(!!deps.mine))
	},
	head: () => ({ meta: [{ title: `${m.maintenance_title()} · ${m.app_name()}` }] }),
	component: MaintenancePage,
})

type Dialog = { itemId: string; level: 'edit' | 'manage'; state: MaintenanceAction }

/** Rows only come for items the caller may edit. */
const editLevel = (level: string) => (level === 'manage' ? 'manage' : 'edit')

function ItemLink(props: { item: { id: string; name: string } }) {
	return (
		<Link to="/items/$itemId" params={{ itemId: props.item.id }} class="link break">
			{props.item.name}
		</Link>
	)
}

function Upcoming(props: { mine: boolean; open: (dialog: Dialog) => void }) {
	const q = useQuery(() => openMaintenanceQuery(props.mine))
	return (
		<>
			<QueryStatus
				pending={q.isPending}
				error={q.isError ? actionErrorText(q.error) : undefined}
				empty={q.data && !q.data.length ? m.maintenance_open_empty() : undefined}
			/>
			<ul class="stack gap-3">
				<For each={q.data}>
					{(t) => (
						<li class="stack list-row gap-2">
							<ItemLink item={t.item} />
							<div class="cluster">
								<strong class="break">{t.title}</strong>
								<DuePill task={t} />
							</div>
							<p class="hint">
								{intervalText(t)} · {t.assignee ?? m.maintenance_none()}
							</p>
							<div class="cluster gap-2">
								<TaskActions
									task={t}
									onAction={(action) =>
										props.open({
											itemId: t.item.id,
											level: editLevel(t.item.level),
											state: { action, task: { ...unwrap(t) } },
										})
									}
								/>
							</div>
						</li>
					)}
				</For>
			</ul>
		</>
	)
}

function Done(props: { open: (dialog: Dialog) => void }) {
	const q = useInfiniteQuery(() => maintenanceHistoryQuery())
	const costs = useQuery(() => maintenanceCostsQuery())
	const entries = createMemo(() => q.data?.pages.flatMap((p) => p.entries) ?? [])
	return (
		<>
			<Show when={costs.data?.length}>
				<section class="stack gap-1" aria-labelledby="maintenance-costs">
					<h2 id="maintenance-costs" class="section-title">
						{m.maintenance_costs()}
					</h2>
					<dl class="stack gap-1">
						<For each={costs.data}>
							{(c) => (
								<div class="cluster">
									<dt class="muted">{c.year}</dt>
									<dd>{formatCents(c.cents)}</dd>
								</div>
							)}
						</For>
					</dl>
				</section>
			</Show>
			<QueryStatus
				pending={q.isPending}
				error={q.isError ? actionErrorText(q.error) : undefined}
				empty={q.data && !entries().length ? m.maintenance_done_empty() : undefined}
			/>
			<ul class="stack gap-3">
				<For each={entries()}>
					{(h) => {
						const open = (action: 'editEntry' | 'deleteEntry') =>
							props.open({
								itemId: h.item.id,
								level: editLevel(h.item.level),
								state: { action, entry: { ...unwrap(h) } },
							})
						return (
							<li class="list-row">
								<MaintenanceHistoryEntry
									entry={h}
									heading={<ItemLink item={h.item} />}
									onEdit={() => open('editEntry')}
									onDelete={() => open('deleteEntry')}
								/>
							</li>
						)
					}}
				</For>
			</ul>
			<Show when={q.hasNextPage}>
				<Button
					variant="outline"
					disabled={q.isFetchingNextPage}
					onClick={() => void q.fetchNextPage()}
				>
					{m.maintenance_more()}
				</Button>
			</Show>
		</>
	)
}

function MaintenancePage() {
	const search = Route.useSearch()
	const navigate = Route.useNavigate()
	const [dialog, open] = createSignal<Dialog>()
	const view = () => search().view ?? 'open'
	return (
		<div class="stack gap-4">
			<PageHeader title={m.maintenance_title()} />
			<div class="cluster">
				<SegmentedControl
					ariaLabel={m.maintenance_view()}
					options={[
						{ value: 'open', label: m.maintenance_view_open() },
						{ value: 'done', label: m.maintenance_view_done() },
					]}
					value={view()}
					onChange={(v) =>
						void navigate({
							search: (s) => ({ ...s, view: v === 'done' ? 'done' : undefined }),
							replace: true,
						})
					}
				/>
				<Show when={view() === 'open'}>
					<SegmentedControl
						ariaLabel={m.maintenance_filter()}
						options={[
							{ value: 'all', label: m.maintenance_filter_all() },
							{ value: 'mine', label: m.maintenance_filter_mine() },
						]}
						value={search().mine ? 'mine' : 'all'}
						onChange={(v) =>
							void navigate({
								search: (s) => ({ ...s, mine: v === 'mine' ? true : undefined }),
								replace: true,
							})
						}
					/>
				</Show>
			</div>
			<Show
				when={view() === 'done'}
				fallback={<Upcoming mine={!!search().mine} open={open} />}
			>
				<Done open={open} />
			</Show>
			<Show when={dialog()} keyed>
				{(d) => <MaintenanceDialog {...d} close={() => open(undefined)} />}
			</Show>
		</div>
	)
}
