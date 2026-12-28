// A site's page: pictures, article with sources, facts, linked items.

import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import type { SessionUser } from 'backend/src/auth/rpc'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import type { SiteDetail } from 'shared/src/sites/types'
import { createSignal, Show } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { isMissing, NotFoundCard } from '~/components/items/not-found'
import { ShareLinksDialog } from '~/components/share/share-links'
import { Article } from '~/components/sites/article'
import { SiteFacts } from '~/components/sites/facts'
import { HistoryDialog } from '~/components/sites/history'
import { SiteLinkedItems } from '~/components/sites/linked-items'
import { SiteParts } from '~/components/sites/parts'
import { SitePhotos } from '~/components/sites/photos'
import { ShareDialog } from '~/components/sites/sharing'
import { SiteSources } from '~/components/sites/sources'
import { SiteTimeline } from '~/components/sites/timeline'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button, buttonVariants } from '~/components/ui/button'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { Pill } from '~/components/ui/pill'
import { principalsQuery } from '~/lib/items/queries'
import { rpc } from '~/lib/rpc'
import { siteSubtitle, siteVisibilityLabel } from '~/lib/sites/labels'
import { forgetSite, siteQuery } from '~/lib/sites/queries'
import { steadyData } from '~/lib/steady-data'

export const Route = createFileRoute('/_authed/sites/$siteId/')({
	loader: async ({ context, params }) => {
		if (params.siteId.length > 64) throw notFound()
		const qc = context.queryClient
		if (can(context.user, 'map.write')) {
			// Read by the share dialog.
			void qc.prefetchQuery(principalsQuery())
		}
		try {
			const site = await qc.ensureQueryData(siteQuery(params.siteId))
			return { name: site.name }
		} catch (err) {
			if (isMissing(err, ['SITE_NOT_FOUND'])) throw notFound()
			throw err
		}
	},
	head: ({ loaderData }) => ({
		meta: [{ title: `${loaderData?.name ?? m.site_not_found_title()} · ${m.app_name()}` }],
	}),
	notFoundComponent: () => <NotFoundCard kind="site" />,
	component: SitePage,
})

function SitePage() {
	const params = Route.useParams()
	const q = useQuery(() => siteQuery(params().siteId))
	const site = steadyData(q)
	return (
		<Show
			when={site()}
			fallback={
				<Show when={q.isError}>
					<NotFoundCard kind="site" />
				</Show>
			}
		>
			{(site) => (
				<Show when={site().id} keyed>
					{(_id) => <SiteView site={site()} />}
				</Show>
			)}
		</Show>
	)
}

function SiteView(props: { site: SiteDetail }) {
	const ctx = Route.useRouteContext()
	const s = () => props.site
	const canEdit = () => s().level !== 'view'
	/** Not just a single shared entry: visibility is for people with the map right. */
	const onMap = () => can(ctx().user, 'map.read')
	const [photo, setPhoto] = createSignal<string>()
	const [history, setHistory] = createSignal(false)

	return (
		<article class="stack gap-4">
			<PageHeader
				title={s().name}
				description={siteSubtitle(s())}
				note={s().aliases ? m.site_also_known({ names: s().aliases! }) : undefined}
			>
				<Show when={canEdit()}>
					<div class="row">
						<Link
							to="/sites/$siteId/edit"
							params={{ siteId: s().id }}
							class={buttonVariants()}
						>
							<Icon name="pencil" size={16} />
							{m.item_action_edit()}
						</Link>
						<Button variant="outline" onClick={() => setHistory(true)}>
							<Icon name="history" size={16} />
							{m.site_history()}
						</Button>
						<Show when={s().level === 'manage'}>
							<SiteMenu site={s()} user={ctx().user} />
						</Show>
					</div>
				</Show>
			</PageHeader>

			<Show when={s().unconfirmed}>
				<Unconfirmed site={s()} canEdit={canEdit()} />
			</Show>

			<div class="site-layout">
				<div class="site-main">
					<div class="site-media">
						<SitePhotos site={s()} openId={photo()} onOpen={setPhoto} />
					</div>
					<div class="site-text stack gap-4">
						<Show when={s().summary}>
							<p class="site-summary break">{s().summary}</p>
						</Show>
						<Show when={!s().article.trim() && !s().timeline.length}>
							<p class="hint">{m.site_article_empty()}</p>
						</Show>
						<Article markdown={s().article} sources={s().sources} />
						<SiteTimeline site={s()} />
						<SiteParts site={s()} />
						<SiteSources site={s()} />
					</div>
				</div>
				<div class="site-side">
					<div class="site-facts">
						<SiteFacts site={s()} />
					</div>
					<div class="site-more stack gap-4">
						<SiteLinkedItems site={s()} />
						<Show when={onMap()}>
							<section class="page-section" aria-label={m.site_visibility()}>
								<p class="small muted">
									<Icon
										name={s().visibility === 'private' ? 'lock' : 'user'}
										class="icon-inline"
										size={16}
									/>
									{m.site_visible_for({
										who: siteVisibilityLabel(s().visibility),
									})}
								</p>
								<Show when={s().sharedWith?.length}>
									<p class="small muted break">
										{m.site_shared_with({
											names: (s().sharedWith ?? [])
												.map((p) => p.displayName)
												.join(', '),
										})}
									</p>
								</Show>
							</section>
						</Show>
					</div>
				</div>
			</div>
			<HistoryDialog site={s()} open={history()} onClose={() => setHistory(false)} />
		</article>
	)
}

function Unconfirmed(props: { site: SiteDetail; canEdit: boolean }) {
	const { write, busy } = useSiteWrite()
	const confirm = () => {
		const { id, version } = props.site
		return write(() => rpc.sites.update({ id, version, unconfirmed: false }), {
			success: m.site_confirm_done(),
		})
	}
	return (
		<div class="soft-box">
			<div class="split">
				<div class="cluster">
					<Pill tone="warning">{m.site_unconfirmed()}</Pill>
					<span class="small">{m.site_unconfirmed_hint()}</span>
				</div>
				<Show when={props.canEdit}>
					<Button disabled={busy()} onClick={() => void confirm()}>
						{m.site_confirm()}
					</Button>
				</Show>
			</div>
		</div>
	)
}

function SiteMenu(props: { site: SiteDetail; user: SessionUser }) {
	const { write, qc } = useSiteWrite()
	const navigate = useNavigate()
	const [dialog, setDialog] = createSignal<'share' | 'link' | 'delete'>()
	const close = () => setDialog(undefined)

	const unconfirm = () => {
		const { id, version } = props.site
		return write(() => rpc.sites.update({ id, version, unconfirmed: true }))
	}
	const remove = () => {
		const { id, version, name } = props.site
		return write(() => rpc.sites.delete({ id, version }), {
			success: m.site_deleted({ name }),
			done: async () => {
				await navigate({ to: '/map', replace: true })
				forgetSite(qc, id)
			},
		})
	}

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger variant="outline" size="icon" aria-label={m.site_more()}>
					<Icon name="dots-vertical" size={16} />
				</DropdownMenuTrigger>
				<DropdownMenuContent>
					<DropdownMenuItem onSelect={() => setDialog('share')}>
						<Icon name="share" size={16} />
						{m.site_share()}
					</DropdownMenuItem>
					<Show when={can(props.user, 'links')}>
						<DropdownMenuItem onSelect={() => setDialog('link')}>
							<Icon name="link" size={16} />
							{m.share_link()}
						</DropdownMenuItem>
					</Show>
					<Show when={!props.site.unconfirmed}>
						<DropdownMenuItem onSelect={() => void unconfirm()}>
							<Icon name="map-pin" size={16} />
							{m.site_unconfirm()}
						</DropdownMenuItem>
					</Show>
					<DropdownMenuItem onSelect={() => setDialog('delete')}>
						<Icon name="trash" size={16} />
						{m.site_delete()}
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<ShareDialog
				site={props.site}
				user={props.user}
				open={dialog() === 'share'}
				onClose={close}
			/>
			<ShareLinksDialog
				target={{ kind: 'site', id: props.site.id }}
				open={dialog() === 'link'}
				onClose={close}
			/>
			<ConfirmDialog
				label={m.site_delete()}
				question={m.site_delete_question({ name: props.site.name })}
				destructive
				open={dialog() === 'delete'}
				onClose={close}
				onConfirm={remove}
			/>
		</>
	)
}
