// Input schemas of the bibliography procedures.
import '../arktype.config'
import { type } from 'arktype'
import { idSchema } from '../items/inputs'
import {
	ENTRY_AUTHOR_MAX,
	ENTRY_PUBLISHER_MAX,
	ENTRY_SUBTITLE_MAX,
	ENTRY_TITLE_MAX,
	ENTRY_YEAR_MAX,
} from './citation'
import { MAX_PAGE_MARKDOWN } from './document'

const version = type('number.safe & number.integer >= 1')
const nullIfEmpty = type('string').pipe((v) => (v === '' ? null : v))

/** Only http(s): the UI renders it as a link. */
export const webUrl = type('string.trim')
	.to('string <= 1000')
	.narrow(
		(s, ctx) =>
			s === '' ||
			(/^https?:\/\//i.test(s) && URL.canParse(s)) ||
			ctx.reject({ message: 'invalid url' }),
	)
	.pipe(nullIfEmpty)
	.or('null')

export const entryTitle = type('string.trim').to(`1 <= string <= ${ENTRY_TITLE_MAX}`)

const entryFields = {
	title: entryTitle,
	'subtitle?': type('string.trim')
		.to(`string <= ${ENTRY_SUBTITLE_MAX}`)
		.pipe(nullIfEmpty)
		.or('null'),
	'author?': type('string.trim').to(`string <= ${ENTRY_AUTHOR_MAX}`).pipe(nullIfEmpty).or('null'),
	'publisher?': type('string.trim')
		.to(`string <= ${ENTRY_PUBLISHER_MAX}`)
		.pipe(nullIfEmpty)
		.or('null'),
	'year?': type('string.trim').to(`string <= ${ENTRY_YEAR_MAX}`).pipe(nullIfEmpty).or('null'),
	'url?': webUrl,
	/** The copy in the inventory. Left out of an update: stays as it is. */
	'itemId?': idSchema.or('null'),
} as const

export const createEntryInput = type(entryFields)
export type CreateEntryInput = typeof createEntryInput.inferIn

/** Replaces all fields but `itemId`. */
export const updateEntryInput = type({ id: idSchema, version, ...entryFields })
export type UpdateEntryInput = typeof updateEntryInput.inferIn

export const entryIdInput = type({ id: idSchema })
export const documentIdInput = type({ id: idSchema })

export const updatePageInput = type({
	id: idSchema,
	version,
	markdown: type('string').atMostLength(MAX_PAGE_MARKDOWN),
})
export type UpdatePageInput = typeof updatePageInput.inferIn

export const pageWordsInput = type({ id: idSchema })

/** Without `entryId` the best pages of every document, with it all pages of that one. */
export const searchPagesInput = type({
	q: type('string.trim').to('1 <= string <= 100'),
	'entryId?': idSchema,
})
export type SearchPagesInput = typeof searchPagesInput.inferIn
