// Full-text search over the pages of the scanned documents. A page matches when it holds
// all words of the search, each anywhere in it, also inside a longer word.
//
// Words of >= 3 characters go to FTS5 (trigram), shorter ones only narrow those matches
// down. The visibility predicate is part of the statement that ranks, counts and limits.
import { and, eq, inArray, sql } from 'drizzle-orm'
import {
	HITS_PER_DOCUMENT,
	MAX_HIT_DOCUMENTS,
	MAX_HITS_PER_DOCUMENT,
	type PageHits,
	type SnippetPart,
} from 'shared/src/bibliography/document'
import { type SearchPagesInput, searchPagesInput } from 'shared/src/bibliography/inputs'
import { findTerms, searchTerms } from 'shared/src/bibliography/words'
import { SEARCH_MIN_FTS } from 'shared/src/items/constants'
import { normalizeSearchText } from 'shared/src/normalize'
import { requireEntryForCtx, visibleEntriesWhere } from '../authz/bibliography'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb } from '../db/client'
import { bibliography, bibliographyDocuments, bibliographyPages } from '../db/schema'
import { parseInput } from '../items/errors'
import { plainText } from './markdown'
import { pagesFts } from './page-index'

type Hit = { pageId: string; number: number; entryId: string; total: number }

export function searchPages(db: AppDb, ctx: AuthCtx, raw: SearchPagesInput): PageHits[] {
	const { q, entryId } = parseInput(searchPagesInput, raw)
	if (entryId) requireEntryForCtx(db, ctx, entryId)
	// SQLite ends the MATCH text at a NUL, which would leave a phrase open.
	const terms = searchTerms(q.replaceAll('\0', ' '))
	const long = terms.filter((t) => [...t].length >= SEARCH_MIN_FTS)
	if (!long.length) return []

	const match = long.map((t) => `"${t.replaceAll('"', '""')}"`).join(' ')
	const textWhere = and(
		sql`${pagesFts} match ${match}`,
		...terms
			.filter((t) => !long.includes(t))
			.map((t) => sql`instr(${pagesFts.text}, ${t}) > 0`),
	)
	const hits = db.all<Hit>(sql`
		with hits as materialized (
			select ${pagesFts.pageId} as page_id, bm25(${pagesFts}) as score
			from ${pagesFts} where ${textWhere}
		),
		visible as (
			select hits.page_id, hits.score, ${bibliographyPages.number} as number,
				${bibliography.id} as entry_id,
				count(*) over (partition by ${bibliography.id}) as total,
				min(hits.score) over (partition by ${bibliography.id}) as best
			from hits
			inner join ${bibliographyPages} on ${bibliographyPages.id} = hits.page_id
			inner join ${bibliographyDocuments} on ${bibliographyDocuments.id} = ${bibliographyPages.documentId}
			inner join ${bibliography} on ${bibliography.id} = ${bibliographyDocuments.entryId}
			where ${and(visibleEntriesWhere(ctx), entryId ? eq(bibliography.id, entryId) : undefined)}
		),
		ranked as (
			select *,
				row_number() over (partition by entry_id order by ${entryId ? sql`number` : sql`score, number`}) as place,
				dense_rank() over (order by best, entry_id) as document
			from visible
		)
		select page_id as pageId, number, entry_id as entryId, total from ranked
		where place <= ${entryId ? MAX_HITS_PER_DOCUMENT : HITS_PER_DOCUMENT}
			and document <= ${MAX_HIT_DOCUMENTS}
		order by document, place`)
	if (!hits.length) return []

	// The hits are visible ones: what follows only adds to them.
	const entries = new Map(
		db
			.select({
				id: bibliography.id,
				title: bibliography.title,
				subtitle: bibliography.subtitle,
				author: bibliography.author,
				publisher: bibliography.publisher,
				year: bibliography.year,
				url: bibliography.url,
			})
			.from(bibliography)
			.where(inArray(bibliography.id, [...new Set(hits.map((h) => h.entryId))]))
			.all()
			.map((e) => [e.id, e]),
	)
	const texts = new Map(
		db
			.select({ id: bibliographyPages.id, markdown: bibliographyPages.markdown })
			.from(bibliographyPages)
			.where(
				inArray(
					bibliographyPages.id,
					hits.map((h) => h.pageId),
				),
			)
			.all()
			.map((p) => [p.id, p.markdown]),
	)
	const documents = new Map<string, PageHits>()
	for (const hit of hits) {
		let document = documents.get(hit.entryId)
		if (!document) {
			document = { entry: entries.get(hit.entryId)!, total: hit.total, pages: [] }
			documents.set(hit.entryId, document)
		}
		document.pages.push({
			id: hit.pageId,
			number: hit.number,
			snippet: snippet(texts.get(hit.pageId)!, terms),
		})
	}
	return [...documents.values()]
}

// --- Snippets ----------------------------------------------------------------

const SNIPPET = 160
/** How far a cut moves to fall between two words; a longer word is cut through. */
const SLACK = 30

/** The stretch of a page's text where the most different terms stand close together. */
function snippet(markdown: string, terms: readonly string[]): SnippetPart[] {
	const text = plainText(markdown).replace(/\s+/g, ' ').trim()
	const found = findTerms(text, terms)
	const holds = found.map((r) => {
		const word = normalizeSearchText(text.slice(r.start, r.end))
		return terms.filter((t) => word.includes(t))
	})
	let from = 0
	let to = 0
	let most = 0
	for (let i = 0; i < found.length && most < terms.length; i++) {
		const here = new Set<string>()
		for (let j = i; j < found.length && found[j]!.end - found[i]!.start <= SNIPPET; j++) {
			for (const term of holds[j]!) here.add(term)
			if (here.size > most) {
				most = here.size
				from = found[i]!.start
				to = found[j]!.end
			}
		}
	}

	// Around the terms, then moved inwards to word boundaries.
	let start = Math.max(0, from - Math.max(0, Math.floor((SNIPPET - (to - from)) / 2)))
	let end = Math.min(text.length, start + SNIPPET)
	start = Math.max(0, end - SNIPPET)
	if (start > 0 && text[start - 1] !== ' ') {
		const space = text.indexOf(' ', start)
		if (space >= 0 && space < from && space - start < SLACK) start = space + 1
	}
	if (end < text.length && text[end] !== ' ') {
		const space = text.lastIndexOf(' ', end)
		if (space >= to && end - space < SLACK) end = space
	}
	if (text[start] === ' ') start++
	if (text[end - 1] === ' ') end--

	const parts: SnippetPart[] = []
	const add = (piece: string, hit: boolean) => {
		if (!piece) return
		const last = parts.at(-1)
		if (last && last.hit === hit) last.text += piece
		else parts.push({ text: piece, hit })
	}
	if (start > 0) add('…', false)
	let at = start
	for (const range of found) {
		const a = Math.max(range.start, at)
		const b = Math.min(range.end, end)
		if (a >= b) continue
		add(text.slice(at, a), false)
		add(text.slice(a, b), true)
		at = b
	}
	add(text.slice(at, end), false)
	if (end < text.length) add('…', false)
	return parts
}
