// A site's page: pictures, article with sources, facts, linked items.

import { DropdownMenu } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import type { SessionUser } from 'backend/src/auth/rpc'
import { formatDate } from 'shared/src/format'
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
import { SitePhotos } from '~/components/sites/photos'
import { SiteResearch } from '~/components/sites/research'
import { SiteSources } from '~/components/sites/sources'
import { SiteTimeline } from '~/components/sites/timeline'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon, iconOf } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { Pill } from '~/components/ui/pill'
import { createPhone } from '~/lib/phone'
import { rpc } from '~/lib/rpc'
import { siteSubtitle, siteVisibilityLabel } from '~/lib/sites/labels'
import { forgetSite, siteQuery } from '~/lib/sites/queries'
import { steadyData } from '~/lib/steady-data'

export const Route = createFileRoute('/_authed/sites/$siteId/')({
	loader: async ({ context, params }) => {
		if (params.siteId.length > 64) throw notFound()
		const qc = context.queryClient
		try {
			const site = await qc.ensureQueryData(siteQuery(params.siteId))
			return { name: site.name }
		} catch (err) {
			if (isMissing(err, ['SITE_NOT_FOUND'])) throw notFound()
			throw err
		}
	},
	head: ({ loaderData }) => ({
		meta: [{ title: `${loaderData?.name ?? m.site_not_found_title()} · ${m.area_spurnase()}` }],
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
	const [photo, setPhoto] = createSignal<string>()
	const [history, setHistory] = createSignal(false)
	/** Phones: icon buttons beside the title, and the rest in the menu if there is one. */
	const phone = createPhone()
	const size = () => (phone() ? 'icon' : 'default')
	/** Only a pin and its facts so far: one card leads on instead of empty sections. */
	const bare = () =>
		canEdit() &&
		!s().photos.length &&
		!s().sources.length &&
		!s().timeline.length &&
		!s().article.trim()
	/** Sections opened from that card. */
	const [photosOpen, setPhotosOpen] = createSignal(false)
	const [sourcesOpen, setSourcesOpen] = createSignal(false)
	function addSource() {
		setSourcesOpen(true)
		// Far below the card on phones.
		document.getElementById('site-sources')?.scrollIntoView({ block: 'center' })
	}

	return (
		<article class="site-detail stack gap-4">
			<PageHeader
				title={s().name}
				description={`${siteSubtitle(s())} · ${m.site_updated({ date: formatDate(s().updatedAt) })}`}
				note={s().aliases ? m.site_also_known({ names: s().aliases! }) : undefined}
			>
				<Show when={canEdit()}>
					<div class="row no-shrink">
						<Link
							to="/sites/$siteId/edit"
							params={{ siteId: s().id }}
							class={buttonVariants({ size: size() })}
							aria-label={m.item_action_edit()}
						>
							<Icon name="pencil" size={16} />
							<Show when={!phone()}>{m.item_action_edit()}</Show>
						</Link>
						<Show when={!phone() || s().level !== 'manage'}>
							<Link
								to="/sites/$siteId/update"
								params={{ siteId: s().id }}
								class={buttonVariants({ variant: 'outline', size: size() })}
								aria-label={m.siteupdate_open()}
							>
								<Icon name="sparkles" size={16} />
								<Show when={!phone()}>{m.siteupdate_open()}</Show>
							</Link>
							<Button
								variant="outline"
								size={size()}
								aria-label={m.site_history()}
								onClick={() => setHistory(true)}
							>
								<Icon name="history" size={16} />
								<Show when={!phone()}>{m.site_history()}</Show>
							</Button>
						</Show>
						<Show when={s().level === 'manage'}>
							<SiteMenu
								site={s()}
								user={ctx().user}
								phone={phone()}
								onHistory={() => setHistory(true)}
							/>
						</Show>
					</div>
				</Show>
			</PageHeader>

			<Show when={s().unconfirmed}>
				<Unconfirmed site={s()} canEdit={canEdit()} />
			</Show>

			<Show when={s().summary}>
				<p class="site-summary break">{s().summary}</p>
			</Show>

			<div class="site-layout" classList={{ 'site-layout-bare': bare() }}>
				<div class="site-side">
					<div class="site-facts">
						<SiteFacts site={s()} />
					</div>
					<div class="site-more stack gap-4">
						<SiteLinkedItems site={s()} />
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
						</section>
					</div>
				</div>
				<div class="site-text stack gap-4">
					<Show when={!bare() && !s().article.trim() && !s().timeline.length}>
						<div class="cluster">
							<p class="hint">{m.site_article_empty()}</p>
							<Show when={canEdit()}>
								<WriteLink siteId={s().id} />
							</Show>
						</div>
					</Show>
					<Article markdown={s().article} sources={s().sources} />
					<SiteTimeline site={s()} />
					<Show when={!bare() || sourcesOpen()}>
						<SiteSources site={s()} startAdding={sourcesOpen()} />
					</Show>
					<SiteResearch site={s()} open={bare()} />
				</div>
				<div class="site-media stack gap-3">
					<Show when={bare()}>
						<section class="soft-box" aria-labelledby="site-start">
							<h2 id="site-start" class="section-title">
								{m.site_start()}
							</h2>
							<div class="cluster">
								<Show when={!photosOpen()}>
									<Button variant="outline" onClick={() => setPhotosOpen(true)}>
										<Icon name="upload" size={16} />
										{m.site_photos_add()}
									</Button>
								</Show>
								<WriteLink siteId={s().id} />
								<Show when={!sourcesOpen()}>
									<Button variant="outline" onClick={addSource}>
										<Icon name="plus" size={16} />
										{m.site_source_add()}
									</Button>
								</Show>
							</div>
						</section>
					</Show>
					<Show when={!bare() || photosOpen()}>
						<SitePhotos
							site={s()}
							openId={photo()}
							onOpen={setPhoto}
							startAdding={photosOpen()}
						/>
					</Show>
				</div>
			</div>
			<HistoryDialog site={s()} open={history()} onClose={() => setHistory(false)} />
		</article>
	)
}

function WriteLink(props: { siteId: string }) {
	return (
		<Link
			to="/sites/$siteId/edit"
			params={{ siteId: props.siteId }}
			class={buttonVariants({ variant: 'outline' })}
		>
			<Icon name="pencil" size={16} />
			{m.site_write()}
		</Link>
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
			<div class="row">
				<div class="cluster gap-1 grow">
					<Pill tone="warning">{m.site_unconfirmed()}</Pill>
					<span class="small">{m.site_unconfirmed_hint()}</span>
				</div>
				<Show when={props.canEdit}>
					<Button
						variant="outline"
						class="no-shrink"
						disabled={busy()}
						onClick={() => void confirm()}
					>
						{m.site_confirm()}
					</Button>
				</Show>
			</div>
		</div>
	)
}

function SiteMenu(props: {
	site: SiteDetail
	user: SessionUser
	/** Adds the update and the history to the menu, where they have no buttons of their own. */
	phone: boolean
	onHistory: () => void
}) {
	const { write, qc } = useSiteWrite()
	const navigate = useNavigate()
	const [dialog, setDialog] = createSignal<'share' | 'delete'>()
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
			<DropdownMenu
				class={buttonVariants({ variant: 'outline', size: 'icon' })}
				ariaLabel={m.site_more()}
				items={[
					props.phone && {
						label: m.siteupdate_open(),
						icon: iconOf('sparkles'),
						onSelect: () =>
							void navigate({
								to: '/sites/$siteId/update',
								params: { siteId: props.site.id },
							}),
					},
					props.phone && {
						label: m.site_history(),
						icon: iconOf('history'),
						onSelect: props.onHistory,
					},
					can(props.user, 'links') && {
						label: m.site_share(),
						icon: iconOf('share'),
						onSelect: () => setDialog('share'),
					},
					!props.site.unconfirmed && {
						label: m.site_unconfirm(),
						icon: iconOf('map-pin'),
						onSelect: () => void unconfirm(),
					},
					{
						label: m.site_delete(),
						icon: iconOf('trash'),
						onSelect: () => setDialog('delete'),
					},
				]}
			>
				<Icon name="dots-vertical" size={16} />
			</DropdownMenu>
			<ShareLinksDialog
				target={{ kind: 'site', id: props.site.id }}
				open={dialog() === 'share'}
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
