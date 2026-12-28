// The filters of the map page and the list of sites.
import { m } from 'shared/src/paraglide/messages'
import {
	SITE_ACCESS,
	SITE_CATEGORIES,
	SITE_CHECKS,
	SITE_CONDITIONS,
	type SiteAccess,
	type SiteCategory,
	type SiteCheck,
	type SiteCondition,
} from 'shared/src/sites/constants'
import { MultiCombobox } from '~/components/ui/combobox'
import { iconOf } from '~/components/ui/icons'
import {
	SITE_CATEGORY_ICONS,
	siteAccessLabel,
	siteCategoryLabel,
	siteCheckLabel,
	siteConditionLabel,
} from '~/lib/sites/labels'
import type { SiteFilterSearch } from '~/lib/sites/list-search'

/** Without a wrapper: the page lays the four controls out. */
export function SiteFilters(props: {
	search: SiteFilterSearch
	onChange: (patch: SiteFilterSearch) => void
}) {
	return (
		<>
			<MultiCombobox
				ariaLabel={m.mappage_categories()}
				placeholder={m.mappage_categories()}
				options={SITE_CATEGORIES.map((c) => ({
					value: c,
					label: siteCategoryLabel(c),
					icon: iconOf(SITE_CATEGORY_ICONS[c]),
				}))}
				values={[...(props.search.cat ?? [])]}
				onChange={(v) =>
					props.onChange({ cat: v.length ? (v as SiteCategory[]) : undefined })
				}
			/>
			<MultiCombobox
				ariaLabel={m.site_access()}
				placeholder={m.site_access()}
				options={SITE_ACCESS.map((a) => ({ value: a, label: siteAccessLabel(a) }))}
				values={[...(props.search.access ?? [])]}
				onChange={(v) =>
					props.onChange({ access: v.length ? (v as SiteAccess[]) : undefined })
				}
			/>
			<MultiCombobox
				ariaLabel={m.site_condition()}
				placeholder={m.site_condition()}
				options={SITE_CONDITIONS.map((c) => ({
					value: c,
					label: siteConditionLabel(c),
				}))}
				values={[...(props.search.cond ?? [])]}
				onChange={(v) =>
					props.onChange({ cond: v.length ? (v as SiteCondition[]) : undefined })
				}
			/>
			<MultiCombobox
				ariaLabel={m.site_check()}
				placeholder={m.site_check()}
				options={SITE_CHECKS.map((c) => ({ value: c, label: siteCheckLabel(c) }))}
				values={[...(props.search.check ?? [])]}
				onChange={(v) =>
					props.onChange({ check: v.length ? (v as SiteCheck[]) : undefined })
				}
			/>
		</>
	)
}
