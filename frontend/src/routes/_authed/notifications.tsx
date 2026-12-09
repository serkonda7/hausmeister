// The caller's inbox: low stock, loan requests and answers, transfers.
// Opening the page marks everything as read; entries that were unread keep their "neu" mark until the page is left.
import { useInfiniteQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import { markNotificationsReadFn } from 'backend/src/notifications/functions'
import { formatDateTime } from 'shared/src/format'
import { notificationText } from 'shared/src/notifications'
import { m } from 'shared/src/paraglide/messages'
import { createEffect, For, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Pill } from '~/components/ui/pill'
import { notificationsQuery } from '~/lib/notification-queries'
import { actionErrorText } from '~/lib/run-action'

export const Route = createFileRoute('/_authed/notifications')({
	loader: ({ context }) => context.queryClient.ensureInfiniteQueryData(notificationsQuery()),
	head: () => ({ meta: [{ title: `${m.notifications_title()} · ${m.app_name()}` }] }),
	component: NotificationsPage,
})

function NotificationsPage() {
	const qc = useQueryClient()
	const q = useInfiniteQuery(() => notificationsQuery())
	const entries = () => q.data?.pages.flatMap((p) => p.entries) ?? []
	let marked = false
	createEffect(() => {
		if (marked || !q.data || !entries().some((e) => !e.read)) return
		marked = true
		void markNotificationsReadFn({ data: {} })
			.then(() => qc.invalidateQueries({ queryKey: ['notifications', 'unread'] }))
			.catch(() => {
				marked = false
			})
	})

	return (
		<div class="stack gap-4">
			<h1 class="page-title">{m.notifications_title()}</h1>
			<Show when={q.isError}>
				<p role="alert" class="error-text">
					{actionErrorText(q.error)}
				</p>
			</Show>
			<Show when={q.isSuccess && entries().length === 0}>
				<p class="muted">{m.notifications_empty()}</p>
			</Show>
			<ul class="stack" aria-label={m.notifications_title()}>
				<For each={entries()}>
					{(n) => (
						<li
							class="panel panel-tight gap-1"
							classList={{ 'panel-highlight': !n.read }}
							data-testid="notification"
						>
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
