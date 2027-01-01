// The choices of the filters on the map and in the table of entries.
import { m } from 'shared/src/paraglide/messages'
import { SITE_ACCESS, SITE_CHECKS, SITE_CONDITIONS } from 'shared/src/sites/constants'
import { type IconName, iconOf } from '~/components/ui/icons'
import {
	SITE_CATEGORY_ICONS,
	siteAccessLabel,
	siteCategoryLabel,
	siteCheckLabel,
	siteConditionLabel,
} from '~/lib/sites/labels'
import { SITE_KINDS, type SiteFilterSearch, type SiteKind } from '~/lib/sites/list-search'
import { isPin, type MapEntry } from './map-text'

export type FilterKey = Exclude<keyof SiteFilterSearch, 'q' | 'near' | 'radius'>
type Filter = {
	key: FilterKey
	label: () => string
	options: () => { value: string; label: string; icon?: ReturnType<typeof iconOf> }[]
}

const kindLabel = (kind: SiteKind) => (kind === 'pin' ? m.mappin_kind() : siteCategoryLabel(kind))
const kindIcon = (kind: SiteKind): IconName =>
	kind === 'pin' ? 'map-pin' : SITE_CATEGORY_ICONS[kind]

export const FILTERS: Filter[] = [
	{
		key: 'cat',
		label: m.siteform_category,
		options: () =>
			SITE_KINDS.map((k) => ({ value: k, label: kindLabel(k), icon: iconOf(kindIcon(k)) })),
	},
	{
		key: 'access',
		label: m.site_access,
		options: () => SITE_ACCESS.map((a) => ({ value: a, label: siteAccessLabel(a) })),
	},
	{
		key: 'cond',
		label: m.site_condition,
		options: () => SITE_CONDITIONS.map((c) => ({ value: c, label: siteConditionLabel(c) })),
	},
	{
		key: 'check',
		label: m.site_check,
		options: () => SITE_CHECKS.map((c) => ({ value: c, label: siteCheckLabel(c) })),
	},
]

/** All entries by name, to pick the reference of the radius from. */
export const entryOptions = (entries: readonly MapEntry[]) =>
	[...entries]
		.sort((a, b) => a.name.localeCompare(b.name, 'de'))
		.map((e) => ({
			value: e.id,
			label: e.name,
			icon: iconOf(isPin(e) ? e.icon : SITE_CATEGORY_ICONS[e.category]),
		}))
