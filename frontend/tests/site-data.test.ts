// The building data rows of the site form, in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

const site = {
	id: 'tower',
	name: 'Wasserturm',
	level: 'edit',
	category: 'building',
	lat: 49,
	lng: 12,
	updatedAt: new Date(0),
	visibility: 'household',
	aliases: [],
	facts: [],
	hazards: [],
	security: [],
	items: [],
	parts: [],
	article: '',
	timeline: [],
	sources: [],
	photos: [],
}
const LIST = `document.querySelector('.combobox-list:popover-open')`

for (const width of [360, 1280]) {
	test(`a label is suggested or typed freely at ${width}px`, async () => {
		await using app = serveApp(ADMIN, { 'sites.get': site })
		await using view = await openView({ width, height: 800, phone: width < 600 })
		await view.navigate(app.url('/sites/tower/edit'))
		const add = `[...document.querySelectorAll('.site-data button')].find((b) => b.textContent.trim() === '${messages.siteform_data_add}')`
		await until(view, `!!${add}`)
		await view.evaluate(`${add}.closest('details').open = true`)
		await view.evaluate(`${add}.click()`)
		const label = `document.querySelector('#site-data-0-label')`
		await until(view, `document.activeElement === ${label}`)
		await view.click('#site-data-0-label')
		const wanted = messages.sitedata_architect
		await view.type(wanted.slice(0, 4))
		await until(view, `${LIST}?.querySelector('[role=option]')?.textContent === '${wanted}'`)
		await view.press('ArrowDown')
		await view.press('Enter')
		await until(view, `${label}.value === '${wanted}' && !${LIST}`)

		await view.evaluate(`${add}.click()`)
		const second = `document.querySelector('#site-data-1-label')`
		await until(view, `document.activeElement === ${second}`)
		await view.type('Eigenes')
		await view.press('Tab')
		expect(await view.evaluate(`${second}.value`)).toBe('Eigenes')
	}, 60_000)
}
