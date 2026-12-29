// The inputs of a site, shared by /map/new and /sites/$siteId/edit: the three
// required ones first, everything else under "Mehr Angaben".
import { SegmentedControl } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import {
	SITE_ACCESS,
	SITE_ALIASES_MAX,
	SITE_CATEGORIES,
	SITE_CONDITIONS,
	SITE_HERITAGE,
	SITE_NAME_MAX,
	SITE_SUMMARY_MAX,
} from 'shared/src/sites/constants'
import type { JSX } from 'solid-js'
import { Combobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Textarea } from '~/components/ui/textarea'
import {
	SITE_CATEGORY_ICONS,
	siteAccessLabel,
	siteCategoryLabel,
	siteConditionLabel,
	siteHeritageLabel,
	siteVisibilityLabel,
} from '~/lib/sites/labels'
import { SiteArticleField } from './site-form-article'
import { SiteDataField, SiteTimelineField } from './site-form-data'
import type { SiteErrors, SiteValues } from './site-form-values'

type Props = {
	values: SiteValues
	set: <K extends keyof SiteValues>(key: K, value: SiteValues[K]) => void
	errors: SiteErrors
	disabled?: boolean
}

export function SiteNameAndCategory(props: Props) {
	return (
		<>
			<FormRow id="site-name" label={m.siteform_name()} error={props.errors.name} required>
				{(a) => (
					<Input
						{...a}
						maxLength={SITE_NAME_MAX}
						autocomplete="off"
						enterkeyhint="done"
						disabled={props.disabled}
						value={props.values.name}
						onInput={(e) => props.set('name', e.currentTarget.value)}
					/>
				)}
			</FormRow>
			<FormRow
				id="site-category"
				label={m.siteform_category()}
				error={props.errors.category}
				required
			>
				{(a) => (
					<Combobox
						id="site-category"
						required
						placeholder={m.siteform_category_pick()}
						describedBy={a['aria-describedby']}
						invalid={a['aria-invalid']}
						disabled={props.disabled}
						value={props.values.category}
						options={SITE_CATEGORIES.map((c) => ({
							value: c,
							label: siteCategoryLabel(c),
							icon: iconOf(SITE_CATEGORY_ICONS[c]),
						}))}
						onChange={(v) => props.set('category', v)}
					/>
				)}
			</FormRow>
		</>
	)
}

/** Changing it needs `manage`. */
export function SiteVisibilityField(props: Omit<Props, 'errors'>) {
	return (
		<div class="stack">
			<span id="site-visibility" class="label-text label">
				{m.site_visibility()}
			</span>
			<SegmentedControl
				labelledBy="site-visibility"
				class="self-start"
				disabled={props.disabled}
				options={(['household', 'private'] as const).map((v) => ({
					value: v,
					label: siteVisibilityLabel(v),
				}))}
				value={props.values.visibility}
				onChange={(v) => props.set('visibility', v)}
			/>
			<p class="hint">
				{props.values.visibility === 'private'
					? m.site_visibility_private_hint()
					: m.site_visibility_household_hint()}
			</p>
		</div>
	)
}

export function SiteDetails(
	props: Props & {
		/** Sources of the entry, for the citations in the preview. */
		sources?: readonly { number: number }[]
		open?: boolean
		children?: JSX.Element
	},
) {
	const choice = <T extends string>(
		key: 'condition' | 'access' | 'heritage',
		label: string,
		values: readonly T[],
		name: (v: T) => string,
	) => (
		<FormRow id={`site-${key}`} label={label}>
			{(a) => (
				<Combobox
					id={a.id}
					emptyLabel={m.siteform_unknown()}
					disabled={props.disabled}
					value={props.values[key]}
					options={values.map((v) => ({ value: v, label: name(v) }))}
					onChange={(v) => props.set(key, v)}
				/>
			)}
		</FormRow>
	)
	const text = (
		key: 'aliases' | 'accessNote' | 'built' | 'usedUntil',
		label: string,
		maxLength: number,
		hint?: string,
	) => (
		<FormRow id={`site-${key}`} label={label} hint={hint}>
			{(a) => (
				<Input
					{...a}
					maxLength={maxLength}
					autocomplete="off"
					disabled={props.disabled}
					value={props.values[key]}
					onInput={(e) => props.set(key, e.currentTarget.value)}
				/>
			)}
		</FormRow>
	)

	return (
		<details class="siteform-more" open={props.open}>
			<summary class="focus-ring">{m.siteform_more()}</summary>
			<div class="stack gap-3">
				{text('aliases', m.siteform_aliases(), SITE_ALIASES_MAX, m.siteform_aliases_hint())}
				<FormRow
					id="site-summary"
					label={m.siteform_summary()}
					hint={m.siteform_summary_hint()}
				>
					{(a) => (
						<Textarea
							{...a}
							rows={2}
							maxLength={SITE_SUMMARY_MAX}
							disabled={props.disabled}
							value={props.values.summary}
							onInput={(e) => props.set('summary', e.currentTarget.value)}
						/>
					)}
				</FormRow>
				{choice('condition', m.siteform_condition(), SITE_CONDITIONS, siteConditionLabel)}
				{choice('access', m.siteform_access(), SITE_ACCESS, siteAccessLabel)}
				{text('accessNote', m.siteform_access_note(), 300, m.siteform_access_note_hint())}
				{choice('heritage', m.siteform_heritage(), SITE_HERITAGE, siteHeritageLabel)}
				{text('built', m.siteform_built(), 60, m.siteform_built_hint())}
				{text('usedUntil', m.siteform_used_until(), 60)}
				<SiteDataField
					rows={props.values.facts}
					onChange={(rows) => props.set('facts', rows)}
					errors={props.errors.facts}
					disabled={props.disabled}
				/>
				<SiteTimelineField
					rows={props.values.timeline}
					onChange={(rows) => props.set('timeline', rows)}
					errors={props.errors.timeline}
					disabled={props.disabled}
				/>
				<SiteArticleField
					value={props.values.article}
					onInput={(v) => props.set('article', v)}
					sources={props.sources}
					disabled={props.disabled}
				/>
				{props.children}
			</div>
		</details>
	)
}
