// The side column: where it is and the plain facts.
import { Link } from '@tanstack/solid-router'
import { formatIsoDay } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail } from 'shared/src/sites/types'
import { createMemo, createSignal, For, type JSX, Show } from 'solid-js'
import { SiteMapPreview } from '~/components/map/site-map'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { copyText } from '~/lib/copy-text'
import { siteAccessLabel, siteHazardLabel, siteMarker, siteSecurityLabel } from '~/lib/sites/labels'
import { partMarkers, SiteParts } from './parts'
import { formatCoordinates, routeUrl } from './position-parse'

type Facts = Pick<SiteDetail, 'lat' | 'lng' | 'built' | 'usedUntil' | 'facts'>

/** Whether and how one may go there, above the map; also on the public page of a link. */
export function SiteAccessNote(props: {
	/** `security` is left out where it must not show (public link). */
	site: Pick<SiteDetail, 'access' | 'accessNote' | 'checkedOn'> &
		Partial<Pick<SiteDetail, 'security'>>
}) {
	const restricted = () => !!props.site.access && props.site.access !== 'free'
	const security = () => props.site.security?.map(siteSecurityLabel).join(', ')
	return (
		<Show
			when={props.site.access || props.site.accessNote || security() || props.site.checkedOn}
		>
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
					<Show when={security()}>
						<p class="break">
							{m.site_security()}: {security()}
						</p>
					</Show>
					<Show when={props.site.checkedOn}>
						{(day) => (
							<p class="fine-print">
								{m.site_checked_on({ date: formatIsoDay(day()) })}
							</p>
						)}
					</Show>
				</div>
			</section>
		</Show>
	)
}

/** Goes with `SiteAccessNote`. Nothing known shows nothing: it never means safe. */
export function SiteHazards(props: { site: Pick<SiteDetail, 'hazards' | 'hazardNote'> }) {
	return (
		<Show when={props.site.hazards.length || props.site.hazardNote}>
			<section class="site-hazards" aria-label={m.site_hazards()}>
				<Icon name="alert-triangle" size={16} />
				<div>
					<p class="site-hazards-title">{m.site_hazards()}</p>
					<Show when={props.site.hazards.length}>
						<ul>
							<For each={props.site.hazards}>
								{(h) => <li class="medium">{siteHazardLabel(h)}</li>}
							</For>
						</ul>
					</Show>
					<Show when={props.site.hazardNote}>
						<p class="break pre-line">{props.site.hazardNote}</p>
					</Show>
				</div>
			</section>
		</Show>
	)
}

export function SiteFacts(props: { site: SiteDetail }) {
	const s = () => props.site
	/** The part marked on the map and in the list. */
	const [selected, setSelected] = createSignal<string>()
	const parts = createMemo(() => partMarkers(s().parts))
	let map!: HTMLDivElement
	function selectRow(id: string) {
		setSelected(id)
		map.scrollIntoView({ block: 'nearest' })
	}
	return (
		<section class="page-section" aria-label={m.site_facts()}>
			<SiteAccessNote site={s()} />
			<SiteHazards site={s()} />
			<div ref={map} class="site-mini-map">
				{/* The view is set when the map is made: a new one when the parts move. */}
				<Show
					when={JSON.stringify([
						[s().lat, s().lng],
						...s().parts.map((p) => [p.lat, p.lng, p.shape]),
					])}
					keyed
				>
					{(_positions) => (
						<SiteMapPreview
							site={siteMarker('site', s().name, s())}
							parts={parts()}
							selectedId={selected()}
						/>
					)}
				</Show>
				<Link to="/map" search={{ site: s().id }} class="site-mini-map-link focus-ring">
					<span class="sr-only">{m.site_on_map()}</span>
				</Link>
			</div>
			<SiteFactList
				site={s()}
				parts={<SiteParts site={s()} selected={selected()} onSelect={selectRow} />}
			/>
		</section>
	)
}

/** The way there, the plain facts and the parts; also on the public page of a link. */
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
				<SiteFactRows site={s()} />
			</dl>
			{props.parts}
		</>
	)
}

/** Rows of a `.facts-free` list; also on the map page. */
export function SiteFactRows(props: { site: Pick<Facts, 'built' | 'usedUntil' | 'facts'> }) {
	const s = () => props.site
	return (
		<>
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
		</>
	)
}
