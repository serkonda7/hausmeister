// The places of lostplace.club around a site, as a list beside a map with the sites already here.
// Ticked places become new sites, or a source of the site they match.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { SITE_IMPORT_MAX, type SiteCategory, type SiteCheck } from 'shared/src/sites/constants'
import { distanceMeters } from 'shared/src/sites/distance'
import type { ImportSiteEntry } from 'shared/src/sites/inputs'
import type { NearbyPlace, SiteListRow } from 'shared/src/sites/types'
import { createMemo, createSignal, For, type JSX, Match, Show, Switch } from 'solid-js'
import { BackButton } from '~/components/back-button'
import { SiteMap } from '~/components/map/site-map'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { Icon } from '~/components/ui/icons'
import {
	SITE_CATEGORY_ICONS,
	siteCategoryLabel,
	siteCheckLabel,
	siteMarker,
	siteVisibilityLabel,
} from '~/lib/sites/labels'
import { guessCategory } from './import-map-file'
import { findMatches, type SiteMatch } from './import-parse'
import type { createSiteImport } from './import-preview'
import { ImportSettings, TooMany } from './import-settings'
import { distanceText } from './map-text'

/** "Haus in Burg" is no castle: only what stands before the municipality counts. */
const categoryOf = (place: NearbyPlace) => guessCategory(place.name.replace(/ in .*$/, ''))

/** Nothing if the name says nothing. */
export const guessedCategory = (place: NearbyPlace): SiteCategory | undefined => {
	const category = categoryOf(place)
	return category === 'other' ? undefined : category
}

export const placeSource = (place: NearbyPlace) => ({
	text: m.sitenearby_source({ name: place.name }),
	url: place.url,
})

type Row = { id: string; name: string; place: NearbyPlace; entry: ImportSiteEntry }

const toRow = (place: NearbyPlace): Row => ({
	// Also the id of its pin; ticks stay with it.
	id: String(place.id),
	name: place.name,
	place,
	entry: {
		name: place.name,
		category: categoryOf(place),
		lat: place.lat,
		lng: place.lng,
		sources: [placeSource(place)],
	},
})

/** The pin of a site here. */
const existingId = (siteId: string) => `existing-${siteId}`
const rowId = (id: string) => `sitenearby-row-${id}`

export function NearbyPlaces(props: {
	importer: ReturnType<typeof createSiteImport>
	/** All that were found. */
	places: readonly NearbyPlace[]
	/** Those still to be compared with the site: only pins. */
	open: readonly NearbyPlace[]
	/** Those that are not the site. */
	rejected: ReadonlySet<number>
	onCompare: (placeId: number) => void
	radiusKm: number
	/** False: some within the radius may be missing. */
	complete: boolean
	sites: readonly SiteListRow[]
	/** The site searched around. */
	center: SiteListRow
	/** Start value, read once. */
	visibility: 'household' | 'private'
	/** The comparison, above the list. */
	children: JSX.Element
}) {
	const [focused, setFocused] = createSignal<string>()
	const [check, setCheck] = createSignal<SiteCheck>('unconfirmed')
	const [visibility, setVisibility] = createSignal(props.visibility)
	const [settings, setSettings] = createSignal(false)
	/** Rows that become a new site although one matches. */
	const [asNew, setAsNew] = createSignal<ReadonlySet<string>>(new Set())
	let map: HTMLDivElement | undefined
	const busy = () => props.importer.busy()

	const allRows = createMemo(() => props.places.map(toRow))
	const matches = createMemo(() => {
		const found = findMatches(allRows(), props.sites)
		if (props.rejected.size) {
			const others = findMatches(
				allRows(),
				props.sites.filter((s) => s.id !== props.center.id),
			)
			for (const id of props.rejected) {
				const other = others.get(String(id))
				if (other) found.set(String(id), other)
				else found.delete(String(id))
			}
		}
		for (const { id, site } of props.places)
			if (site) found.set(String(id), { ...site, linked: true })
		return found
	})
	const rows = createMemo(() => {
		const open = new Set(props.open.map((p) => p.id))
		return allRows().filter(
			({ place }) =>
				place.meters <= props.radiusKm * 1000 &&
				!open.has(place.id) &&
				place.site?.id !== props.center.id,
		)
	})

	const isLinked = (id: string) => !!matches().get(id)?.linked
	const isTaken = (id: string) => !isLinked(id) && !!props.importer.chosen().get(id)
	/** The site a row stands for, unless it is to become a new one. */
	const siteOf = (id: string) => {
		const site = matches().get(id)
		return site && (site.linked || !asNew().has(id)) ? site : undefined
	}
	const taken = createMemo(() => rows().filter((r) => isTaken(r.id)))
	const created = createMemo(() => taken().filter((r) => !siteOf(r.id)))
	const updates = createMemo(() =>
		taken().flatMap(({ id, place }) => {
			const site = siteOf(id)
			return site ? [{ siteId: site.id, source: placeSource(place) }] : []
		}),
	)
	const updatedIds = createMemo(() => new Set(updates().map((u) => u.siteId)))
	const newRows = createMemo(() => rows().filter((r) => !siteOf(r.id)))
	const allNew = () => newRows().every((r) => isTaken(r.id))

	/** Those around, and wherever they are, those a row stands for. */
	const sitesHere = createMemo(() => {
		const matched = new Set(rows().map((r) => matches().get(r.id)?.id))
		return props.sites
			.filter((s) => s.id !== props.center.id)
			.map((site) => ({ site, meters: distanceMeters(props.center, site) }))
			.filter((s) => s.meters <= props.radiusKm * 1000 || matched.has(s.site.id))
			.sort((a, b) => a.meters - b.meters)
			.map((s) => s.site)
	})
	const markers = createMemo(() => [
		...[props.center, ...sitesHere()].map((site) => ({
			...siteMarker(existingId(site.id), site.name, site),
			unconfirmed: false,
			center: site.id === props.center.id,
			origin: updatedIds().has(site.id) ? ('update' as const) : ('existing' as const),
		})),
		// A row that stands for a site here has that site's pin.
		...[...newRows(), ...props.open.map(toRow)].map(({ id, name, entry }) => ({
			...siteMarker(id, name, entry),
			origin: 'new' as const,
		})),
	])
	const pinOf = (id: string | undefined) => {
		const site = id && siteOf(id)
		return site ? existingId(site.id) : id
	}

	function showPin(id: string) {
		setFocused(id)
		map?.scrollIntoView({ block: 'nearest' })
	}
	function showRow(pin: string) {
		const open = props.open.find((p) => String(p.id) === pin)
		if (open) {
			setFocused(pin)
			return props.onCompare(open.id)
		}
		const row = rows().find((r) => pinOf(r.id) === pin)
		setFocused(row?.id ?? pin)
		if (row) document.getElementById(rowId(row.id))?.scrollIntoView({ block: 'center' })
	}
	function makeNew(id: string, take: boolean) {
		const next = new Set(asNew())
		if (take) next.add(id)
		else next.delete(id)
		setAsNew(next)
	}

	const submitText = () => {
		const count = created().length
		const updated = updatedIds().size
		if (count && updated) return m.siteimport_submit_both({ count, updated })
		if (updated === 1) return m.siteimport_submit_update_one()
		if (updated) return m.siteimport_submit_update({ count: updated })
		if (!count) return m.sitenearby_submit_none()
		return count === 1 ? m.siteimport_submit_one() : m.siteimport_submit({ count })
	}
	const save = () =>
		props.importer.save({
			sites: created().map((row) => row.entry),
			updates: updates(),
			visibility: visibility(),
			unconfirmed: check() === 'unconfirmed',
		})

	return (
		<>
			<div class="sitenearby-work">
				{props.children}
				<div ref={map} class="sitenearby-map">
					<SiteMap
						view="fit"
						fitTo={String(props.radiusKm)}
						markers={markers()}
						selectedId={pinOf(focused())}
						onSelect={showRow}
					/>
				</div>
				<section class="sitenearby-results stack gap-3" aria-labelledby="sitenearby-places">
					<div class="stack gap-1">
						<div class="split">
							<h2 id="sitenearby-places" class="section-title">
								{m.sitenearby_places()}
							</h2>
							<Show when={newRows().length}>
								<Button
									variant="link"
									class="inline-link-button"
									disabled={busy()}
									onClick={() =>
										props.importer.choose(
											newRows().map((r) => r.id),
											!allNew(),
										)
									}
								>
									{allNew() ? m.sitenearby_all_none() : m.sitenearby_all()}
								</Button>
							</Show>
						</div>
						<p class="hint" role="status">
							{rows().length
								? m.siteimport_selected({
										count: taken().length,
										total: rows().filter((r) => !isLinked(r.id)).length,
									})
								: m.sitenearby_none({ km: props.radiusKm })}
						</p>
						<Show when={!props.complete}>
							<p class="hint">{m.sitenearby_incomplete()}</p>
						</Show>
						<Show when={newRows().length}>
							<p class="hint">{m.sitenearby_places_hint()}</p>
						</Show>
						<ul class="siteimport-legend" aria-label={m.siteimport_legend()}>
							<li>{m.siteimport_new()}</li>
							<li class="origin-existing">{m.siteimport_existing()}</li>
							<li class="origin-update">{m.siteimport_updated()}</li>
						</ul>
					</div>
					<Show when={rows().length}>
						<ul class="sitenearby-list divided" aria-labelledby="sitenearby-places">
							<For each={rows()}>
								{(row) => (
									<PlaceRow
										row={row}
										match={matches().get(row.id)}
										taken={isTaken(row.id)}
										asNew={asNew().has(row.id)}
										focused={focused() === row.id}
										disabled={busy()}
										onToggle={(take) => props.importer.choose([row.id], take)}
										onAsNew={(take) => makeNew(row.id, take)}
										onFocus={() => showPin(row.id)}
									/>
								)}
							</For>
						</ul>
					</Show>
				</section>
			</div>
			<div class="save-bar save-bar-sticky stack gap-3">
				<TooMany count={taken().length} />
				{/* Only new sites have these. */}
				<Show when={created().length && settings()}>
					<ImportSettings
						id="sitenearby-settings"
						hints
						check={check()}
						onCheck={setCheck}
						visibility={visibility()}
						onVisibility={setVisibility}
						disabled={busy()}
					/>
				</Show>
				<div class="cluster gap-2">
					<Button
						size="lg"
						disabled={busy() || !taken().length || taken().length > SITE_IMPORT_MAX}
						onClick={() => void save()}
					>
						{busy() ? m.item_saving() : submitText()}
					</Button>
					<BackButton to="/sites/$siteId" params={{ siteId: props.center.id }} />
					<Show when={created().length}>
						<Button
							variant="ghost"
							aria-expanded={settings()}
							aria-controls={settings() ? 'sitenearby-settings' : undefined}
							onClick={() => setSettings(!settings())}
						>
							<Icon name="settings" size={16} />
							{m.sitenearby_settings({
								check: siteCheckLabel(check()),
								visibility: siteVisibilityLabel(visibility()),
							})}
						</Button>
					</Show>
				</div>
			</div>
		</>
	)
}

function PlaceRow(props: {
	row: Row
	match: SiteMatch | undefined
	taken: boolean
	asNew: boolean
	focused: boolean
	disabled: boolean
	onToggle: (take: boolean) => void
	onAsNew: (asNew: boolean) => void
	onFocus: () => void
}) {
	const place = () => props.row.place
	const updates = () => !!props.match && !props.asNew
	return (
		<li
			class="sitenearby-row"
			id={rowId(props.row.id)}
			data-focused={props.focused ? '' : undefined}
		>
			<Checkbox
				label={
					<span class="sr-only">
						{updates()
							? m.siteimport_select_update({ name: place().name })
							: m.siteimport_select({ name: place().name })}
					</span>
				}
				checked={props.taken}
				disabled={props.disabled || props.match?.linked}
				onChange={props.onToggle}
			/>
			<div class="stack gap-0">
				<button
					type="button"
					class="siteimport-name focus-ring"
					aria-pressed={props.focused}
					onClick={() => props.onFocus()}
				>
					<Icon name={SITE_CATEGORY_ICONS[props.row.entry.category]} size={18} />
					<span class="medium break">{place().name}</span>
				</button>
				<p class="fine-print">{siteCategoryLabel(props.row.entry.category)}</p>
				<Show when={props.match}>
					{(match) => (
						<>
							<p class="small break">
								<Switch fallback={m.sitenearby_updates()}>
									<Match when={match().linked}>{m.sitenearby_linked_to()}</Match>
									<Match when={props.asNew}>{m.sitenearby_as_new()}</Match>
								</Switch>{' '}
								<Link
									to="/sites/$siteId"
									params={{ siteId: match().id }}
									class="link"
								>
									{match().name}
								</Link>
								<Show when={!match().linked}>
									{' · '}
									{m.sitenearby_distance({
										distance: distanceText(match().meters ?? 0),
									})}
								</Show>
							</p>
							<Show when={props.taken}>
								<Button
									variant="link"
									size="sm"
									class="sitenearby-switch"
									disabled={props.disabled}
									onClick={() => props.onAsNew(!props.asNew)}
								>
									{props.asNew
										? m.sitenearby_make_update()
										: m.sitenearby_make_new()}
								</Button>
							</Show>
						</>
					)}
				</Show>
			</div>
			<div class="sitenearby-far">
				<span class="fine-print numeric">{distanceText(place().meters)}</span>
				<a
					class="btn btn-ghost btn-icon"
					href={place().url}
					target="_blank"
					rel="noopener noreferrer"
					aria-label={m.sitenearby_open_name({ name: place().name })}
					title={m.sitenearby_open()}
				>
					<Icon name="external-link" size={16} />
				</a>
			</div>
		</li>
	)
}
