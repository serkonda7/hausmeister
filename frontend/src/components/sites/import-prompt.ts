// The instructions for an AI that collects entries. Allowed values come from the
// shared constants, so the prompt always matches what the import accepts.
import { m } from 'shared/src/paraglide/messages'
import {
	SITE_ACCESS,
	SITE_CATEGORIES,
	SITE_CONDITIONS,
	SITE_HERITAGE,
	SITE_IMPORT_MAX,
	SITE_NAME_MAX,
	SITE_SUMMARY_MAX,
} from 'shared/src/sites/constants'
import {
	siteAccessLabel,
	siteCategoryLabel,
	siteConditionLabel,
	siteHeritageLabel,
} from '~/lib/sites/labels'

const EXAMPLE = [
	{
		name: 'Zeche Beispiel',
		category: 'mining',
		lat: 51.48621,
		lng: 7.04213,
		condition: 'ruin',
		access: 'free',
		heritage: 'building',
		built: 'um 1850',
		usedUntil: '1986',
		summary: 'Steinkohlenzeche mit erhaltenem Förderturm.',
		article: '## Geschichte\n\nDie Zeche förderte bis 1986 Kohle.[^1]',
		sources: [{ text: 'Name der Quelle', url: 'https://example.org/zeche' }],
	},
]

export function importPrompt(): string {
	const oneOf = <T extends string>(values: readonly T[], label: (v: T) => string) =>
		m.siteimport_prompt_one_of({ values: values.map((v) => `${v} (${label(v)})`).join(', ') })
	const text = (max: number) => m.siteimport_prompt_text({ max })
	const required = (s: string) => `${m.siteimport_prompt_required()}, ${s}`
	const fields = {
		name: required(text(SITE_NAME_MAX)),
		category: required(oneOf(SITE_CATEGORIES, siteCategoryLabel)),
		lat: required(m.siteimport_prompt_lat()),
		lng: required(m.siteimport_prompt_lng()),
		condition: oneOf(SITE_CONDITIONS, siteConditionLabel),
		access: oneOf(SITE_ACCESS, siteAccessLabel),
		accessNote: text(300),
		heritage: oneOf(SITE_HERITAGE, siteHeritageLabel),
		built: m.siteimport_prompt_dating(),
		usedUntil: m.siteimport_prompt_dating(),
		summary: text(SITE_SUMMARY_MAX),
		article: m.siteimport_prompt_article(),
		sources: m.siteimport_prompt_sources(),
	}
	return m.siteimport_prompt({
		max: SITE_IMPORT_MAX,
		fields: Object.entries(fields)
			.map(([key, description]) => `- ${key}: ${description}`)
			.join('\n'),
		example: JSON.stringify(EXAMPLE, null, 2),
	})
}
