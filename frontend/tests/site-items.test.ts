// Linking inventory items on a site's page, in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

const DRILL = { id: '01900000-0000-7000-8000-000000000001', name: 'Bohrmaschine' }
const site = {
	id: 'brickworks',
	name: 'Ziegelei Wiesental',
	version: 1,
	level: 'edit',
	category: 'industry',
	lat: 49,
	lng: 12,
	updatedAt: new Date(0),
	visibility: 'household',
	facts: [],
	hazards: [],
	security: [],
	items: [{ id: 'lamp', name: 'Grubenlampe', typeName: 'Werkzeug', typeIcon: 'tool' }],
	parts: [],
	article: '',
	timeline: [],
	sources: [],
	photos: [],
}
const SECTION = `document.querySelector('[aria-labelledby="site-items"]')`
const BUTTON = `${SECTION}?.querySelector('.split button')`
const LIST = `document.querySelector('.combobox-list:popover-open')`

for (const width of [320, 390, 1280]) {
	test(`an item is linked from the section's head at ${width}px`, async () => {
		await using app = serveApp(ADMIN, {
			'sites.get': site,
			'search.pick': [DRILL],
			'sites.linkItem': null,
		})
		await using view = await openView({ width, height: 800, phone: width < 600 })
		await view.navigate(app.url('/sites/brickworks'))
		await until(view, `!!${BUTTON}`)
		await view.evaluate(`${SECTION}.scrollIntoView({ block: 'center' })`)
		expect(
			await view.evaluate(`(() => {
				const title = ${SECTION}.querySelector('h2').getBoundingClientRect()
				const button = ${BUTTON}.getBoundingClientRect()
				return button.left >= title.right && button.top < title.bottom
			})()`),
		).toBe(true)

		await view.evaluate(`${BUTTON}.click()`)
		await until(view, `document.activeElement?.id === 'site-item'`)
		expect(await view.evaluate(`${BUTTON}.textContent.trim()`)).toBe(messages.common_cancel)
		await view.evaluate(`${BUTTON}.click()`)
		await until(view, `!document.querySelector('#site-item')`)

		await view.evaluate(`${BUTTON}.click()`)
		await until(view, `document.activeElement?.id === 'site-item'`)
		await view.type('bohr')
		await until(view, `!!${LIST}?.querySelector('[role=option]')`)
		await view.press('Enter')
		await until(view, `!document.querySelector('#site-item')`)
		await until(view, `document.activeElement === ${BUTTON}`)
		expect(app.calls.find((c) => c.name === 'sites.linkItem')?.input).toEqual({
			siteId: site.id,
			itemId: DRILL.id,
		})
	}, 60_000)
}
