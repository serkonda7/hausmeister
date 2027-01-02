// The instructions for an AI researching one place, a new one or one already here. Allowed values come from the
// shared constants, so the prompt always matches what the import accepts.
import { m } from 'shared/src/paraglide/messages'
import { citedNumbers } from 'shared/src/sites/citations'
import {
	SITE_ACCESS,
	SITE_ALIASES_MAX,
	SITE_CATEGORIES,
	SITE_CONDITIONS,
	SITE_EVENT_DATE_MAX,
	SITE_EVENT_TEXT_MAX,
	SITE_FACT_LABEL_MAX,
	SITE_FACT_VALUE_MAX,
	SITE_FACTS_MAX,
	SITE_HAZARD_NOTE_MAX,
	SITE_HAZARDS,
	SITE_HERITAGE,
	SITE_NAME_MAX,
	SITE_PART_ACCESS,
	SITE_PART_NAME_MAX,
	SITE_PART_NOTE_MAX,
	SITE_PARTS_MAX,
	SITE_SUMMARY_MAX,
	SITE_TIMELINE_MAX,
	SITE_USAGE,
} from 'shared/src/sites/constants'
import type { SiteDetail } from 'shared/src/sites/types'
import {
	siteAccessLabel,
	siteCategoryLabel,
	siteConditionLabel,
	siteDataLabels,
	siteHazardLabel,
	siteHeritageLabel,
	siteUsageLabel,
} from '~/lib/sites/labels'

// The article starts like the editor's "insert outline" button.
const example = (building: string) => ({
	name: 'Zeche Beispiel',
	aliases: 'Schacht Anna, Werk Amsel',
	category: 'mining',
	lat: 51.48621,
	lng: 7.04213,
	condition: 'ruin',
	usage: 'vacant',
	access: 'free',
	hazards: ['fall'],
	hazardNote: 'Offener Schacht neben dem Förderturm.',
	heritage: 'building',
	built: 'um 1850',
	usedUntil: '1986',
	summary: 'Steinkohlenzeche mit erhaltenem Förderturm.',
	facts: [
		{ label: m.sitedata_dimensions(), value: 'Förderturm 42 m hoch' },
		{ label: m.sitedata_usable_area(), value: '750 m²' },
		{ label: m.sitedata_client(), value: 'Bergbau AG Beispiel' },
	],
	parts: [
		{ name: 'Schacht Anna', note: 'Förderturm', lat: 51.48634, lng: 7.04198 },
		{ name: 'Eingang Nord', lat: 51.48702, lng: 7.04231 },
	],
	article: `## ${building}\n\n- Förderturm als genietetes Stahlfachwerk[^1]`,
	timeline: [
		{ date: 'um 1850', text: 'Abteufen des ersten Schachts[^1]' },
		{ date: '1986', text: 'Ende der Kohleförderung[^1]' },
	],
	sources: [
		{ text: 'Name der Quelle', url: 'https://example.org/zeche' },
		{
			text: 'Bild: Förderturm um 1960, Stadtarchiv Beispielstadt, Foto 42',
			url: 'https://example.org/archiv/42',
		},
	],
})

/** What each field takes. `citing` says what [^n] in the article refers to. */
function fieldTexts(citing: string) {
	const oneOf = <T extends string>(values: readonly T[], label: (v: T) => string) =>
		m.siteimport_prompt_one_of({ values: values.map((v) => `${v} (${label(v)})`).join(', ') })
	const text = (max: number) => m.siteimport_prompt_text({ max })
	const listOf = <T extends string>(values: readonly T[], label: (v: T) => string) =>
		m.siteimport_prompt_list_of({
			values: values.map((v) => `${v} (${label(v)})`).join(', '),
		})
	const building = m.siteform_outline_building()
	return {
		name: text(SITE_NAME_MAX),
		aliases: m.siteimport_prompt_aliases({ max: SITE_ALIASES_MAX }),
		category: oneOf(SITE_CATEGORIES, siteCategoryLabel),
		lat: m.siteimport_prompt_lat(),
		lng: m.siteimport_prompt_lng(),
		condition: oneOf(SITE_CONDITIONS, siteConditionLabel),
		usage: oneOf(SITE_USAGE, siteUsageLabel),
		access: oneOf(SITE_ACCESS, siteAccessLabel),
		accessNote: text(300),
		hazards: `${listOf(SITE_HAZARDS, siteHazardLabel)}. ${m.siteimport_prompt_documented()}`,
		hazardNote: `${text(SITE_HAZARD_NOTE_MAX)}. ${m.siteimport_prompt_documented()}`,
		heritage: oneOf(SITE_HERITAGE, siteHeritageLabel),
		built: m.siteimport_prompt_dating(),
		usedUntil: m.siteimport_prompt_dating(),
		summary: text(SITE_SUMMARY_MAX),
		facts: m.siteimport_prompt_data({
			max: SITE_FACTS_MAX,
			labelMax: SITE_FACT_LABEL_MAX,
			valueMax: SITE_FACT_VALUE_MAX,
			labels: siteDataLabels().join(', '),
			building,
		}),
		article: m.siteimport_prompt_article({ building, citing }),
		timeline: m.siteimport_prompt_timeline({
			max: SITE_TIMELINE_MAX,
			dateMax: SITE_EVENT_DATE_MAX,
			textMax: SITE_EVENT_TEXT_MAX,
		}),
		sources: m.siteimport_prompt_sources(),
		parts: m.siteimport_prompt_parts({
			max: SITE_PARTS_MAX,
			nameMax: SITE_PART_NAME_MAX,
			noteMax: SITE_PART_NOTE_MAX,
			access: SITE_PART_ACCESS.join(', '),
		}),
	}
}

const fieldList = (fields: Record<string, string>) =>
	Object.entries(fields)
		.map(([key, description]) => `- ${key}: ${description}`)
		.join('\n')

export function importPrompt(): string {
	const fields: Record<string, string> = fieldTexts(m.siteimport_prompt_citing())
	for (const key of ['name', 'category', 'lat', 'lng'])
		fields[key] = `${m.siteimport_prompt_required()}, ${fields[key]}`
	return m.siteimport_prompt({
		fields: fieldList(fields),
		example: JSON.stringify(example(m.siteform_outline_building()), null, 2),
	})
}

/** What the AI gets to know of a site: what it may change, and the sources.
 * Never how to get in or the surveillance: the prompt goes to an outside service. */
const entryOf = (site: SiteDetail) => ({
	name: site.name,
	aliases: site.aliases,
	category: site.category,
	lat: site.lat,
	lng: site.lng,
	condition: site.condition,
	usage: site.usage,
	hazards: site.hazards,
	hazardNote: site.hazardNote,
	heritage: site.heritage,
	built: site.built,
	usedUntil: site.usedUntil,
	summary: site.summary,
	facts: site.facts,
	article: site.article,
	timeline: site.timeline,
	sources: site.sources.map(({ number, text, url }) => ({ number, text, url })),
	parts: site.parts.map(({ name, note, lat, lng, hazards }) => ({
		name,
		note,
		lat,
		lng,
		hazards,
	})),
})

const isEmpty = (v: unknown) => v === null || v === '' || (Array.isArray(v) && !v.length)

/** Asks for what is new about a site, as `parseUpdate` reads it. */
export function updatePrompt(site: SiteDetail): string {
	const cited = [site.article, ...site.timeline.map((e) => e.text)].flatMap(citedNumbers)
	const next = Math.max(0, ...site.sources.map((s) => s.number), ...cited) + 1
	const fields = fieldTexts(m.siteupdate_prompt_citing())
	return m.siteupdate_prompt({
		entry: JSON.stringify(entryOf(site), (_, v) => (isEmpty(v) ? undefined : v), 2),
		fields: fieldList({
			...fields,
			accessNote: m.siteupdate_prompt_access_note({ rest: fields.accessNote }),
			sources: m.siteupdate_prompt_sources({ next, rest: fields.sources }),
			parts: m.siteupdate_prompt_parts({ rest: fields.parts }),
		}),
		example: JSON.stringify(
			{
				usedUntil: '1986',
				article: `## ${m.siteform_outline_building()}\n\n- Förderturm als genietetes Stahlfachwerk[^${next}]`,
				sources: [
					{ number: next, text: 'Name der Quelle', url: 'https://example.org/zeche' },
				],
			},
			null,
			2,
		),
	})
}
