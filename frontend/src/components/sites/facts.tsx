// The side column: where it is and the plain facts.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { siteStatus } from 'shared/src/sites/constants'
import type { SiteDetail } from 'shared/src/sites/types'
import { Show } from 'solid-js'
import { SiteMapPreview } from '~/components/map/site-map'
import { buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { SITE_CATEGORY_ICONS, siteAccessLabel, siteConditionLabel } from '~/lib/sites/labels'

type Facts = Pick<
	SiteDetail,
	'lat' | 'lng' | 'built' | 'usedUntil' | 'condition' | 'access' | 'accessNote'
>

export function SiteFacts(props: { site: SiteDetail }) {
	const s = () => props.site
	return (
		<section class="page-section" aria-label={m.site_facts()}>
			<div class="site-mini-map">
				<SiteMapPreview
					lat={s().lat}
					lng={s().lng}
					label={s().name}
					status={siteStatus(s())}
					icon={SITE_CATEGORY_ICONS[s().category]}
				/>
				<Link to="/map" search={{ site: s().id }} class="site-mini-map-link focus-ring">
					<span class="sr-only">{m.site_on_map()}</span>
				</Link>
			</div>
			<SiteFactList site={s()} />
		</section>
	)
}

/** The way there and the plain facts; also on the public page of a link. */
export function SiteFactList(props: { site: Facts }) {
	const s = () => props.site
	const route = () => `https://www.openstreetmap.org/directions?to=${s().lat}%2C${s().lng}`
	return (
		<>
			<a
				href={route()}
				class={buttonVariants({ variant: 'outline' })}
				target="_blank"
				rel="noopener noreferrer"
			>
				<Icon name="external-link" size={16} />
				{m.site_route()}
			</a>
			<Show
				when={s().built || s().usedUntil || s().condition || s().access || s().accessNote}
			>
				<dl class="facts">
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
				</dl>
			</Show>
		</>
	)
}
