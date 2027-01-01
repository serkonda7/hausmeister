// Saved filters that did not load must be reported, and nothing saved over them.
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

const ERROR = `[...document.querySelectorAll('.error-text')].map((e) => e.textContent).join()`
const SAVE = `[...document.querySelectorAll('.filter-table-form button')].some((b) => b.textContent.trim() === '${messages.filter_table_save_new}')`
const FILTER_TAB = `[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.startsWith('Filter'))`
const PAGES = [
	['/map?q=a', `document.querySelector('.sitebar button[aria-haspopup="dialog"]')`],
	['/sites?q=a', FILTER_TAB],
	['/bibliography', FILTER_TAB],
] as const

test('saved filters that fail to load are reported, and saving is not offered', async () => {
	await using app = serveApp(ADMIN, {
		'savedFilters.list': undefined,
		'sites.search': [],
		'mapPins.list': [
			{
				id: '01900000-0000-7000-8000-000000000001',
				name: 'Alte Mühle',
				icon: 'home',
				lat: 48,
				lng: 11,
				location: null,
				version: 1,
				updatedAt: new Date(0),
			},
		],
		'bibliography.list': [
			{
				id: 'a',
				title: 'Alte Wege',
				subtitle: null,
				author: null,
				year: 1990,
				url: null,
				item: null,
				document: null,
				sites: [],
				canEdit: true,
			},
		],
	})
	await using view = await openView({ width: 390, height: 844, phone: true })
	for (const [path, form] of PAGES) {
		await view.navigate(app.url(path))
		// The query is retried first.
		await until(view, `${ERROR} === '${messages.filter_table_saved_load_failed}'`)
		await until(view, `!!${form}`)
		await view.evaluate(`${form}.click()`)
		await until(view, `!!document.querySelector('.filter-table-form')`)
		expect(await view.evaluate(SAVE)).toBe(false)
	}
}, 60_000)
