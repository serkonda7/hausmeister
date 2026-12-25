// The fields of a site as the form holds them (text, and the building data as a
// list of rows), and the way to and from the procedures' inputs.
import { m } from 'shared/src/paraglide/messages'
import {
	SITE_ACCESS,
	SITE_CONDITIONS,
	SITE_HERITAGE,
	type SiteCategory,
	type SiteFact,
} from 'shared/src/sites/constants'
import type { SiteDetail } from 'shared/src/sites/types'
import { formatCoordinates, parseCoordinates } from './position-parse'

export type SiteValues = {
	name: string
	aliases: string
	category: string
	position: string
	condition: string
	access: string
	accessNote: string
	heritage: string
	built: string
	usedUntil: string
	facts: SiteFact[]
	summary: string
	article: string
}

export type SiteErrors = Partial<Record<'name' | 'category' | 'position', string>> & {
	/** Half-filled rows of the building data: index -> the empty part. */
	facts?: ReadonlyMap<number, keyof SiteFact>
}

export const emptySiteValues = (): SiteValues => ({
	name: '',
	aliases: '',
	category: '',
	position: '',
	condition: '',
	access: '',
	accessNote: '',
	heritage: '',
	built: '',
	usedUntil: '',
	facts: [],
	summary: '',
	article: '',
})

export const siteValues = (s: SiteDetail): SiteValues => ({
	name: s.name,
	aliases: s.aliases ?? '',
	category: s.category,
	position: formatCoordinates(s),
	condition: s.condition ?? '',
	access: s.access ?? '',
	accessNote: s.accessNote ?? '',
	heritage: s.heritage ?? '',
	built: s.built ?? '',
	usedUntil: s.usedUntil ?? '',
	facts: s.facts.map(({ label, value }) => ({ label, value })),
	summary: s.summary ?? '',
	article: s.article,
})

/** The rows as they are saved: trimmed, without the fully empty ones. */
export const filledFacts = (rows: readonly SiteFact[]): SiteFact[] =>
	rows
		.map((r) => ({ label: r.label.trim(), value: r.value.trim() }))
		.filter((r) => r.label || r.value)

const comparable = (v: SiteValues[keyof SiteValues]) =>
	typeof v === 'string' ? v : JSON.stringify(filledFacts(v))

/** The fields in which `to` differs from `from`. */
export const changedKeys = (from: SiteValues, to: SiteValues) =>
	(Object.keys(from) as (keyof SiteValues)[]).filter(
		(k) => comparable(from[k]) !== comparable(to[k]),
	)

export function siteErrors(v: SiteValues): SiteErrors {
	const errors: SiteErrors = {}
	if (!v.name.trim()) errors.name = m.siteform_name_required()
	if (!v.category) errors.category = m.siteform_category_required()
	if (!v.position.trim()) errors.position = m.siteform_position_required()
	else if (!parseCoordinates(v.position)) errors.position = m.siteform_position_invalid()
	const half = new Map<number, keyof SiteFact>()
	v.facts.forEach((r, i) => {
		const label = r.label.trim()
		if (!label !== !r.value.trim()) half.set(i, label ? 'value' : 'label')
	})
	if (half.size) errors.facts = half
	return errors
}

/** Focuses the first field with an error. */
export function focusSiteError(errors: SiteErrors) {
	const first = (['name', 'category', 'position'] as const).find((k) => errors[k])
	const row = errors.facts?.entries().next().value
	const id = first ? `site-${first}` : row && `site-data-${row[0]}-${row[1]}`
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
		access: { access: oneOf(SITE_ACCESS, v.access) ?? null },
		accessNote: { accessNote: v.accessNote },
		heritage: { heritage: oneOf(SITE_HERITAGE, v.heritage) ?? null },
		built: { built: v.built },
		usedUntil: { usedUntil: v.usedUntil },
		facts: { facts: filledFacts(v.facts) },
		summary: { summary: v.summary },
		article: { article: v.article },
	}
	return Object.assign({}, ...keys.map((k) => all[k])) as Partial<
		(typeof all)['name'] &
			(typeof all)['aliases'] &
			(typeof all)['category'] &
			(typeof all)['position'] &
			(typeof all)['condition'] &
			(typeof all)['access'] &
			(typeof all)['accessNote'] &
			(typeof all)['heritage'] &
			(typeof all)['built'] &
			(typeof all)['usedUntil'] &
			(typeof all)['facts'] &
			(typeof all)['summary'] &
			(typeof all)['article']
	>
}
