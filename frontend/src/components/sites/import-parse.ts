// Reads the text pasted into the import: an AI's answer with JSON in it.
// Every entry is checked on its own with the schema the server uses.
import { type } from 'arktype'
import { normalizeSearchText } from 'shared/src/normalize'
import { m } from 'shared/src/paraglide/messages'
import { SITE_IMPORT_MAX } from 'shared/src/sites/constants'
import { distanceMeters } from 'shared/src/sites/distance'
import { type ImportSiteEntry, importSiteEntry } from 'shared/src/sites/inputs'
import { findJson, isObject, type Json, NOTHING } from '~/components/ai-import/find-json'
import { distanceText } from './map-text'

export type ImportRow = {
	/** Position in the import, also the id of its pin. */
	id: string
	name: string
	/** Missing when there are errors. */
	entry?: ImportSiteEntry
	errors: string[]
}
/** `name`: of the map the rows are from, if it has one. */
export type ImportResult = { rows: ImportRow[]; name?: string } | { error: string }

/** The list, a list inside an object ({ "sites": […] }), or a single entry. */
function findList(json: unknown): unknown[] {
	if (Array.isArray(json)) return json
	if (!isObject(json)) return []
	if ('name' in json) return [json]
	return Object.values(json).find((v): v is unknown[] => Array.isArray(v)) ?? []
}

const asText = (v: unknown) => (typeof v === 'number' ? String(v) : v)

/** Two-part rows. Also takes { "Nutzfläche": "750 m²" }; rows without a second part are unknown ones. */
function tidyRows(data: unknown, first: string, second: string): unknown {
	const rows = isObject(data)
		? Object.entries(data).map(([a, b]) => ({ [first]: a, [second]: b }))
		: data
	if (!Array.isArray(rows)) return rows
	return rows
		.map((r: unknown) =>
			isObject(r) ? { [first]: asText(r[first]), [second]: asText(r[second]) } : r,
		)
		.filter((r) => !isObject(r) || (r[second] !== null && r[second] !== ''))
}

function tidyPosition(entry: Json) {
	for (const key of ['lat', 'lng']) {
		const v = entry[key]
		if (typeof v === 'string' && Number.isFinite(Number(v))) entry[key] = Number(v)
	}
}

const withoutUnknown = (raw: Json): Json =>
	Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null && v !== ''))

function tidyPart(raw: unknown): unknown {
	if (!isObject(raw)) return raw
	const part = withoutUnknown(raw)
	tidyPosition(part)
	if (part.hazards !== undefined) part.hazards = tidyList(part.hazards)
	return part
}

/** One value or "a, b" for a list of allowed values. */
const tidyList = (v: unknown) =>
	typeof v === 'string'
		? v
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean)
		: v

/** Forgives what AIs like to mix up: numbers as text, years as numbers, null for "unknown". */
export function tidy(raw: Json): Json {
	const entry = withoutUnknown(raw)
	tidyPosition(entry)
	for (const key of ['built', 'usedUntil']) {
		if (typeof entry[key] === 'number') entry[key] = String(entry[key])
	}
	for (const key of ['hazards', 'security']) {
		if (entry[key] !== undefined) entry[key] = tidyList(entry[key])
	}
	if (entry.facts !== undefined) entry.facts = tidyRows(entry.facts, 'label', 'value')
	if (entry.timeline !== undefined) entry.timeline = tidyRows(entry.timeline, 'date', 'text')
	if (Array.isArray(entry.parts)) entry.parts = entry.parts.map(tidyPart)
	return entry
}

const FIELDS: Record<string, () => string> = {
	name: m.siteform_name,
	aliases: m.siteform_aliases,
	category: m.siteform_category,
	lat: m.siteimport_lat,
	lng: m.siteimport_lng,
	condition: m.siteform_condition,
	usage: m.siteform_usage,
	access: m.siteform_access,
	accessNote: m.siteform_access_note,
	hazards: m.siteform_hazards,
	hazardNote: m.siteform_hazard_note,
	security: m.siteform_security,
	checkedOn: m.siteform_checked_on,
	heritage: m.siteform_heritage,
	built: m.siteform_built,
	usedUntil: m.siteform_used_until,
	facts: m.siteimport_data,
	timeline: m.site_timeline,
	summary: m.siteform_summary,
	article: m.siteform_article,
	sources: m.site_sources,
	parts: m.site_parts,
}
const SHORT_VALUES = [
	'category',
	'lat',
	'lng',
	'condition',
	'usage',
	'access',
	'hazards',
	'security',
	'checkedOn',
	'heritage',
]

export function errorText(entry: Json, path: readonly unknown[]): string {
	const key = String(path[0])
	const row = typeof path[1] === 'number' ? path[1] + 1 : undefined
	const field =
		key === 'sources' && row
			? m.siteimport_source({ number: row })
			: key === 'parts' && row
				? m.siteimport_part({ number: row })
				: key === 'facts' && row
					? m.siteimport_data_row({ number: row })
					: key === 'timeline' && row
						? m.siteimport_timeline_row({ number: row })
						: (FIELDS[key]?.() ?? key)
	const value = entry[key]
	if (value === undefined) return m.siteimport_field_missing({ field })
	if (SHORT_VALUES.includes(key))
		return m.siteimport_field_value({ field, value: String(value).slice(0, 60) })
	return m.siteimport_field_invalid({ field })
}

export function readRow(raw: unknown, index: number): ImportRow {
	const unnamed: string = m.siteimport_unnamed({ number: index + 1 })
	const row = { id: String(index), name: unnamed }
	if (!isObject(raw)) return { ...row, errors: [m.siteimport_not_object()] }
	const entry = tidy(raw)
	if (typeof entry.name === 'string' && entry.name.trim()) row.name = entry.name.trim()
	const parsed = importSiteEntry(entry)
	if (parsed instanceof type.errors) {
		const errors = parsed.issues.map((issue) => errorText(entry, issue.path))
		return { ...row, errors: [...new Set(errors)] }
	}
	return { ...row, entry: parsed, errors: [] }
}

export function parseImport(text: string): ImportResult {
	const json = findJson(text, '[]')
	if (json === NOTHING) return { error: m.siteimport_error_json() }
	const list = findList(json)
	if (!list.length) return { error: m.siteimport_error_empty() }
	if (list.length > SITE_IMPORT_MAX)
		return {
			error: m.siteimport_error_too_many({ count: list.length, max: SITE_IMPORT_MAX }),
		}
	return { rows: list.map(readRow) }
}

type Place = { name: string; lat: number; lng: number }

const SAME_SPOT_METERS = 100
export const SIMILAR_NAME_METERS = 5000
/** A name this frequent ("Verlassenes Haus") says nothing about being the same place. */
const GENERIC_NAME_COUNT = 3

export function genericNames(places: readonly { name: string }[]): ReadonlySet<string> {
	const counts = new Map<string, number>()
	for (const { name } of places) {
		const key = normalizeSearchText(name)
		counts.set(key, (counts.get(key) ?? 0) + 1)
	}
	return new Set([...counts].filter(([, n]) => n >= GENERIC_NAME_COUNT).map(([name]) => name))
}

export function isLikelySame(
	a: Place,
	b: Place,
	meters: number,
	generic: ReadonlySet<string>,
): boolean {
	if (meters <= SAME_SPOT_METERS) return true
	const x = normalizeSearchText(a.name)
	const y = normalizeSearchText(b.name)
	if (generic.has(x) || generic.has(y)) return false
	if (x === y) return true
	return meters <= SIMILAR_NAME_METERS && (x.includes(y) || y.includes(x))
}

/** The nearest of `others` that is probably `place`. */
function closestSame<T extends Place>(
	place: Place,
	others: readonly T[],
	generic: ReadonlySet<string>,
): { place: T; meters: number } | undefined {
	let best: { place: T; meters: number } | undefined
	for (const other of others) {
		const meters = distanceMeters(place, other)
		if ((!best || meters < best.meters) && isLikelySame(place, other, meters, generic))
			best = { place: other, meters }
	}
	return best
}

/** Row id -> why it may be a duplicate: of an existing entry, or of an earlier row. */
export function findDuplicates(
	rows: readonly ImportRow[],
	existing: readonly Place[],
): Map<string, string> {
	const found = new Map<string, string>()
	const earlier: Place[] = []
	const generic = genericNames([...rows.filter((r) => r.entry), ...existing])
	const closest = (place: Place, others: readonly Place[]) => {
		const best = closestSame(place, others, generic)
		return best && { name: best.place.name, distance: distanceText(best.meters) }
	}
	for (const { id, entry } of rows) {
		if (!entry) continue
		const known = closest(entry, existing)
		const twin = known ? undefined : closest(entry, earlier)
		if (known) found.set(id, m.siteimport_duplicate_existing(known))
		else if (twin) found.set(id, m.siteimport_duplicate_row(twin))
		earlier.push(entry)
	}
	return found
}

/** The existing site a row stands for. */
export type SiteMatch = {
	id: string
	name: string
	/** It already has the row's page among its sources. Otherwise it is a guess. */
	linked: boolean
	/** Between the two positions, of a guess. */
	meters?: number
}

/** Row id -> the existing site that is probably the same place. Unlike a warning, a same name far away is none. */
export function findMatches(
	rows: readonly Pick<ImportRow, 'id' | 'name' | 'entry'>[],
	existing: readonly (Place & { id: string })[],
): Map<string, SiteMatch> {
	const found = new Map<string, SiteMatch>()
	const generic = genericNames([...rows, ...existing])
	for (const { id, entry } of rows) {
		const best = entry && closestSame(entry, existing, generic)
		if (!best || best.meters > SIMILAR_NAME_METERS) continue
		const { place, meters } = best
		found.set(id, { id: place.id, name: place.name, linked: false, meters })
	}
	return found
}
