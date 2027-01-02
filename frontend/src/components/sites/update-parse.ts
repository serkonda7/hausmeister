// Reads an AI's answer about an existing site and compares it with the entry:
// one change per field, new source and new part, each to be taken or not.
import { type } from 'arktype'
import { normalizeSearchText } from 'shared/src/normalize'
import { m } from 'shared/src/paraglide/messages'
import { citedNumbers, renumberCitations } from 'shared/src/sites/citations'
import type { SiteEvent, SiteFact } from 'shared/src/sites/constants'
import { distanceMeters } from 'shared/src/sites/distance'
import { type SiteUpdate, siteUpdate } from 'shared/src/sites/inputs'
import type { SiteDetail } from 'shared/src/sites/types'
import { findJson, isObject, NOTHING } from '~/components/ai-import/find-json'
import {
	siteAccessLabel,
	siteCategoryLabel,
	siteConditionLabel,
	siteHazardLabel,
	siteHeritageLabel,
	siteUsageLabel,
} from '~/lib/sites/labels'
import { errorText, tidy } from './import-parse'
import { distanceText } from './map-text'
import { formatCoordinates } from './position-parse'

type Source = NonNullable<SiteUpdate['sources']>[number]
type Part = NonNullable<SiteUpdate['parts']>[number]
type Patch = Omit<SiteUpdate, 'sources' | 'parts'>

export type FieldChange = {
	id: string
	label: string
	/** As text, one line per row of a list. */
	before: string
	after: string
	note?: string
	/** Would replace something the AI was not shown: not ticked at first. */
	blind?: boolean
	set: Patch
}
export type SiteChanges = {
	fields: FieldChange[]
	sources: { id: string; source: Source }[]
	parts: { id: string; part: Part }[]
}

const factLines = (facts: readonly SiteFact[]) =>
	facts.map((f) => `${f.label}: ${f.value}`).join('\n')
const eventLines = (events: readonly SiteEvent[]) =>
	events.map((e) => `${e.date}: ${e.text}`).join('\n')

/** The fields the answer has, whether they differ or not. Surveillance is never asked for. */
function fieldChanges(site: SiteDetail, found: Patch): FieldChange[] {
	const out: FieldChange[] = []
	function add<K extends keyof Patch & keyof SiteDetail>(
		key: K,
		label: string,
		show: (value: NonNullable<SiteDetail[K]>) => string,
		unseen = false,
	) {
		const value = found[key]
		// An empty list means "nothing found", not "delete all".
		if (value === undefined || value === null || (Array.isArray(value) && !value.length)) return
		const old = site[key]
		out.push({
			id: key,
			label,
			before: old === null ? '' : show(old as NonNullable<SiteDetail[K]>),
			after: show(value as NonNullable<SiteDetail[K]>),
			blind: unseen && !!old,
			set: { [key]: value },
		})
	}
	const text = (v: string) => v

	add('name', m.siteform_name(), text)
	add('aliases', m.siteform_aliases(), text)
	add('category', m.siteform_category(), siteCategoryLabel)
	if (found.lat !== undefined || found.lng !== undefined) {
		const at = { lat: found.lat ?? site.lat, lng: found.lng ?? site.lng }
		out.push({
			id: 'position',
			label: m.siteupdate_position(),
			before: formatCoordinates(site),
			after: formatCoordinates(at),
			note: m.sitenearby_distance({ distance: distanceText(distanceMeters(site, at)) }),
			set: at,
		})
	}
	add('condition', m.siteform_condition(), siteConditionLabel)
	add('usage', m.siteform_usage(), siteUsageLabel)
	add('access', m.siteform_access(), siteAccessLabel, true)
	add('accessNote', m.siteform_access_note(), text, true)
	add('hazards', m.siteform_hazards(), (v) => v.map(siteHazardLabel).join('\n'))
	add('hazardNote', m.siteform_hazard_note(), text)
	add('heritage', m.siteform_heritage(), siteHeritageLabel)
	add('built', m.siteform_built(), text)
	add('usedUntil', m.siteform_used_until(), text)
	add('summary', m.siteform_summary(), text)
	add('facts', m.siteimport_data(), factLines)
	add('article', m.siteform_article(), text)
	add('timeline', m.site_timeline(), eventLines)
	return out
}

const tidyText = (s: string) => s.replace(/\r\n?/g, '\n').trim()
const sameText = (a: string, b: string) => normalizeSearchText(a) === normalizeSearchText(b)

/** The numbers the texts of `patch` cite. */
export const citedIn = (patch: Patch): number[] =>
	[patch.article ?? '', ...(patch.timeline ?? []).map((e) => e.text)].flatMap(citedNumbers)

/** New sources, and for those the site already has, the number they have there. */
function sortSources(site: SiteDetail, found: readonly Source[]) {
	const sources: Source[] = []
	const known = new Map<number, number>()
	const errors: string[] = []
	for (const source of found) {
		const { number, text, url } = source
		const same =
			(url && site.sources.find((s) => s.url === url)) ||
			site.sources.find((s) => s.number === number && sameText(s.text, text))
		const taken =
			known.has(number) ||
			sources.some((s) => s.number === number) ||
			(!same && site.sources.some((s) => s.number === number))
		if (taken) errors.push(m.siteupdate_source_number({ number }))
		else if (same) known.set(number, same.number)
		else sources.push(source)
	}
	return { sources, known, errors }
}

export function parseUpdate(text: string, site: SiteDetail): SiteChanges | { error: string } {
	const json = findJson(text, '{}')
	if (json === NOTHING) return { error: m.siteimport_error_json() }
	const raw = Array.isArray(json) && json.length === 1 ? json[0] : json
	if (!isObject(raw)) return { error: m.siteimport_not_object() }
	const entry = tidy(raw)
	const found = siteUpdate(entry)
	if (found instanceof type.errors) {
		const errors = found.issues.map((issue) => errorText(entry, issue.path))
		return { error: [...new Set(errors)].join(' ') }
	}

	const { sources: foundSources = [], parts = [], ...patch } = found
	const { sources, known, errors } = sortSources(site, foundSources)
	if (patch.article !== undefined) patch.article = renumberCitations(patch.article, known)
	if (patch.timeline)
		patch.timeline = patch.timeline.map((e) => ({
			...e,
			text: renumberCitations(e.text, known),
		}))

	// A citation that led nowhere before may stay, a new one needs its source.
	const citable = new Set([...site.sources, ...sources].map((s) => s.number))
	for (const number of citedIn(site)) citable.add(number)
	for (const number of new Set(citedIn(patch))) {
		if (!citable.has(number))
			errors.push(m.siteimport_field_missing({ field: m.siteimport_source({ number }) }))
	}
	if (errors.length) return { error: [...new Set(errors)].join(' ') }

	const changes: SiteChanges = {
		fields: fieldChanges(site, patch).filter((c) => tidyText(c.before) !== tidyText(c.after)),
		sources: sources.map((source) => ({ id: `source-${source.number}`, source })),
		parts: parts
			.map((part, i) => ({ id: `part-${i}`, part }))
			.filter(({ part }) => !site.parts.some((p) => sameText(p.name, part.name))),
	}
	if (!changes.fields.length && !changes.sources.length && !changes.parts.length)
		return { error: m.siteupdate_nothing() }
	return changes
}
