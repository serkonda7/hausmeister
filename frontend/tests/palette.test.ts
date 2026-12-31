// The command palette's pure logic (src/lib/palette).
import { expect, mock, test } from 'bun:test'
import { ADMIN_RIGHTS, type Rights } from 'shared/src/roles/rights'
import { parseItemsSearch } from '../src/lib/items/list-search'

// The navigation imports the router, which doesn't load outside a browser.
mock.module('@tanstack/solid-router', () => ({ notFound: () => ({}) }))
const { commandGroups, exampleGroup, isAddQuery } = await import('../src/lib/palette/commands')
const { completeQuery, facetSearch, filterFacets, suggestFilters } =
	await import('../src/lib/palette/filters')

const ADMIN = { admin: true, rights: ADMIN_RIGHTS }
const user = (rights: Partial<Rights>) => ({ admin: false, rights: { ...ADMIN_RIGHTS, ...rights } })

const hrefs = (query: string, who = ADMIN) =>
	commandGroups(query, who, 'hausmeister').map((g) => g.items.map((i) => i.href))

const node = <T>(value: T, children: unknown[] = []) => ({ ...value, children }) as never
const facets = filterFacets({
	types: [node({ id: 't1', name: 'Werkzeug' }, [node({ id: 't2', name: 'Werkzeugkoffer' })])],
	locations: [
		node({ id: 'l1', name: 'Garage' }),
		node({ id: 'l2', name: 'Keller links' }),
		node({ id: 'l3', name: 'Küche' }),
	],
	tags: [{ id: 'g1', name: 'Camping', color: null, count: 1 } as never],
})

/** Each suggestion as "value+value|search". */
const suggest = (query: string) =>
	suggestFilters(query, facets).map(
		(s) => `${s.facets.map((f) => f.value).join('+')}|${s.search}`,
	)

test('pages and actions follow the rights', () => {
	const [pages = [], actions] = hrefs('', user({ map: 'none', items: 'read' }))
	expect(pages).toContain('/items')
	expect(pages).toContain('/account')
	for (const gone of ['/map', '/sites', '/maintenance', '/labels', '/admin/users'])
		expect(pages).not.toContain(gone)
	expect(actions).not.toContain('/items/new')
	expect(actions).not.toContain('/map/new')
})

test('each target is listed once', () => {
	const [pages = [], actions = []] = hrefs('')
	expect(new Set(pages).size).toBe(pages.length)
	expect(new Set(actions).size).toBe(actions.length)
	expect(pages).toContain('/map')
	expect(actions).toContain('/map/new')
})

test('every word must match, "+" being its own', () => {
	expect(isAddQuery(' +geg')).toBe(true)
	expect(hrefs('+gegenstände')).toEqual([[], ['/items/new']])
	expect(hrefs('gegenstande +')[1]).toEqual(['/items/new'])
})

test('every example yields a hit', () => {
	for (const area of ['hausmeister', 'spurnase'] as const) {
		for (const { query = '' } of exampleGroup(ADMIN, area, facets).items) {
			const commands = commandGroups(query, ADMIN, area).flatMap((g) => g.items)
			expect(commands.length + suggestFilters(query, facets).length).toBeGreaterThan(0)
		}
	}
	const reader = exampleGroup(
		user({ items: 'read', map: 'none', types: 'none' }),
		'hausmeister',
		[],
	)
	expect(reader.items.filter((i) => i.query?.startsWith('+'))).toEqual([])
})

test('words name filters and combine', () => {
	expect(suggest('werkzeug garage')[0]).toBe('t1+l1|')
	expect(suggest('kuche rot')).toEqual(['l3|rot'])
	expect(suggest('KÜCHE')).toEqual(['l3|'])
	expect(suggest('keller links camping')).toEqual(['l2+g1|'])
	expect(suggest('werk')).toEqual(['t1|', 't2|'])
	expect(suggest('garage keller')).toEqual(['l1|keller', 'l2|garage'])
	expect(suggest('verliehen verloren')).toEqual(['on_loan+lost|'])
	expect(suggest('we bohrer')).toEqual([])
	expect(suggest('+ garage')).toEqual([])
})

test('keys name one dimension', () => {
	expect(suggest('ort:Keller links')).toEqual(['l2|'])
	expect(suggest('Status:in Benutzung')).toEqual(['in_use|'])
	expect(suggest('typ:wer ort:g')).toEqual(['t1+l1|', 't2+l1|'])
	expect(suggest('ort:')).toEqual(['l1|', 'l2|', 'l3|'])
	expect(suggest('status:')).toHaveLength(10)
	expect(suggest('typ:garage')).toEqual([])
})

test('completes keys and labels', () => {
	const complete = (query: string) => completeQuery(query, facets, [])
	expect(complete('sta')).toBe('tus:')
	expect(complete('gar')).toBe('age')
	expect(complete('KÜ')).toBe('che')
	expect(complete('ort:kel')).toBe('ler links')
	expect(complete('ort:Keller li')).toBe('nks')
	expect(complete('bohrer keller li')).toBe('nks')
	expect(complete('werkzeug')).toBe('')
	expect(completeQuery('werk', facets, [facets[1] as never])).toBe('zeugkoffer')
	for (const none of ['g', 'gar ', '+gar', 'kuc', '']) expect(complete(none)).toBe('')
})

test('a suggestion becomes params of the items list', () => {
	const [first] = suggestFilters('werkzeug garage verliehen camping säge', facets)
	const search = facetSearch(first as never)
	expect(search).toEqual({
		type: 't1',
		loc: 'l1',
		status: ['on_loan'],
		tag: ['g1'],
		q: 'säge',
	})
	expect(parseItemsSearch(search)).toMatchObject(search)
})
