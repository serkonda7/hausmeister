// The search for items in forms, in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

const DRILL = { id: '01900000-0000-7000-8000-000000000001', name: 'Bohrmaschine' }
const LIST = `document.querySelector('.combobox-list:popover-open')`

async function openPicker(view: Bun.WebView, url: string) {
	await view.navigate(url)
	const button = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${messages.loans_new}')`
	await until(view, `!!${button}`)
	await view.evaluate(`${button}.click()`)
	await until(view, `!!document.querySelector('#loan-item')`)
	await view.click('#loan-item')
}
const shown = `document.querySelector('#loan-item')?.value`

for (const width of [360, 1280]) {
	test(`an item is searched, kept and cleared at ${width}px`, async () => {
		await using app = serveApp(ADMIN, { 'search.pick': [DRILL] })
		await using view = await openView({ width, height: 800, phone: width < 600 })
		await openPicker(view, app.url('/loans'))
		await view.type('b')
		await until(
			view,
			`${LIST}?.textContent === '${messages.field_item_search_min.replace('{count}', '2')}'`,
		)
		await view.type('o')
		await until(
			view,
			`${LIST}?.querySelector('[role=option]')?.textContent === '${DRILL.name}'`,
		)
		expect(app.calls.filter((c) => c.name === 'search.pick').map((c) => c.input)).toEqual([
			{ q: 'bo' },
		])
		await view.press('Enter')
		await until(view, `${shown} === '${DRILL.name}'`)

		// Looking into the list and leaving it changes nothing.
		await view.click('#loan-item')
		await until(view, `!!${LIST}`)
		await view.press('Tab')
		await until(view, `!${LIST} && ${shown} === '${DRILL.name}'`)

		await view.click('#loan-item')
		await until(view, `!!${LIST}`)
		await view.evaluate(`${LIST}.querySelector('[role=option]').click()`)
		await until(view, `${shown} === ''`)
	}, 60_000)
}

test('a failed item search says so instead of finding nothing', async () => {
	await using app = serveApp(ADMIN)
	await using view = await openView({ width: 1280, height: 800 })
	await openPicker(view, app.url('/loans'))
	await view.type('bohr')
	await until(view, `!!${LIST} && ${LIST}.getAttribute('aria-busy') !== 'true'`)
	const text = await view.evaluate(`${LIST}.textContent`)
	expect(text).not.toBe('')
	expect(text).not.toBe(messages.common_no_matches)
}, 60_000)

test('several items are picked one after the other and removed again', async () => {
	const drills = { id: '01900000-0000-7000-8000-000000000002', name: 'Bohrer' }
	await using app = serveApp(ADMIN, {
		'search.pick': [DRILL, drills],
		'scan.labels': { labels: [], origin: 'https://example.org' },
	})
	await using view = await openView({ width: 360, height: 800, phone: true })
	await view.navigate(app.url('/labels'))
	await until(view, `!!document.querySelector('#label-items')`)
	const chips = `[...document.querySelectorAll('.combobox-chip')].map((c) => c.textContent).join()`
	for (const expected of ['Bohrmaschine', 'Bohrmaschine,Bohrer']) {
		// The page takes the focus away when its labels reload.
		await view.click('#label-items')
		await view.type('bohr')
		await until(view, `!!${LIST}?.querySelector('[role=option]')`)
		await view.press('Enter')
		await until(view, `${chips} === '${expected}'`)
	}
	await view.evaluate(`document.querySelector('.combobox-chip-remove').click()`)
	await until(view, `${chips} === 'Bohrer'`)
}, 60_000)
