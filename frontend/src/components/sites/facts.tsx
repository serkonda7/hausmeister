// The side column: where it is and the plain facts.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail } from 'shared/src/sites/types'
import { createMemo, createSignal, For, type JSX, Show } from 'solid-js'
import { SiteMap, SiteMapPreview } from '~/components/map/site-map'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { copyText } from '~/lib/copy-text'
import { siteAccessLabel, siteMarker } from '~/lib/sites/labels'
import { partAnchor, partMarkers, SiteParts } from './parts'
import { formatCoordinates, geoportalUrl, routeUrl } from './position-parse'

type Facts = Pick<SiteDetail, 'lat' | 'lng' | 'built' | 'usedUntil' | 'facts'>

/** Whether and how one may go there, at the top of the page; also on the public page of a link. */
export function SiteAccessNote(props: { site: Pick<SiteDetail, 'access' | 'accessNote'> }) {
	const restricted = () => !!props.site.access && props.site.access !== 'free'
	return (
		<Show when={props.site.access || props.site.accessNote}>
			<section class="site-access" aria-label={m.site_access()}>
				<Icon name={restricted() ? 'lock' : 'map-pin'} size={16} />
				<div>
					<Show when={props.site.access}>
						{(a) => (
							<p
								class="medium"
								classList={{ 'site-access-restricted': restricted() }}
							>
								{siteAccessLabel(a())}
							</p>
						)}
					</Show>
					<Show when={props.site.accessNote}>
						<p class="break pre-line">{props.site.accessNote}</p>
					</Show>
				</div>
			</section>
		</Show>
	)
}

export function SiteFacts(props: {
	site: SiteDetail
	/** Nothing written yet: the research links are the next step. */
	openResearch: boolean
}) {
	const s = () => props.site
	/** The part marked on the map and in the list. */
	const [selected, setSelected] = createSignal<string>()
	const markers = createMemo(() => [siteMarker('site', s().name, s()), ...partMarkers(s().parts)])
	let map!: HTMLDivElement
	function selectPin(id: string) {
		if (id === 'site') return
		setSelected(id)
		document.getElementById(partAnchor(id))?.scrollIntoView({ block: 'nearest' })
	}
	function selectRow(id: string) {
		setSelected(id)
		map.scrollIntoView({ block: 'nearest' })
	}
	return (
		<section class="page-section" aria-label={m.site_facts()}>
			<div ref={map} class="site-mini-map">
				{/* The view is set when the map is made: a new one when the parts move. */}
				<Show when={JSON.stringify([s(), ...s().parts].map((p) => [p.lat, p.lng]))} keyed>
					{(_positions) => (
						<Show
							when={s().parts.length}
							fallback={<SiteMapPreview site={siteMarker('site', s().name, s())} />}
						>
							<SiteMap
								parts
								embedded
								view="fit"
								markers={markers()}
								selectedId={selected()}
								onSelect={selectPin}
							/>
						</Show>
					)}
				</Show>
				<Show
					when={s().parts.length}
					fallback={
						<Link
							to="/map"
							search={{ site: s().id }}
							class="site-mini-map-link focus-ring"
						>
							<span class="sr-only">{m.site_on_map()}</span>
						</Link>
					}
				>
					<Link to="/map" search={{ site: s().id }} class="site-big-map-link focus-ring">
						{m.site_big_map()}
					</Link>
				</Show>
			</div>
			<SiteFactList
				site={s()}
				parts={<SiteParts site={s()} selected={selected()} onSelect={selectRow} />}
			/>
			<details class="site-research" open={props.openResearch}>
				<summary class="section-title focus-ring">{m.site_research()}</summary>
				<a
					class="link small touch-line"
					href={`https://commons.wikimedia.org/wiki/Special:MediaSearch?type=image&search=${encodeURIComponent(s().name)}`}
					target="_blank"
					rel="noopener noreferrer"
				>
					{m.site_research_photos()}{' '}
					<Icon name="external-link" size={14} class="icon-inline" />
				</a>
				<a
					class="link small touch-line"
					href={geoportalUrl(s())}
					target="_blank"
					rel="noopener noreferrer"
				>
					{m.site_research_geoportal()}{' '}
					<Icon name="external-link" size={14} class="icon-inline" />
				</a>
				<Show when={s().level !== 'view'}>
					<Link
						to="/sites/$siteId/nearby"
						params={{ siteId: s().id }}
						class="link small touch-line"
					>
						{m.sitenearby_title()}
					</Link>
				</Show>
				<p class="hint">{m.site_research_height()}</p>
			</details>
		</section>
	)
}

/** The way there, the parts and the plain facts; also on the public page of a link. */
export function SiteFactList(props: { site: Facts; parts?: JSX.Element }) {
	const s = () => props.site
	const coordinates = () => formatCoordinates(s())
	const copy = () =>
		copyText(coordinates(), {
			copied: m.site_coordinates_copied(),
			failed: m.site_coordinates_copy_failed(),
		})
	return (
		<>
			<a
				href={routeUrl(s())}
				class={buttonVariants({ variant: 'outline' })}
				target="_blank"
				rel="noopener noreferrer"
			>
				<Icon name="external-link" size={16} />
				{m.site_route()}
			</a>
			{props.parts}
			<dl class="facts facts-free">
				<dt class="hint">{m.site_coordinates()}</dt>
				<dd class="row gap-1">
					<span class="break">{coordinates()}</span>
					<Button
						variant="ghost"
						size="icon"
						class="facts-copy"
						aria-label={m.site_coordinates_copy()}
						title={m.site_coordinates_copy()}
						onClick={() => void copy()}
					>
						<Icon name="copy" size={16} />
					</Button>
				</dd>
				<Show when={s().built}>
					<dt class="hint">{m.site_built()}</dt>
					<dd class="break">{s().built}</dd>
				</Show>
				<Show when={s().usedUntil}>
					<dt class="hint">{m.site_used_until()}</dt>
					<dd class="break">{s().usedUntil}</dd>
				</Show>
				<For each={s().facts}>
					{(row) => (
						<>
							<dt class="hint">{row.label}</dt>
							<dd class="break">{row.value}</dd>
						</>
					)}
				</For>
			</dl>
		</>
	)
}
