// The selected site beside the map, on phones a sheet from below: what the list knows at
// once, the rest as soon as it is loaded.
import { useQuery } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { sitePhotoUrl } from 'shared/src/sites/constants'
import { groupPhotos } from 'shared/src/sites/photo-groups'
import type { SiteDetail, SiteListRow } from 'shared/src/sites/types'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { QueryStatus } from '~/components/ui/query-status'
import { actionErrorText } from '~/lib/run-action'
import { SITE_CATEGORY_ICONS, siteHeritageLabel, siteUsageLabel } from '~/lib/sites/labels'
import { siteQuery } from '~/lib/sites/queries'
import { steadyData } from '~/lib/steady-data'
import { SiteAccessNote, SiteFactRows, SiteHazards } from './facts'
import { siteMeta } from './map-text'
import { PartState } from './part-state'
import { PhotoViewer } from './photos'
import { routeUrl } from './position-parse'

/** Shorter moves of the finger on the handle are taps. */
const SWIPE = 24

/** Mounted anew for each site. */
export function MapSheet(props: {
	site: SiteListRow
	distance?: number
	canEdit: boolean
	/** Starts the search around it; left out if that is on already. */
	onNear?: () => void
	onClose: () => void
}) {
	const q = useQuery(() => siteQuery(props.site.id))
	const detail = steadyData(q)
	const [open, setOpen] = createSignal(false)
	const meta = () => {
		const { usage } = props.site
		const heritage = detail()?.heritage
		return [
			siteMeta(props.site, props.distance),
			usage && siteUsageLabel(usage),
			heritage && siteHeritageLabel(heritage),
		]
			.filter(Boolean)
			.join(' · ')
	}

	let startY = 0
	let swiped = false
	const release = (e: PointerEvent) => {
		const moved = e.clientY - startY
		swiped = Math.abs(moved) > SWIPE
		if (swiped) setOpen(moved < 0)
	}

	return (
		<section class="mappage-sheet" aria-label={props.site.name}>
			<div class="mappage-sheet-panel" classList={{ open: open() }}>
				<button
					type="button"
					class="mappage-sheet-handle focus-ring"
					aria-label={m.mappage_details()}
					aria-expanded={open()}
					onPointerDown={(e) => {
						startY = e.clientY
						swiped = false
					}}
					onPointerUp={release}
					// A swipe may end in a click, too; one from the keyboard has no detail.
					onClick={(e) => (swiped && e.detail) || setOpen(!open())}
				/>
				<div class="mappage-sheet-body">
					<Show when={props.site.coverPhotoId}>
						{(photo) => (
							<Hero coverId={photo()} name={props.site.name} site={detail()} />
						)}
					</Show>
					<div class="mappage-sheet-head">
						<Show
							when={props.site.coverPhotoId}
							fallback={
								<span class="mappage-sheet-icon">
									<Icon name={SITE_CATEGORY_ICONS[props.site.category]} />
								</span>
							}
						>
							{(photo) => (
								<img
									class="mappage-sheet-thumb"
									src={sitePhotoUrl(photo(), 'thumb')}
									alt=""
									loading="lazy"
								/>
							)}
						</Show>
						<div class="grow">
							<h2 class="page-title break">{props.site.name}</h2>
							<p class="fine-print">{meta()}</p>
						</div>
						<button
							type="button"
							class="mappage-card-close focus-ring"
							aria-label={m.common_close()}
							onClick={() => props.onClose()}
						>
							<Icon name="x" size={18} />
						</button>
					</div>
					<SiteAccessNote
						site={{
							access: props.site.access,
							accessNote: detail()?.accessNote ?? null,
							security: detail()?.security,
							checkedOn: detail()?.checkedOn ?? null,
						}}
					/>
					{/* Not the list row's hazards: those count the parts', too. */}
					<Show when={detail()}>{(site) => <SiteHazards site={site()} />}</Show>
					<Show when={props.site.summary || props.site.aliases}>
						<div class="stack gap-1">
							<Show when={props.site.summary}>
								<p class="small break">{props.site.summary}</p>
							</Show>
							<Show when={props.site.aliases}>
								{(names) => (
									<p class="fine-print break">
										{m.site_also_known({ names: names() })}
									</p>
								)}
							</Show>
						</div>
					</Show>
					<Show
						when={detail()}
						fallback={
							<div>
								<QueryStatus
									pending={q.isPending}
									error={q.isError ? actionErrorText(q.error) : undefined}
								/>
							</div>
						}
					>
						{(site) => <Details site={site()} />}
					</Show>
				</div>
				<div class="mappage-sheet-actions">
					<Link
						to="/sites/$siteId"
						params={{ siteId: props.site.id }}
						class={`${buttonVariants()} grow`}
					>
						{m.mappage_open()}
					</Link>
					<a
						href={routeUrl(props.site)}
						class={buttonVariants({ variant: 'outline', size: 'icon' })}
						target="_blank"
						rel="noopener noreferrer"
						aria-label={m.site_route()}
						title={m.site_route()}
					>
						<Icon name="route" size={18} />
					</a>
					<Show when={props.onNear}>
						<Button
							variant="outline"
							size="icon"
							aria-label={m.sites_near_search()}
							title={m.sites_near_search()}
							onClick={() => props.onNear?.()}
						>
							<Icon name="radar" size={18} />
						</Button>
					</Show>
					<Show when={props.canEdit}>
						<Link
							to="/sites/$siteId/edit"
							params={{ siteId: props.site.id }}
							class={buttonVariants({ variant: 'outline', size: 'icon' })}
							aria-label={m.item_action_edit()}
							title={m.item_action_edit()}
						>
							<Icon name="pencil" size={18} />
						</Link>
					</Show>
				</div>
			</div>
		</section>
	)
}

/** The cover; it opens the photos once they are loaded. */
function Hero(props: { coverId: string; name: string; site?: SiteDetail }) {
	const album = createMemo(() => groupPhotos(props.site?.photos ?? []))
	const count = () => album().shown.length
	const [shown, setShown] = createSignal<string>()
	return (
		<>
			<button
				type="button"
				class="mappage-sheet-hero focus-ring"
				disabled={!count()}
				onClick={() => setShown(props.coverId)}
			>
				{/* Lazy: not loaded while the sheet is low. */}
				<img src={sitePhotoUrl(props.coverId)} alt={props.name} loading="lazy" />
				<Show when={count() > 1}>
					<span class="mappage-sheet-count">
						<Icon name="photo" size={16} />
						{m.site_photos_all({ count: count() })}
					</span>
				</Show>
			</button>
			<PhotoViewer album={album()} canEdit={false} openId={shown()} onOpen={setShown} />
		</>
	)
}

function Details(props: { site: SiteDetail }) {
	const s = () => props.site
	return (
		<>
			<Show when={s().built || s().usedUntil || s().facts.length}>
				<section class="stack gap-2" aria-labelledby="sheet-facts">
					<h3 id="sheet-facts" class="subheading">
						{m.site_facts()}
					</h3>
					<dl class="facts facts-free">
						<SiteFactRows site={s()} />
					</dl>
				</section>
			</Show>
			<Show when={s().parts.length}>
				<section class="stack gap-2" aria-labelledby="sheet-parts">
					<h3 id="sheet-parts" class="subheading">
						{m.site_parts()}
					</h3>
					<ol class="stack gap-2">
						<For each={s().parts}>
							{(p, i) => (
								<li class="mappage-sheet-part">
									<span class="part-number">{i() + 1}</span>
									<div class="small">
										<p class="break">{p.name}</p>
										<Show when={p.note}>
											<p class="fine-print break pre-line">{p.note}</p>
										</Show>
										<PartState part={p} />
									</div>
								</li>
							)}
						</For>
					</ol>
				</section>
			</Show>
		</>
	)
}
