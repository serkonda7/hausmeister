// The choices of the filters on the map and in the table of entries.
import type { FilterTableFilter } from '@serkonda7/solid-components'
import { formatNumber } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import {
	SITE_ACCESS,
	SITE_CHECKS,
	SITE_CONDITIONS,
	SITE_HAZARDS,
	SITE_USAGE,
} from 'shared/src/sites/constants'
import { createMemo } from 'solid-js'
import { type IconName, iconOf } from '~/components/ui/icons'
import {
	SITE_CATEGORY_ICONS,
	siteAccessLabel,
	siteCategoryLabel,
	siteCheckLabel,
	siteConditionLabel,
	siteHazardLabel,
	siteUsageLabel,
} from '~/lib/sites/labels'
import {
	DEFAULT_RADIUS_KM,
	SITE_KINDS,
	type SiteFilterSearch,
	type SiteKind,
} from '~/lib/sites/list-search'
import { isInvalidRadius } from '~/lib/sites/table-filters'
import type { createEntryList } from './entry-list'
import { isPin, type MapEntry } from './map-text'

type FilterKey = Exclude<keyof SiteFilterSearch, 'q' | 'near' | 'radius'>
type Filter = {
	key: FilterKey
	label: () => string
	options: () => { value: string; label: string; icon?: ReturnType<typeof iconOf> }[]
}

const kindLabel = (kind: SiteKind) => (kind === 'pin' ? m.mappin_kind() : siteCategoryLabel(kind))
const kindIcon = (kind: SiteKind): IconName =>
	kind === 'pin' ? 'map-pin' : SITE_CATEGORY_ICONS[kind]

const FILTERS: Filter[] = [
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
		key: 'usage',
		label: m.site_usage,
		options: () => SITE_USAGE.map((u) => ({ value: u, label: siteUsageLabel(u) })),
	},
	{
		key: 'hazard',
		label: m.site_hazards,
		options: () => SITE_HAZARDS.map((h) => ({ value: h, label: siteHazardLabel(h) })),
	},
	{
		key: 'check',
		label: m.site_check,
		options: () => SITE_CHECKS.map((c) => ({ value: c, label: siteCheckLabel(c) })),
	},
]

/** All entries by name, to pick the reference of the radius from. */
const entryOptions = (entries: readonly MapEntry[]) =>
	[...entries]
		.sort((a, b) => a.name.localeCompare(b.name, 'de'))
		.map((e) => ({
			value: e.id,
			label: e.name,
			icon: iconOf(isPin(e) ? e.icon : SITE_CATEGORY_ICONS[e.category]),
		}))

/** The filters themselves; their values are those of `toTableValues`. */
export function createSiteFilters(
	list: ReturnType<typeof createEntryList>,
	search: () => SiteFilterSearch,
): FilterTableFilter<MapEntry>[] {
	const references = createMemo(() => {
		const options = entryOptions(list.all())
		const { near } = search()
		return near && list.referenceMissing()
			? [{ value: near, label: m.sites_near_missing() }, ...options]
			: options
	})
	return [
		...FILTERS.map(({ key, label, options }) => ({
			key,
			label: label(),
			type: 'select' as const,
			exclude: false,
			options: options(),
		})),
		{
			key: 'near',
			label: m.sites_near(),
			type: 'select',
			multiple: false,
			get options() {
				return references()
			},
			clearKeys: ['radius'],
			// One pill for both; none while the entries are still loading.
			formatPill: (_near, { radius }) => {
				if (list.referenceMissing()) return m.sites_near_chip_missing()
				const name = list.reference()?.name
				return name && radius ? m.sites_near_chip({ radius: String(radius), name }) : null
			},
		},
		{
			key: 'radius',
			label: m.sites_near_radius(),
			type: 'text',
			inputMode: 'decimal',
			placeholder: formatNumber(DEFAULT_RADIUS_KM),
			disabled: ({ near }) => !near,
			validate: (radius) =>
				isInvalidRadius(radius) ? m.sites_near_radius_invalid() : undefined,
			formatPill: () => null,
		},
	]
}
