// Field definitions for item types and the checks of an item's `attributes`
// object against them. Shared by the dynamic form (client) and the
// server-side check, so both accept and reject exactly the same values.
//
// Stored value shape per kind (what lands in items.attributes[key]):
//   text        string (trimmed)                   multiple: string[]
//   longtext    string
//   integer     number (safe integer)
//   decimal     number (finite); `unit` lives on the definition, not the value
//   measure     { value: number, unit: string }    unit ∈ definition.units
//   rating      Rating[] (legacy: integer from 0 to 5)
//   boolean     boolean
//   date        "YYYY-MM-DD" (valid calendar date)
//   select      string ∈ options
//   multiselect string[] (unique, each ∈ options)
//   url         string (absolute http/https URL)   multiple: string[]
//   isbn        string, normalized: digits only (ISBN-10 may end in "X"), checksum valid
//   user        users.id                           multiple: string[]
//   item        items.id                           multiple: string[]
// An empty value is stored as an absent key: "", null, [] and {value: ""} all
// normalize to "not set".
import '../arktype.config'
import { type } from 'arktype'
import { formatIsoDay, formatNumber } from '../format'
import { isValidIsoDate } from '../iso-date'
import { m } from '../paraglide/messages'

export const FIELD_KINDS = [
	'text',
	'longtext',
	'integer',
	'decimal',
	'measure',
	'rating',
	'boolean',
	'date',
	'select',
	'multiselect',
	'url',
	'isbn',
	'user',
	'item',
] as const
export type FieldKind = (typeof FIELD_KINDS)[number]

/** Kinds that support `multiple: true` (a list of values). */
export const MULTIPLE_KINDS: readonly FieldKind[] = ['text', 'url', 'user', 'item']

export const ISBN_LOOKUPS = ['dnb', 'openlibrary', 'google'] as const
export type IsbnLookup = (typeof ISBN_LOOKUPS)[number]

const FIELD_KEY_PATTERN = /^[a-z][a-z0-9_]{0,47}$/
const MAX_FIELDS = 100
const TEXT_MAX = 500
const LONGTEXT_MAX = 20_000
const MULTIPLE_MAX = 50

// --- Definition schema --------------------------------------------------------

const fieldKeySchema = type.string.matching(FIELD_KEY_PATTERN, () => m.field_def_error_key())

const labelError = () => m.field_def_error_label()
const labelSchema = type('string.trim').to(
	type.string.atLeastLength(1, labelError).atMostLength(80, labelError),
)

const shortText = (max: number) => type('string.trim').to(`1 <= string <= ${max}`)
const optionsError = () => m.field_def_error_options()
const optionList = shortText(80)
	.array()
	.atLeastLength(1, optionsError)
	.atMostLength(200)
	.narrow(
		(o, ctx) =>
			new Set(o).size === o.length ||
			ctx.reject({ message: m.field_def_error_options_dup() }),
	)
const isoDate = type('string').narrow(
	(s, ctx) => isValidIsoDate(s) || ctx.reject({ message: m.field_error_date() }),
)

const base = type({
	key: fieldKeySchema,
	label: labelSchema,
	'required?': 'boolean',
	/** Removed fields are hidden, never deleted. */
	'hidden?': 'boolean',
	'help?': type('string.trim').to('string <= 200'),
})

const minLeMax = (d: { min?: number | string; max?: number | string }) =>
	d.min === undefined || d.max === undefined || d.min <= d.max
const rangeError = () => ({ message: m.field_def_error_range(), relativePath: ['max'] })

export const fieldDefinitionSchema = type.or(
	base.merge({
		kind: "'text'",
		'multiple?': 'boolean',
		'suggestValues?': 'boolean',
		'maxLength?': `1 <= number.integer <= ${TEXT_MAX}`,
	}),
	base.merge({
		kind: "'longtext'",
		'maxLength?': `1 <= number.integer <= ${LONGTEXT_MAX}`,
	}),
	base
		.merge({
			kind: "'integer'",
			'min?': 'number.safe & number.integer',
			'max?': 'number.safe & number.integer',
			'unit?': shortText(20),
		})
		.narrow((d, ctx) => minLeMax(d) || ctx.reject(rangeError())),
	base
		.merge({ kind: "'decimal'", 'min?': 'number', 'max?': 'number', 'unit?': shortText(20) })
		.narrow((d, ctx) => minLeMax(d) || ctx.reject(rangeError())),
	base
		.merge({
			kind: "'measure'",
			units: shortText(20)
				.array()
				.atLeastLength(1, () => m.field_def_error_units())
				.atMostLength(20)
				.narrow(
					(u, ctx) =>
						new Set(u).size === u.length ||
						ctx.reject({ message: m.field_def_error_options_dup() }),
				),
			'min?': 'number',
			'max?': 'number',
		})
		.narrow((d, ctx) => minLeMax(d) || ctx.reject(rangeError())),
	base.merge({ kind: "'rating'" }),
	base.merge({ kind: "'boolean'" }),
	base
		.merge({
			kind: "'date'",
			'min?': isoDate,
			'max?': isoDate,
			/** Enable a date reminder for managers. */
			'reminder?': 'boolean',
		})
		.narrow((d, ctx) => minLeMax(d) || ctx.reject(rangeError())),
	base.merge({ kind: "'select'", options: optionList }),
	base.merge({ kind: "'multiselect'", options: optionList }),
	base.merge({ kind: "'url'", 'multiple?': 'boolean' }),
	base.merge({
		kind: "'isbn'",
		/** Metadata lookup chain, used by the ISBN auto-fill in v1.1. */
		'lookup?': type
			.enumerated(...ISBN_LOOKUPS)
			.array()
			.atMostLength(ISBN_LOOKUPS.length),
	}),
	base.merge({ kind: "'user'", 'multiple?': 'boolean' }),
	base.merge({ kind: "'item'", 'multiple?': 'boolean' }),
)

export type FieldDefinition = typeof fieldDefinitionSchema.infer
export type FieldOf<K extends FieldKind> = Extract<FieldDefinition, { kind: K }>

/** A type's own field list: unique keys, at most MAX_FIELDS entries. */
export const fieldListSchema = fieldDefinitionSchema
	.array()
	.atMostLength(MAX_FIELDS)
	.narrow((fields, ctx) => {
		const seen = new Set<string>()
		fields.forEach((f, i) => {
			if (seen.has(f.key))
				ctx.error({
					message: m.field_def_error_key_dup({ key: f.key }),
					relativePath: [i, 'key'],
				})
			seen.add(f.key)
		})
		return true
	})

/** Parses stored JSON leniently: unknown junk is dropped instead of breaking the type. */
export function parseStoredFields(raw: unknown): FieldDefinition[] {
	if (!Array.isArray(raw)) return []
	const out: FieldDefinition[] = []
	for (const f of raw) {
		const r = fieldDefinitionSchema(f)
		if (!(r instanceof type.errors)) out.push(r)
	}
	return out
}

const supportsMultiple = (f: FieldDefinition): f is FieldDefinition & { multiple?: boolean } =>
	MULTIPLE_KINDS.includes(f.kind)
/** A stored value as a list: multiple-valued fields hold arrays, the others one value or nothing. */
export const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v])

export const isMultiple = (f: FieldDefinition) =>
	f.kind === 'multiselect' || (supportsMultiple(f) && f.multiple === true)
export const suggestsValues = (f: FieldDefinition) =>
	!f.hidden && f.kind === 'text' && f.suggestValues === true
export const activeFields = <T extends FieldDefinition>(fields: readonly T[]): T[] =>
	fields.filter((f) => !f.hidden)

/** A blank definition for the editor when the kind changes or a field is added. */
export function blankField(kind: FieldKind, key: string, label: string): FieldDefinition {
	const b = { key, label }
	switch (kind) {
		case 'measure':
			return { ...b, kind, units: ['cm'] }
		case 'select':
		case 'multiselect':
			return { ...b, kind, options: [] }
		default:
			return { ...b, kind } as FieldDefinition
	}
}

// --- Value checks ---------------------------------------------------------------

/** Strips spaces and hyphens, uppercases a trailing x. Does not validate. */
export function normalizeIsbn(input: string): string {
	return input.replace(/[\s-]/g, '').toUpperCase()
}

/** ISBN-10 or ISBN-13 with a valid check digit (input may contain spaces/hyphens). */
export function isValidIsbn(input: string): boolean {
	const s = normalizeIsbn(input)
	if (/^\d{9}[\dX]$/.test(s)) {
		let sum = 0
		for (let i = 0; i < 10; i++) sum += (10 - i) * (s[i] === 'X' ? 10 : Number(s[i]))
		return sum % 11 === 0
	}
	if (/^\d{13}$/.test(s)) {
		let sum = 0
		for (let i = 0; i < 13; i++) sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3)
		return sum % 10 === 0
	}
	return false
}

function isValidHttpUrl(input: string): boolean {
	if (input.length > 2000) return false
	try {
		const u = new URL(input)
		return u.protocol === 'http:' || u.protocol === 'https:'
	} catch {
		return false
	}
}

// --- Attribute checks --------------------------------------------------------------
// Built from each type's own field list at runtime, so these are plain functions rather than Types (the build precompiles only Types it can see).

export type BuildOptions = {
	/**
	 * Shape-only check: ignore required, min/max and length limits. Used by
	 * migrations to decide whether a stored value still fits a field's kind.
	 */
	lenient?: boolean
}

/** A checked value (its canonical stored shape) or the first German message. */
export type FieldCheck = { ok: true; value: unknown } | { ok: false; message: string }

const pass = (value: unknown): FieldCheck => ({ ok: true, value })
const fail = (message: string): FieldCheck => ({ ok: false, message })

const ID_MAX = 64
const trimmed = (v: unknown) => (typeof v === 'string' ? v.trim() : v)
/** Length in code points, so an emoji counts once. */
const textLength = (s: string) => [...s].length

/** Maps "empty" inputs to undefined; trims strings; drops empty list entries. */
export function normalizeEmpty(field: FieldDefinition, value: unknown): unknown {
	if (value === null || value === undefined) return undefined
	if (typeof value === 'string') {
		const t = field.kind === 'longtext' ? value.replace(/\s+$/, '') : value.trim()
		return t.trim() === '' ? undefined : t
	}
	if (Array.isArray(value)) {
		const items = value.map(trimmed).filter((v) => v !== undefined && v !== null && v !== '')
		return items.length === 0 ? undefined : items
	}
	if (typeof value === 'object' && field.kind === 'measure') {
		const v = (value as { value?: unknown }).value
		if (v === undefined || v === null || (typeof v === 'string' && v.trim() === ''))
			return undefined
	}
	return value
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v)

function checkNumber(
	field: { min?: number; max?: number },
	v: unknown,
	int: boolean,
	lenient: boolean,
): FieldCheck {
	if (typeof v !== 'number' || !Number.isFinite(v)) return fail(m.field_error_number())
	if (int && !Number.isSafeInteger(v)) return fail(m.field_error_integer())
	if (!lenient && field.min !== undefined && v < field.min)
		return fail(m.field_error_min({ min: formatNumber(field.min, 6) }))
	if (!lenient && field.max !== undefined && v > field.max)
		return fail(m.field_error_max({ max: formatNumber(field.max, 6) }))
	return pass(v)
}

function checkString(v: unknown, max: number, lenient: boolean): FieldCheck {
	if (typeof v !== 'string') return fail(m.field_error_invalid())
	if (!lenient && textLength(v) > max) return fail(m.field_error_too_long({ max: String(max) }))
	return pass(v)
}

function checkId(v: unknown): FieldCheck {
	return typeof v === 'string' && v.length >= 1 && textLength(v) <= ID_MAX
		? pass(v)
		: fail(m.field_error_invalid())
}

/** Checks a string `v` with `valid`, answering `message` for anything else. */
function checkText(v: unknown, valid: (s: string) => boolean, message: () => string): FieldCheck {
	return typeof v === 'string' && valid(v) ? pass(v) : fail(message())
}

function checkList(v: unknown, item: (v: unknown) => FieldCheck): FieldCheck {
	if (!Array.isArray(v)) return fail(m.field_error_invalid())
	if (v.length > MULTIPLE_MAX) return fail(m.field_error_too_many({ max: String(MULTIPLE_MAX) }))
	const out: unknown[] = []
	for (const entry of v) {
		const r = item(entry)
		if (!r.ok) return r
		out.push(r.value)
	}
	if (new Set(out.map((e) => JSON.stringify(e))).size !== out.length)
		return fail(m.field_error_duplicate())
	return pass(out)
}

export type Rating = {
	/** Only scores stored before per-user ratings have no author. */
	userId: string | null
	score: number
	date?: string
	comment?: string
}

export const RATING_COMMENT_MAX = 1000

/** Read a checked attribute, including the original single-score format. */
export function ratingsOf(value: unknown): Rating[] {
	if (typeof value === 'number') return [{ userId: null, score: value }]
	return Array.isArray(value) ? (value.filter(isPlainObject) as Rating[]) : []
}

/** Update only one author's entry, preserving display order and legacy scores. */
export function withRating(value: unknown, userId: string, next?: Omit<Rating, 'userId'>) {
	const entries = ratingsOf(value)
	const index = entries.findIndex((r) => r.userId === userId)
	if (next)
		entries.splice(index < 0 ? entries.length : index, index < 0 ? 0 : 1, { ...next, userId })
	else if (index >= 0) entries.splice(index, 1)
	if (entries.length === 1 && entries[0]?.userId === null) return entries[0].score
	return entries.length ? entries : undefined
}

function checkRatings(value: unknown): FieldCheck {
	const score = (v: unknown) => checkNumber({ min: 0, max: 5 }, v, true, false)
	if (!Array.isArray(value)) return score(value)
	const users = new Set<string | null>()
	const ratings: Rating[] = []
	for (const entry of value) {
		if (!isPlainObject(entry)) return fail(m.field_error_invalid())
		const { userId, date, comment } = entry
		if (userId !== null && (typeof userId !== 'string' || !checkId(userId).ok))
			return fail(m.field_error_invalid())
		if (users.has(userId)) return fail(m.field_error_duplicate())
		users.add(userId)
		const checked = score(entry.score)
		if (!checked.ok) return checked
		const rating: Rating = { userId, score: checked.value as number }
		if (date !== undefined && date !== '') {
			if (typeof date !== 'string' || !isValidIsoDate(date)) return fail(m.field_error_date())
			rating.date = date
		}
		if (comment !== undefined) {
			const text = checkString(comment, RATING_COMMENT_MAX, false)
			if (!text.ok) return text
			const trimmedComment = (text.value as string).trim()
			if (trimmedComment) rating.comment = trimmedComment
		}
		ratings.push(rating)
	}
	return pass(ratings)
}

/** Checks a single, non-empty value of `field` (see the shape table on top). */
function checkValue(field: FieldDefinition, v: unknown, lenient: boolean): FieldCheck {
	const multi = (item: (v: unknown) => FieldCheck) =>
		isMultiple(field) ? checkList(v, item) : item(v)
	switch (field.kind) {
		case 'text': {
			const max = field.maxLength ?? TEXT_MAX
			return multi((e) => checkString(e, max, lenient))
		}
		case 'longtext':
			return checkString(v, field.maxLength ?? LONGTEXT_MAX, lenient)
		case 'rating':
			return checkRatings(v)
		case 'integer':
			return checkNumber(field, v, true, lenient)
		case 'decimal':
			return checkNumber(field, v, false, lenient)
		case 'measure': {
			if (!isPlainObject(v)) return fail(m.field_error_invalid())
			const value = checkNumber(field, v.value, false, lenient)
			if (!value.ok) return value
			if (typeof v.unit !== 'string' || !field.units.includes(v.unit))
				return fail(m.field_error_unit())
			return pass({ value: value.value, unit: v.unit })
		}
		case 'boolean':
			return typeof v === 'boolean' ? pass(v) : fail(m.field_error_invalid())
		case 'date': {
			if (typeof v !== 'string' || !isValidIsoDate(v)) return fail(m.field_error_date())
			if (!lenient && field.min && v < field.min)
				return fail(m.field_error_date_min({ min: formatIsoDay(field.min) }))
			if (!lenient && field.max && v > field.max)
				return fail(m.field_error_date_max({ max: formatIsoDay(field.max) }))
			return pass(v)
		}
		case 'select':
			return checkText(v, (s) => field.options.includes(s), m.field_error_option)
		case 'multiselect':
			return checkList(v, (e) =>
				checkText(e, (s) => field.options.includes(s), m.field_error_option),
			)
		case 'url':
			return multi((e) => checkText(e, isValidHttpUrl, m.field_error_url))
		case 'isbn': {
			const r = checkText(v, isValidIsbn, m.field_error_isbn)
			return r.ok ? pass(normalizeIsbn(r.value as string)) : r
		}
		case 'user':
		case 'item':
			return multi(checkId)
	}
}

/**
 * Checks one attribute: handles empty values, `required` and the value
 * shape. Its value is the canonical stored value, or undefined when empty.
 * Boolean fields are never "required" (an unchecked box is a valid answer).
 */
export function checkField(
	field: FieldDefinition,
	raw: unknown,
	opts: BuildOptions = {},
): FieldCheck {
	const value = normalizeEmpty(field, raw)
	if (value === undefined) {
		if (field.required && !opts.lenient && field.kind !== 'boolean')
			return fail(m.field_error_required())
		return pass(undefined)
	}
	return checkValue(field, value, opts.lenient === true)
}

type AttributeErrors = Record<string, string>
export type PrepareResult =
	{ ok: true; attributes: Record<string, unknown> } | { ok: false; errors: AttributeErrors }

/**
 * The server-side save rule. Active fields come from `input` and must validate;
 * empty values are left out. Legacy keys (hidden fields, keys from an earlier type) are never taken from
 * the client: they are copied from `previous`, except that `null` in `input`
 * for a legacy key removes it ("clean up legacy fields"). Unknown new keys are dropped.
 */
export function prepareAttributes(
	fields: readonly FieldDefinition[],
	input: Record<string, unknown>,
	previous: Record<string, unknown> = {},
): PrepareResult {
	const active = activeFields(fields)
	const activeKeys = new Set(active.map((f) => f.key))
	const out: Record<string, unknown> = {}
	const errors: AttributeErrors = {}
	for (const f of active) {
		const r = checkField(f, f.key in input ? input[f.key] : undefined)
		if (!r.ok) errors[f.key] ??= r.message
		else if (r.value !== undefined) out[f.key] = r.value
	}
	if (Object.keys(errors).length > 0) return { ok: false, errors }
	for (const [k, v] of Object.entries(previous)) {
		if (activeKeys.has(k) || v === undefined) continue
		if (k in input && input[k] === null) continue
		out[k] = v
	}
	return { ok: true, attributes: out }
}

/** Validates one value against a field, returning a German message or undefined. */
export function validateFieldValue(field: FieldDefinition, value: unknown): string | undefined {
	const r = checkField(field, value)
	return r.ok ? undefined : r.message
}

/** User and item ids referenced by active `user`/`item` fields. */
export function collectReferences(
	fields: readonly FieldDefinition[],
	attributes: Record<string, unknown>,
): { userIds: string[]; itemIds: string[] } {
	const userIds = new Set<string>()
	const itemIds = new Set<string>()
	for (const f of activeFields(fields)) {
		if (f.kind !== 'user' && f.kind !== 'item') continue
		const v = attributes[f.key]
		const list = listOf(v)
		for (const id of list)
			if (typeof id === 'string') (f.kind === 'user' ? userIds : itemIds).add(id)
	}
	return { userIds: [...userIds], itemIds: [...itemIds] }
}
