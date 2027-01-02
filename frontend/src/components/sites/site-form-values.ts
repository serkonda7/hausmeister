// The fields of a site as the form holds them (text, and the building data as a
// list of rows), and the way to and from the procedures' inputs.
import { m } from 'shared/src/paraglide/messages'
import {
	SITE_ACCESS,
	SITE_CONDITIONS,
	SITE_HAZARDS,
	SITE_HERITAGE,
	SITE_SECURITY,
	SITE_USAGE,
	type SiteCategory,
	type SiteEvent,
	type SiteFact,
	type SiteHazard,
	type SiteSecurity,
} from 'shared/src/sites/constants'
import type { SiteDetail } from 'shared/src/sites/types'
import { formatCoordinates, parseCoordinates } from './position-parse'

export type SiteValues = {
	name: string
	aliases: string
	category: string
	position: string
	condition: string
	usage: string
	access: string
	accessNote: string
	hazards: SiteHazard[]
	hazardNote: string
	security: SiteSecurity[]
	/** 'YYYY-MM-DD' or empty. */
	checkedOn: string
	heritage: string
	built: string
	usedUntil: string
	facts: SiteFact[]
	timeline: SiteEvent[]
	summary: string
	article: string
	visibility: SiteDetail['visibility']
}

export type SiteErrors = Partial<Record<'name' | 'category' | 'position', string>> & {
	/** Half-filled rows of the building data: index -> the empty part. */
	facts?: ReadonlyMap<number, keyof SiteFact>
	/** The same for the usage history. */
	timeline?: ReadonlyMap<number, keyof SiteEvent>
}

export const emptySiteValues = (): SiteValues => ({
	name: '',
	aliases: '',
	category: '',
	position: '',
	condition: '',
	usage: '',
	access: '',
	accessNote: '',
	hazards: [],
	hazardNote: '',
	security: [],
	checkedOn: '',
	heritage: '',
	built: '',
	usedUntil: '',
	facts: [],
	timeline: [],
	summary: '',
	article: '',
	visibility: 'household',
})

export const siteValues = (s: SiteDetail): SiteValues => ({
	name: s.name,
	aliases: s.aliases ?? '',
	category: s.category,
	position: formatCoordinates(s),
	condition: s.condition ?? '',
	usage: s.usage ?? '',
	access: s.access ?? '',
	accessNote: s.accessNote ?? '',
	hazards: [...s.hazards],
	hazardNote: s.hazardNote ?? '',
	security: [...s.security],
	checkedOn: s.checkedOn ?? '',
	heritage: s.heritage ?? '',
	built: s.built ?? '',
	usedUntil: s.usedUntil ?? '',
	facts: s.facts.map(({ label, value }) => ({ label, value })),
	timeline: s.timeline.map(({ date, text }) => ({ date, text })),
	summary: s.summary ?? '',
	article: s.article,
	visibility: s.visibility,
})

/** The rows as they are saved: trimmed, without the fully empty ones. */
export const filledFacts = (rows: readonly SiteFact[]): SiteFact[] =>
	rows
		.map((r) => ({ label: r.label.trim(), value: r.value.trim() }))
		.filter((r) => r.label || r.value)

export const filledTimeline = (rows: readonly SiteEvent[]): SiteEvent[] =>
	rows.map((r) => ({ date: r.date.trim(), text: r.text.trim() })).filter((r) => r.date || r.text)

/** In the order of the constants, as the server stores them. */
const ordered = <T extends string>(values: readonly T[], picked: readonly T[]) =>
	values.filter((v) => picked.includes(v))

/** The new security choice: `none` and the others replace each other. */
export const pickSecurity = (
	before: readonly SiteSecurity[],
	after: readonly SiteSecurity[],
): SiteSecurity[] =>
	after.includes('none') && !before.includes('none')
		? ['none']
		: ordered(SITE_SECURITY, after).filter((s) => s !== 'none' || after.length === 1)

const comparable = (v: SiteValues, key: keyof SiteValues) => {
	if (key === 'facts') return JSON.stringify(filledFacts(v.facts))
	if (key === 'timeline') return JSON.stringify(filledTimeline(v.timeline))
	if (key === 'hazards') return ordered(SITE_HAZARDS, v.hazards).join()
	if (key === 'security') return ordered(SITE_SECURITY, v.security).join()
	return v[key]
}

/** The fields in which `to` differs from `from`. */
export const changedKeys = (from: SiteValues, to: SiteValues) =>
	(Object.keys(from) as (keyof SiteValues)[]).filter(
		(k) => comparable(from, k) !== comparable(to, k),
	)

/** Half-filled rows: index -> the empty part. */
function halfRows<K extends string>(rows: readonly Record<K, string>[], first: K, second: K) {
	const half = new Map<number, K>()
	rows.forEach((r, i) => {
		const start = r[first].trim()
		if (!start !== !r[second].trim()) half.set(i, start ? second : first)
	})
	return half.size ? half : undefined
}

export function siteErrors(v: SiteValues): SiteErrors {
	const errors: SiteErrors = {}
	if (!v.name.trim()) errors.name = m.siteform_name_required()
	if (!v.category) errors.category = m.siteform_category_required()
	if (!v.position.trim()) errors.position = m.siteform_position_required()
	else if (!parseCoordinates(v.position)) errors.position = m.siteform_position_invalid()
	const facts = halfRows(v.facts, 'label', 'value')
	if (facts) errors.facts = facts
	const timeline = halfRows(v.timeline, 'date', 'text')
	if (timeline) errors.timeline = timeline
	return errors
}

/** Focuses the first field with an error. */
export function focusSiteError(errors: SiteErrors) {
	const first = (['name', 'category', 'position'] as const).find((k) => errors[k])
	const fact = errors.facts?.entries().next().value
	const event = errors.timeline?.entries().next().value
	const id = first
		? `site-${first}`
		: fact
			? `site-data-${fact[0]}-${fact[1]}`
			: event && `site-timeline-${event[0]}-${event[1]}`
	if (!id) return
	queueMicrotask(() => {
		const el = document.getElementById(id)
		// "Mehr Angaben" may have been closed again.
		el?.closest('details')?.setAttribute('open', '')
		el?.focus()
	})
}

const oneOf = <T extends string>(values: readonly T[], v: string) => values.find((x) => x === v)

/** Procedure fields of the given form fields (only those are sent by an edit). */
export function siteInput(v: SiteValues, keys: readonly (keyof SiteValues)[]) {
	const at = parseCoordinates(v.position)
	const all = {
		name: { name: v.name.trim() },
		aliases: { aliases: v.aliases },
		category: { category: v.category as SiteCategory },
		position: { lat: at?.lat ?? 0, lng: at?.lng ?? 0 },
		condition: { condition: oneOf(SITE_CONDITIONS, v.condition) ?? null },
		usage: { usage: oneOf(SITE_USAGE, v.usage) ?? null },
		access: { access: oneOf(SITE_ACCESS, v.access) ?? null },
		accessNote: { accessNote: v.accessNote },
		hazards: { hazards: ordered(SITE_HAZARDS, v.hazards) },
		hazardNote: { hazardNote: v.hazardNote },
		security: { security: ordered(SITE_SECURITY, v.security) },
		checkedOn: { checkedOn: v.checkedOn || null },
		heritage: { heritage: oneOf(SITE_HERITAGE, v.heritage) ?? null },
		built: { built: v.built },
		usedUntil: { usedUntil: v.usedUntil },
		facts: { facts: filledFacts(v.facts) },
		timeline: { timeline: filledTimeline(v.timeline) },
		summary: { summary: v.summary },
		article: { article: v.article },
		visibility: { visibility: v.visibility },
	}
	return Object.assign({}, ...keys.map((k) => all[k])) as Partial<
		(typeof all)['name'] &
			(typeof all)['aliases'] &
			(typeof all)['category'] &
			(typeof all)['position'] &
			(typeof all)['condition'] &
			(typeof all)['usage'] &
			(typeof all)['access'] &
			(typeof all)['accessNote'] &
			(typeof all)['hazards'] &
			(typeof all)['hazardNote'] &
			(typeof all)['security'] &
			(typeof all)['checkedOn'] &
			(typeof all)['heritage'] &
			(typeof all)['built'] &
			(typeof all)['usedUntil'] &
			(typeof all)['facts'] &
			(typeof all)['timeline'] &
			(typeof all)['summary'] &
			(typeof all)['article'] &
			(typeof all)['visibility']
	>
}
