// Places of lostplace.club around a site, to link the site to its entry there or to import others.
// The site has no API: this reads the public list page, which shows the 1000 places nearest to a position.
// One request per search, only when someone asks for it, and nothing outside the radius leaves this module.
//
// The request never holds the site's position, only the centre of a grid cell of about 1 km (`blurred`).
// Distances are computed here, from the exact position.
import { and, eq, like, or } from 'drizzle-orm'
import { decodeHTML } from 'entities'
import { NEARBY_RADII, SITE_NAME_MAX } from 'shared/src/sites/constants'
import { distanceMeters } from 'shared/src/sites/distance'
import { type NearbyInput, nearbyInput } from 'shared/src/sites/inputs'
import type { NearbyPlace, NearbyResult } from 'shared/src/sites/types'
import type { AuthCtx } from '../authz/ctx'
import { requireSiteForCtx, visibleSitesWhere } from '../authz/sites'
import type { AppDb } from '../db/client'
import { bibliography, sites, siteSources } from '../db/schema'
import { HttpError } from '../http/errors'
import { createRateLimiter } from '../http/rate-limit'
import { parseInput } from '../items/errors'

type Point = { lat: number; lng: number }
type ListedPlace = Point & { id: number; name: string }

const USER_AGENT = 'Hausmeister/1.1 (self-hosted household inventory)'
const TIMEOUT_MS = 15_000
const CACHE_TTL = 15 * 60_000
const CACHE_MAX = 20
const RADIUS_METERS = Math.max(...NEARBY_RADII) * 1000
/** The page ends after this many places. */
const LIST_MAX = 1000
/** Slack for the blurred centre and the page's rough order. */
const COVERAGE_SLACK_METERS = 2000

/** Degrees; about 1.1 km each way in Central Europe. */
const LAT_STEP = 0.01
const LNG_STEP = 0.015

const snap = (n: number, step: number) => (Math.round(n / step) * step).toFixed(3)

/** A fixed grid, not random noise: repeated searches must not average out to the position. */
const blurred = (p: Point) => ({ lat: snap(p.lat, LAT_STEP), lng: snap(p.lng, LNG_STEP) })

const placeUrl = (id: number) => `https://lostplace.club/place.php?id=${id}`

function parseList(html: string): ListedPlace[] {
	const places = new Map<number, ListedPlace>()
	for (const card of html.split(/href="[^"]*\/place\.php\?id=/).slice(1)) {
		const id = Number(/^\d{1,9}(?=")/.exec(card)?.[0])
		const heading = /information-heading">([^<]*)</.exec(card)?.[1]
		const position = /bi-geo-alt"><\/i>\s*(-?\d+(?:\.\d+)?) - (-?\d+(?:\.\d+)?)/.exec(card)
		if (!id || !heading || !position) continue
		const name = decodeHTML(heading).replace(/\s+/g, ' ').trim().slice(0, SITE_NAME_MAX)
		const lat = Number(position[1])
		const lng = Number(position[2])
		if (!name || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue
		places.set(id, { id, name, lat, lng })
	}
	return [...places.values()]
}

async function fetchList(center: ReturnType<typeof blurred>): Promise<ListedPlace[]> {
	const url = `https://lostplace.club/listenansicht.php?lat=${center.lat}&lon=${center.lng}`
	try {
		const res = await fetch(url, {
			headers: { 'user-agent': USER_AGENT, accept: 'text/html' },
			signal: AbortSignal.timeout(TIMEOUT_MS),
		})
		if (!res.ok) {
			await res.body?.cancel()
			throw new Error(`HTTP ${res.status}`)
		}
		const places = parseList(await res.text())
		// There is always a nearest place: none means that the page has changed.
		if (!places.length) throw new Error('no places in the page')
		return places
	} catch (err) {
		console.warn(`[nearby] lostplace.club failed: ${(err as Error).message}`)
		throw new HttpError(503, 'LOSTPLACE_UNAVAILABLE')
	}
}

const cache = new Map<string, { at: number; places: Promise<ListedPlace[]> }>()

function listAround(point: Point): Promise<ListedPlace[]> {
	const center = blurred(point)
	const key = `${center.lat},${center.lng}`
	const now = Date.now()
	const hit = cache.get(key)
	if (hit && now - hit.at < CACHE_TTL) return hit.places
	cache.delete(key)
	if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string)
	const entry = { at: now, places: fetchList(center) }
	cache.set(key, entry)
	entry.places.catch(() => {
		if (cache.get(key) === entry) cache.delete(key)
	})
	return entry.places
}

/** Place id there -> a visible site here that cites its page. */
function linkedSites(db: AppDb, ctx: AuthCtx, ownId: string) {
	const pattern = '%lostplace.club/place%'
	const linked = new Map<number, { id: string; name: string }>()
	for (const { id, name, url, entryUrl } of db
		.select({
			id: sites.id,
			name: sites.name,
			url: siteSources.url,
			entryUrl: bibliography.url,
		})
		.from(siteSources)
		.innerJoin(sites, eq(sites.id, siteSources.siteId))
		.leftJoin(bibliography, eq(bibliography.id, siteSources.entryId))
		.where(
			and(
				visibleSitesWhere(ctx),
				or(like(siteSources.url, pattern), like(bibliography.url, pattern)),
			),
		)
		.all()) {
		const placeId = Number(/\/place2?\.php\?id=(\d+)/.exec(entryUrl ?? url ?? '')?.[1])
		// The site the search is about comes first.
		if (placeId && (id === ownId || !linked.has(placeId))) linked.set(placeId, { id, name })
	}
	return linked
}

const limiter = createRateLimiter({ windowMs: 60_000, max: 10 })

/** Needs `edit`: whoever may not change the site has no use for the matches. */
export async function searchNearby(
	db: AppDb,
	ctx: AuthCtx,
	raw: NearbyInput,
): Promise<NearbyResult> {
	const { siteId } = parseInput(nearbyInput, raw)
	const { site } = requireSiteForCtx(db, ctx, siteId, 'edit')
	if (!limiter.hit(ctx.userId)) throw new HttpError(429, 'RATE_LIMITED')
	const listed = (await listAround(site)).map((place) => ({
		...place,
		meters: distanceMeters(site, place),
	}))
	const linked = linkedSites(db, ctx, site.id)
	const farthest = listed.reduce((max, p) => Math.max(max, p.meters), 0)
	return {
		places: listed
			.filter((p) => p.meters <= RADIUS_METERS)
			.sort((a, b) => a.meters - b.meters)
			.map((p): NearbyPlace => ({
				...p,
				url: placeUrl(p.id),
				site: linked.get(p.id) ?? null,
			})),
		completeMeters:
			listed.length < LIST_MAX ? null : Math.max(0, farthest - COVERAGE_SLACK_METERS),
	}
}
