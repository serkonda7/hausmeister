// The caller's inbox: low stock, loan requests and answers, transfers, held built-in type changes (admins).
// Opening the page marks everything as read; entries that were unread keep their "neu" mark until the page is left.

import { useInfiniteQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import { formatDateTime } from 'shared/src/format'
import { notificationText } from 'shared/src/notifications'
import { m } from 'shared/src/paraglide/messages'
import { createEffect, createMemo, For, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { PageHeader } from '~/components/ui/page-header'
import { Pill } from '~/components/ui/pill'
import { QueryStatus } from '~/components/ui/query-status'
import { notificationsQuery } from '~/lib/notification-queries'
import { rpc } from '~/lib/rpc'
import { actionErrorText } from '~/lib/run-action'

export const Route = createFileRoute('/_authed/notifications')({
	loader: ({ context }) => context.queryClient.ensureInfiniteQueryData(notificationsQuery()),
	head: () => ({ meta: [{ title: `${m.notifications_title()} · ${m.app_name()}` }] }),
	component: NotificationsPage,
})

function NotificationsPage() {
	const qc = useQueryClient()
	const q = useInfiniteQuery(() => notificationsQuery())
	const entries = createMemo(() => q.data?.pages.flatMap((p) => p.entries) ?? [])
	let marked = false
	createEffect(() => {
		if (marked || !q.data || !entries().some((e) => !e.read)) return
		marked = true
		void rpc.notifications
			.markRead({})
			.then(() => qc.invalidateQueries({ queryKey: ['notifications', 'unread'] }))
			.catch(() => {
				marked = false
			})
	})

	return (
		<div class="stack gap-4">
			<PageHeader title={m.notifications_title()} />
			<QueryStatus
				pending={q.isPending}
				error={q.isError ? actionErrorText(q.error) : undefined}
				empty={!entries().length ? m.notifications_empty() : undefined}
			/>
			<ul class="stack" aria-label={m.notifications_title()}>
				<For each={entries()}>
					{(n) => (
						<li class="stack list-row gap-1" data-testid="notification">
							<div class="cluster align-start">
								<p class="grow break">{notificationText(n)}</p>
								<Show when={!n.read}>
									<Pill>{m.notifications_new()}</Pill>
								</Show>
							</div>
							<div class="cluster gap-3 hint">
								<time datetime={new Date(n.at).toISOString()}>
									{formatDateTime(n.at)}
								</time>
								<Show when={n.item}>
									{(it) => (
										<Link
											to="/items/$itemId"
											params={{ itemId: it().id }}
											class="link"
										>
											{m.notifications_open_item()}
										</Link>
									)}
								</Show>
								<Show when={n.kind === 'item_type.conflict'}>
									<Show
										when={
											typeof n.payload.typeId === 'string' && n.payload.typeId
										}
										fallback={
											<Link to="/admin/types" class="link">
												{m.notifications_open_type()}
											</Link>
										}
									>
										{(typeId) => (
											<Link
												to="/admin/types/$typeId"
												params={{ typeId: typeId() }}
												class="link"
											>
												{m.notifications_open_type()}
											</Link>
										)}
									</Show>
								</Show>
								<Show
									when={
										n.kind.startsWith('loan.') || n.kind.startsWith('transfer.')
									}
								>
									<Link to="/loans" class="link">
										{m.notifications_open_requests()}
									</Link>
								</Show>
							</div>
						</li>
					)}
				</For>
			</ul>
			<Show when={q.hasNextPage}>
				<Button
					variant="outline"
					disabled={q.isFetchingNextPage}
					onClick={() => void q.fetchNextPage()}
				>
					{m.notifications_more()}
				</Button>
			</Show>
		</div>
	)
}
