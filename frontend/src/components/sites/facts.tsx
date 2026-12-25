// The side column: where it is and the plain facts.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail } from 'shared/src/sites/types'
import { For, Show } from 'solid-js'
import { SiteMapPreview } from '~/components/map/site-map'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { showToast } from '~/components/ui/toast'
import { SITE_CATEGORY_ICONS, siteAccessLabel, siteConditionLabel } from '~/lib/sites/labels'
import { partMarkers } from './parts'
import { formatCoordinates, geoportalUrl, routeUrl } from './position-parse'

type Facts = Pick<
	SiteDetail,
	'lat' | 'lng' | 'built' | 'usedUntil' | 'condition' | 'access' | 'accessNote' | 'facts'
>

export function SiteFacts(props: { site: SiteDetail }) {
	const s = () => props.site
	return (
		<section class="page-section" aria-label={m.site_facts()}>
			<div class="site-mini-map">
				{/* The view is set when the map is made: a new one when the parts move. */}
				<Show when={JSON.stringify(s().parts.map((p) => [p.lat, p.lng]))} keyed>
					{(_positions) => (
						<SiteMapPreview
							lat={s().lat}
							lng={s().lng}
							label={s().name}
							gone={s().condition === 'gone'}
							icon={SITE_CATEGORY_ICONS[s().category]}
							parts={partMarkers(s().parts)}
						/>
					)}
				</Show>
				<Link to="/map" search={{ site: s().id }} class="site-mini-map-link focus-ring">
					<span class="sr-only">{m.site_on_map()}</span>
				</Link>
			</div>
			<SiteFactList site={s()} />
			<div class="stack gap-1">
				<h2 class="section-title">{m.site_research()}</h2>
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
				<p class="hint">{m.site_research_height()}</p>
			</div>
		</section>
	)
}

/** The way there and the plain facts; also on the public page of a link. */
export function SiteFactList(props: { site: Facts }) {
	const s = () => props.site
	const coordinates = () => formatCoordinates(s())
	async function copy() {
		try {
			await navigator.clipboard.writeText(coordinates())
			showToast({ title: m.site_coordinates_copied() })
		} catch {
			// No clipboard without HTTPS: they are on the page to select.
			showToast({ title: m.site_coordinates_copy_failed(), variant: 'error' })
		}
	}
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
				<Show when={s().built}>
					<dt class="hint">{m.site_built()}</dt>
					<dd class="break">{s().built}</dd>
				</Show>
				<Show when={s().usedUntil}>
					<dt class="hint">{m.site_used_until()}</dt>
					<dd class="break">{s().usedUntil}</dd>
				</Show>
				<Show when={s().condition}>
					{(c) => (
						<>
							<dt class="hint">{m.site_condition()}</dt>
							<dd>{siteConditionLabel(c())}</dd>
						</>
					)}
				</Show>
				<Show when={s().access || s().accessNote}>
					<dt class="hint">{m.site_access()}</dt>
					<dd class="break">
						<Show when={s().access}>{(a) => <p>{siteAccessLabel(a())}</p>}</Show>
						<Show when={s().accessNote}>
							<p class="hint pre-line">{s().accessNote}</p>
						</Show>
					</dd>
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
