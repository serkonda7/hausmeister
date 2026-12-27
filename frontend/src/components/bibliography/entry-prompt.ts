// Lets an AI read the details of a work from its PDF: the instructions for it,
// and reading its answer. The link is not asked for: AIs invent addresses.
import {
	ENTRY_AUTHOR_MAX,
	ENTRY_PUBLISHER_MAX,
	ENTRY_SUBTITLE_MAX,
	ENTRY_TITLE_MAX,
	ENTRY_YEAR_MAX,
} from 'shared/src/bibliography/citation'
import { m } from 'shared/src/paraglide/messages'
import { findJson, isObject, NOTHING } from '~/components/ai-import/find-json'

const FIELDS = {
	title: { label: m.bib_field_title, max: ENTRY_TITLE_MAX, prompt: m.bib_ai_prompt_title },
	subtitle: {
		label: m.bib_field_subtitle,
		max: ENTRY_SUBTITLE_MAX,
		prompt: m.bib_ai_prompt_subtitle,
	},
	author: { label: m.bib_field_author, max: ENTRY_AUTHOR_MAX, prompt: m.bib_ai_prompt_author },
	publisher: {
		label: m.bib_field_publisher,
		max: ENTRY_PUBLISHER_MAX,
		prompt: m.bib_ai_prompt_publisher,
	},
	year: { label: m.bib_field_year, max: ENTRY_YEAR_MAX, prompt: m.bib_ai_prompt_year },
}
type Key = keyof typeof FIELDS
const KEYS = Object.keys(FIELDS) as Key[]

export type EntryDetails = Partial<Record<Key, string>>

const EXAMPLE: Record<Key, string | null> = {
	title: 'Ortschronik Beispielstadt',
	subtitle: 'Von den Anfängen bis 1945',
	author: 'Roth, Karl; Weber, Anna',
	publisher: 'Selbstverlag',
	year: '1987, 2. Aufl.',
}

export const entryPrompt = (): string =>
	m.bib_ai_prompt({
		fields: KEYS.map((key) => {
			const { max, prompt } = FIELDS[key]
			return `- ${key}: ${prompt()}, ${m.siteimport_prompt_text({ max })}`
		}).join('\n'),
		example: JSON.stringify(EXAMPLE, null, 2),
	})

/** Several values, like authors, become one text. */
export const asText = (v: unknown): string =>
	Array.isArray(v)
		? v.map(asText).filter(Boolean).join('; ')
		: typeof v === 'string' || typeof v === 'number'
			? String(v)
			: ''

/** What the answer says about the work; what it leaves open is missing. */
export function parseEntryDetails(text: string): { details: EntryDetails } | { error: string } {
	const json = findJson(text, '{}')
	if (json === NOTHING) return { error: m.siteimport_error_json() }
	const raw: unknown = Array.isArray(json) && json.length === 1 ? json[0] : json
	const details: EntryDetails = {}
	if (isObject(raw)) {
		for (const key of KEYS) {
			const value = asText(raw[key]).replace(/\s+/g, ' ').trim()
			if (value.length > FIELDS[key].max)
				return { error: m.siteimport_field_invalid({ field: FIELDS[key].label() }) }
			if (value) details[key] = value
		}
	}
	return Object.keys(details).length ? { details } : { error: m.bib_ai_error_empty() }
}
