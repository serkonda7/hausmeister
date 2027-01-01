// The question whether a place of lostplace.club is the site itself: both side by side, one suggestion after the other.
import { m } from 'shared/src/paraglide/messages'
import type { NearbyPlace, SiteDetail } from 'shared/src/sites/types'
import { For, type JSX, Match, Show, Switch } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { SITE_CATEGORY_ICONS, siteCategoryLabel } from '~/lib/sites/labels'
import { PlaceLink } from './import-list'
import { distanceText } from './map-text'
import { guessedCategory } from './nearby-places'
import { formatCoordinates } from './position-parse'

export function NearbyCompare(props: {
	site: SiteDetail
	/** Places the site already cites. */
	linked: readonly NearbyPlace[]
	suggestions: readonly NearbyPlace[]
	/** The one of them to decide on; none when all are turned down. */
	current?: NearbyPlace
	busy: boolean
	onLink: (place: NearbyPlace) => void
	onReject: (place: NearbyPlace) => void
	onAgain: () => void
}) {
	return (
		<section class="sitenearby-compare stack gap-3" aria-labelledby="sitenearby-compare">
			<div class="stack gap-1">
				<h2
					id="sitenearby-compare"
					tabIndex={-1}
					class="section-title focus-ring self-start"
				>
					{m.sitenearby_match_title()}
				</h2>
				<Switch fallback={<p class="hint">{m.sitenearby_match_none()}</p>}>
					<Match when={props.linked.length}>
						<For each={props.linked}>
							{(place) => (
								<div class="cluster gap-3">
									<p class="small break">
										<Icon name="check" size={16} class="icon-inline" />{' '}
										{m.sitenearby_match_linked({ name: place.name })}
									</p>
									<PlaceLink url={place.url} />
								</div>
							)}
						</For>
					</Match>
					<Match when={props.current}>
						<p class="hint">
							{m.sitenearby_match_hint()}
							<Show when={props.suggestions.length > 1 && props.current}>
								{(place) => (
									<span role="status">
										{' '}
										{m.sitenearby_match_count({
											number: props.suggestions.indexOf(place()) + 1,
											total: props.suggestions.length,
										})}
									</span>
								)}
							</Show>
						</p>
					</Match>
					<Match when={props.suggestions.length}>
						<div class="cluster">
							<p class="hint">{m.sitenearby_match_rejected()}</p>
							<Button variant="link" onClick={() => props.onAgain()}>
								{m.sitenearby_match_again()}
							</Button>
						</div>
					</Match>
				</Switch>
			</div>
			<Show when={!props.linked.length && props.current}>
				{(place) => (
					<div class="stack gap-3">
						<div class="sitenearby-pair">
							<Side label={m.sitenearby_here()} place={props.site}>
								<Icon
									name={SITE_CATEGORY_ICONS[props.site.category]}
									size={16}
									class="icon-inline"
								/>{' '}
								{siteCategoryLabel(props.site.category)}
							</Side>
							<p class="sitenearby-apart">
								<span class="medium">{distanceText(place().meters)}</span>
								<span class="fine-print">{m.sitenearby_apart()}</span>
							</p>
							<Side label={m.sitenearby_there()} place={place()}>
								<Show when={guessedCategory(place())}>
									{(category) => (
										<>
											<Icon
												name={SITE_CATEGORY_ICONS[category()]}
												size={16}
												class="icon-inline"
											/>{' '}
											{m.sitenearby_guessed({
												category: siteCategoryLabel(category()),
											})}
										</>
									)}
								</Show>
							</Side>
						</div>
						<div class="cluster">
							<Button
								variant="outline"
								disabled={props.busy}
								onClick={() => props.onLink(place())}
							>
								<Icon name="link" size={16} />
								{m.sitenearby_match_yes()}
							</Button>
							<Button
								variant="outline"
								disabled={props.busy}
								onClick={() => props.onReject(place())}
							>
								{m.sitenearby_match_no()}
							</Button>
							<PlaceLink url={place().url} />
						</div>
					</div>
				)}
			</Show>
		</section>
	)
}

function Side(props: {
	label: string
	place: { name: string; lat: number; lng: number }
	/** Its category. */
	children: JSX.Element
}) {
	return (
		<div class="stack gap-half">
			<p class="fine-print">{props.label}</p>
			<h3 class="medium break">{props.place.name}</h3>
			<p class="small">{props.children}</p>
			<p class="fine-print numeric">{formatCoordinates(props.place)}</p>
		</div>
	)
}
