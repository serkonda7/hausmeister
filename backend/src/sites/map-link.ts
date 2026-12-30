// The KML of a Google My Maps map behind a pasted link, for the import page to read like a file.
//
// The link is only searched for the map's id. The server asks nothing but Google's link
// shorteners and its KML export, and follows redirects by hand, so a link cannot make it
// call another address.
import { MAP_FILE_MAX_BYTES } from 'shared/src/sites/constants'
import { type MapLinkInput, mapLinkInput } from 'shared/src/sites/inputs'
import type { AuthCtx } from '../authz/ctx'
import { canCreateSite } from '../authz/sites'
import { HttpError } from '../http/errors'
import { createRateLimiter } from '../http/rate-limit'
import { ItemsError, parseInput } from '../items/errors'

const USER_AGENT = 'Hausmeister/1.1 (self-hosted household inventory)'
const TIMEOUT_MS = 20_000
const MAX_HOPS = 4

const SHORTENERS = ['maps.app.goo.gl', 'goo.gl']
const GOOGLE_HOST = /^(?:(?:www|maps|mymaps)\.)?google\.(?:[a-z]{2,3}|com?\.[a-z]{2})$/

const unsupported = () => new HttpError(422, 'MAP_LINK_UNSUPPORTED')
const notPublic = () => new HttpError(422, 'MAP_LINK_NOT_PUBLIC')

const request = (url: string, signal: AbortSignal) =>
	fetch(url, { headers: { 'user-agent': USER_AGENT }, redirect: 'manual', signal })

/** The id in the address of a My Maps map: /maps/d/viewer?mid=…, also /maps/d/u/0/edit?mid=… */
function mapId(url: URL): string | undefined {
	if (!GOOGLE_HOST.test(url.hostname) || !url.pathname.startsWith('/maps/d/')) return
	const id = url.searchParams.get('mid') ?? ''
	return /^[\w.-]{5,100}$/.test(id) ? id : undefined
}

async function resolveMapId(link: string, signal: AbortSignal): Promise<string> {
	let url = URL.parse(link)
	for (let hop = 0; url && hop <= MAX_HOPS; hop++) {
		// Google may put its cookie question in between.
		if (url.hostname === 'consent.google.com')
			url = URL.parse(url.searchParams.get('continue') ?? '')
		if (!url) break
		const id = mapId(url)
		if (id) return id
		if (!SHORTENERS.includes(url.hostname)) break
		// Rebuilt: no other scheme, port or credentials.
		const res = await request(`https://${url.hostname}${url.pathname}${url.search}`, signal)
		await res.body?.cancel()
		if (res.status === 404) throw notPublic()
		if (res.status >= 400) throw new Error(`short link: HTTP ${res.status}`)
		url = URL.parse(res.headers.get('location') ?? '', url.href)
	}
	throw unsupported()
}

async function readText(res: Response): Promise<string> {
	const chunks: Uint8Array[] = []
	let total = 0
	// Leaving the loop early cancels the download.
	for await (const chunk of res.body ?? []) {
		total += chunk.byteLength
		if (total > MAP_FILE_MAX_BYTES) throw new HttpError(413, 'MAP_LINK_TOO_LARGE')
		chunks.push(chunk)
	}
	return new TextDecoder().decode(Bun.concatArrayBuffers(chunks))
}

async function fetchKml(id: string, signal: AbortSignal): Promise<string> {
	const query = new URLSearchParams({ mid: id, forcekml: '1' })
	const res = await request(`https://www.google.com/maps/d/kml?${query}`, signal)
	if (!res.ok) {
		await res.body?.cancel()
		// A map that is not public asks for a login.
		const login = res.headers.get('location')?.startsWith('https://accounts.google.com/')
		if (login || [401, 403, 404].includes(res.status)) throw notPublic()
		throw new Error(`KML export: HTTP ${res.status}`)
	}
	const kml = await readText(res)
	if (!kml.includes('<kml')) throw new Error('KML export: not a KML file')
	return kml
}

const limiter = createRateLimiter({ windowMs: 60_000, max: 10 })

export async function readMapLink(ctx: AuthCtx, raw: MapLinkInput): Promise<{ kml: string }> {
	const { link } = parseInput(mapLinkInput, raw)
	if (!canCreateSite(ctx)) throw new ItemsError(403, 'SITE_FORBIDDEN')
	// Apps share the link together with the map's name.
	const url = /https?:\/\/\S+/i.exec(link)?.[0] ?? `https://${link}`
	if (!limiter.hit(ctx.userId)) throw new HttpError(429, 'RATE_LIMITED')
	const signal = AbortSignal.timeout(TIMEOUT_MS)
	try {
		return { kml: await fetchKml(await resolveMapId(url, signal), signal) }
	} catch (err) {
		if (err instanceof HttpError) throw err
		console.warn(`[map-link] Google Maps failed: ${(err as Error).message}`)
		throw new HttpError(503, 'MAP_LINK_UNAVAILABLE')
	}
}
