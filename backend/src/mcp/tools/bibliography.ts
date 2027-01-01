// The bibliography the sites cite, and the scanned copies of its works.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import {
	ENTRY_AUTHOR_MAX,
	ENTRY_PUBLISHER_MAX,
	ENTRY_SUBTITLE_MAX,
	ENTRY_TITLE_MAX,
	ENTRY_YEAR_MAX,
} from 'shared/src/bibliography/citation'
import {
	createEntryInput,
	entryIdInput,
	searchPagesInput,
	updateEntryInput,
} from 'shared/src/bibliography/inputs'
import { normalizeSearchText } from 'shared/src/normalize'
import { getDocument } from '../../bibliography/documents'
import { searchPages } from '../../bibliography/search-pages'
import { createEntry, listEntries, updateEntry } from '../../bibliography/service'
import { getDb } from '../../db/client'
import { type Tool, tool } from '../tool'

const LIST_DEFAULT = 30
const SITES_MAX = 5
const HITS_DEFAULT = 30
const PAGES_DEFAULT = 3
/** Of page text in one answer; a single longer page is still returned whole. */
const TEXT_BUDGET = 40_000

const listInput = type({
	'q?': 'string.trim',
	'limit?': '1 <= number.integer <= 100',
	'offset?': 'number.integer >= 0',
})

const searchInput = searchPagesInput.merge({
	'limit?': '1 <= number.integer <= 100',
	'offset?': 'number.integer >= 0',
})

const documentInput = entryIdInput.merge({
	'from?': 'number.integer >= 1',
	'limit?': '1 <= number.integer <= 10',
})

const entryHints = {
	title: `At most ${ENTRY_TITLE_MAX} characters.`,
	subtitle: `At most ${ENTRY_SUBTITLE_MAX} characters.`,
	author: `E.g. "Roth, Karl"; at most ${ENTRY_AUTHOR_MAX} characters.`,
	publisher: `At most ${ENTRY_PUBLISHER_MAX} characters.`,
	year: `Free text, e.g. "1987" or "um 1920"; at most ${ENTRY_YEAR_MAX} characters.`,
	url: 'http(s) address of the web page or online copy, at most 1000 characters.',
	itemId: 'The inventory item that is the family copy of the work (id from the inventory tools).',
}

export const bibliographyTools: Tool[] = [
	tool({
		name: 'list_bibliography',
		title: 'Quellen suchen',
		description: `Works and web pages the places cite: id, version, citation data, whether you may edit, the scanned copy (with page count) and up to ${SITES_MAX} citing places. Check it before creating an entry. \`matched\` counts all hits, page with offset.`,
		input: listInput,
		hints: {
			q: 'Words that must all occur in title, subtitle, author, publisher, year or url.',
			limit: `Default ${LIST_DEFAULT}.`,
		},
		handler: ({ ctx, data: { q = '', limit = LIST_DEFAULT, offset = 0 } }) => {
			const all = listEntries(getDb(), ctx)
			const words = normalizeSearchText(q).split(' ').filter(Boolean)
			const matching = all.filter((e) => {
				const text = normalizeSearchText(
					[e.title, e.subtitle, e.author, e.publisher, e.year, e.url].join(' '),
				)
				return words.every((w) => text.includes(w))
			})
			const page = matching.slice(offset, offset + limit)
			return {
				total: all.length,
				matched: matching.length,
				omitted: matching.length - page.length,
				entries: page.map(({ document: d, sites, ...entry }) => ({
					...entry,
					document: d && {
						id: d.id,
						status: d.status,
						pageCount: d.pageCount,
						pagesDone: d.pagesDone,
						canEdit: d.canEdit,
					},
					siteCount: sites.length,
					sites: sites.slice(0, SITES_MAX),
				})),
			}
		},
	}),
	tool({
		name: 'search_document_pages',
		title: 'In Scans suchen',
		description:
			'Finds words in the text of scanned works and returns page numbers with snippets. Without entryId: the best 3 pages each of up to 20 works; with entryId: the matching pages of that work in page order (at most 200). `total` counts all matching pages of a work. Read pages with get_document.',
		input: searchInput,
		hints: {
			q: 'All words must be on the page, also inside longer words. At least one needs 3 or more characters. At most 100 characters.',
			entryId: 'A bibliography entry, from list_bibliography.',
			limit: `Pages per work in one answer, default ${HITS_DEFAULT}.`,
			offset: 'Pages to skip per work.',
		},
		handler: ({ ctx, data: { q, entryId, limit = HITS_DEFAULT, offset = 0 } }) => ({
			documents: searchPages(getDb(), ctx, { q, entryId }).map(({ entry, total, pages }) => {
				const shown = pages.slice(offset, offset + limit)
				return {
					entry: {
						id: entry.id,
						title: entry.title,
						author: entry.author,
						year: entry.year,
					},
					total,
					omitted: total - shown.length,
					pages: shown.map((p) => ({
						id: p.id,
						number: p.number,
						snippet: p.snippet.map((s) => s.text).join(''),
					})),
				}
			}),
		}),
	}),
	tool({
		name: 'get_document',
		title: 'Scan lesen',
		description: `A bibliography entry and the text (Markdown from text recognition, may contain errors) of some pages of its scanned copy; document is null if it has none. Returns ${PAGES_DEFAULT} pages from page \`from\` unless \`limit\` says otherwise, fewer if the text gets long; continue at \`nextPage\`.`,
		input: documentInput,
		hints: {
			id: 'The bibliography entry, from list_bibliography or search_document_pages.',
			from: 'First page number to return (1 = first page of the scan, not necessarily the printed number). Default 1.',
			limit: `Pages at most, default ${PAGES_DEFAULT}.`,
		},
		handler: ({ ctx, data: { id, from = 1, limit = PAGES_DEFAULT } }) => {
			const { entry, document } = getDocument(getDb(), ctx, { id })
			if (!document) return { entry, document: null }
			const rest = document.pages.filter((p) => p.number >= from)
			const pages: { id: string; number: number; version: number; markdown: string }[] = []
			let length = 0
			for (const { id, number, version, markdown } of rest.slice(0, limit)) {
				length += markdown.length
				if (pages.length && length > TEXT_BUDGET) break
				pages.push({ id, number, version, markdown })
			}
			const { status, pageCount, pagesDone, canEdit } = document
			return {
				entry,
				document: { id: document.id, status, pageCount, pagesDone, canEdit, pages },
				nextPage: rest[pages.length]?.number ?? null,
			}
		},
	}),
	tool({
		name: 'create_bibliography_entry',
		title: 'Quelle anlegen',
		description:
			'Adds a work or web page to the bibliography and returns its id (it starts at version 1). Search list_bibliography first. Cite it in a place with add_site_source.',
		input: createEntryInput,
		hints: entryHints,
		needs: 'map.write',
		write: true,
		handler: ({ ctx, data }) => createEntry(getDb(), ctx, data),
	}),
	tool({
		name: 'update_bibliography_entry',
		title: 'Quelle ändern',
		description:
			'Replaces the data of an entry: every field you omit (subtitle, author, publisher, year, url) is cleared, so read it with list_bibliography and send all values. Only itemId is kept when omitted (null removes it). `version` must be the one last read; every call raises it. Changes show in every place citing it.',
		input: updateEntryInput,
		hints: { ...entryHints, version: 'From list_bibliography.' },
		needs: 'map.write',
		write: true,
		handler: ({ ctx, data }) => updateEntry(getDb(), ctx, data),
	}),
]
