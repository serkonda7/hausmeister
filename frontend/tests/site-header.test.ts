// The head of a site's page on phones and desktops, in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

const site = {
	id: 'brickworks',
	name: 'Ziegelei Wiesental',
	version: 1,
	level: 'manage',
	category: 'industry',
	condition: 'ruin',
	lat: 49,
	lng: 12,
	updatedAt: new Date(0),
	visibility: 'household',
	unconfirmed: true,
	aliases: 'Ziegelhütte Roth, Werk Amsel',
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
const HISTORY = `document.querySelector('.page-header button[aria-label="${messages.site_history}"]')`
const MENU = `document.querySelector('.page-header button[aria-label="${messages.site_more}"]')`

for (const { width, level } of [
	{ width: 320, level: 'manage' },
	{ width: 390, level: 'manage' },
	{ width: 390, level: 'edit' },
	{ width: 1280, level: 'manage' },
]) {
	test(`actions stay beside their text at ${width}px with level ${level}`, async () => {
		const phone = width < 640
		await using app = serveApp(ADMIN, {
			'sites.get': { ...site, level },
			'sites.revisions': [],
		})
		await using view = await openView({ width, height: 800, phone })
		await view.navigate(app.url('/sites/brickworks'))
		await until(view, `!!document.querySelector('.site-detail .soft-box button')`)

		const beside = (text: string, action: string) =>
			view.evaluate(`(() => {
				const a = document.querySelector('${text}').getBoundingClientRect()
				const b = document.querySelector('${action}').getBoundingClientRect()
				return b.left >= a.right && b.top < a.bottom && b.right <= innerWidth
			})()`)
		expect(await beside('.page-heading', '.page-header > .row')).toBe(true)
		expect(await beside('.soft-box .cluster', '.soft-box .row > button')).toBe(true)

		const inMenu = phone && level === 'manage'
		expect(await view.evaluate(`!!${HISTORY}`)).toBe(!inMenu)
		if (inMenu) {
			await view.evaluate(`${MENU}.click()`)
			const entry = `[...document.querySelectorAll('[role=menuitem]')].find((e) => e.textContent.trim() === '${messages.site_history}')`
			await until(view, `!!${entry}`)
			await view.evaluate(`${entry}.click()`)
		} else await view.evaluate(`${HISTORY}.click()`)
		await until(view, `!!document.querySelector('dialog:modal.wide-dialog')`)
	}, 60_000)
}
