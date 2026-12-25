// The fields of a site as the form holds them (all text), and the way to and
// from the procedures' inputs.
import { m } from 'shared/src/paraglide/messages'
import {
	SITE_ACCESS,
	SITE_CONDITIONS,
	SITE_HERITAGE,
	type SiteCategory,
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
	summary: string
	article: string
}

export type SiteErrors = Partial<Record<'name' | 'category' | 'position', string>>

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
	summary: s.summary ?? '',
	article: s.article,
})

export function siteErrors(v: SiteValues): SiteErrors {
	const errors: SiteErrors = {}
	if (!v.name.trim()) errors.name = m.siteform_name_required()
	if (!v.category) errors.category = m.siteform_category_required()
	if (!v.position.trim()) errors.position = m.siteform_position_required()
	else if (!parseCoordinates(v.position)) errors.position = m.siteform_position_invalid()
	return errors
}

/** Focuses the first field with an error. */
export function focusSiteError(errors: SiteErrors) {
	const first = (['name', 'category', 'position'] as const).find((k) => errors[k])
	if (first) queueMicrotask(() => document.getElementById(`site-${first}`)?.focus())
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
			(typeof all)['summary'] &
			(typeof all)['article']
	>
}
