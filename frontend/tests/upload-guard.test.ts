// Cancelling the item forms and leaving with files that are not uploaded yet (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

const type = { id: 'tool', name: 'Werkzeug', parentId: null, children: [] }
const garage = {
	id: 'garage',
	name: 'Garage',
	parentId: null,
	children: [],
	path: [],
	photos: [],
	canEdit: true,
}
const data = {
	'itemTypes.list': [type],
	'itemTypes.get': { ...type, effectiveFields: [] },
	'items.fieldSuggestions': {},
	'items.create': { id: 'new-item' },
	'items.principals': { users: [] },
	'tags.list': [],
}

const saw = {
	item: {
		id: 'saw',
		name: 'Säge',
		typeId: 'tool',
		version: 1,
		status: 'available',
		visibility: 'household',
		quantity: 1,
		attributes: {},
		locationId: null,
		containerItemId: null,
		level: 'manage',
	},
	type: { ...type, tracking: 'single', archived: false, effectiveFields: [] },
	path: [],
	tags: [],
	owner: { kind: 'household', id: null, name: 'Haushalt' },
	permissions: { canEdit: true, canUse: true },
	references: { users: {}, items: {} },
	hiddenReferences: {},
	contentsCount: 0,
}

const button = (text: string) =>
	`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)})`
const linkOf = (text: string) => button(text).replace(`'button'`, `'main a'`)
const DIALOG = `document.querySelector('dialog[open][role="alertdialog"]')`
const answer = (text: string) =>
	`[...${DIALOG}.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)}).click()`
const at = (path: string) => `location.pathname === '${path}'`
// Dispatched by hand: a real unload would stop the test at the browser's own question.
const UNLOAD_BLOCKED = `!window.dispatchEvent(new Event('beforeunload', { cancelable: true }))`

/** Uploads wait in window.uploads until the test ends them. */
const HOLD_UPLOADS = `(() => {
	window.uploads = []
	window.XMLHttpRequest = class {
		upload = {}
		open() {}
		send() { window.uploads.push(this) }
		end(status, response) { this.status = status; this.response = response; this.onload() }
	}
})()`
const pick = (selector: string, count: number) => `(() => {
	const input = document.querySelector('${selector}')
	const files = new DataTransfer()
	for (let i = 0; i < ${count}; i++) files.items.add(new File(['x'], i + '.png', { type: 'image/png' }))
	input.files = files.files
	input.dispatchEvent(new Event('change', { bubbles: true }))
})()`

async function saveWithPhotos(view: Bun.WebView, url: string, count: number) {
	await view.navigate(url)
	await until(
		view,
		`!!document.querySelector('#new-name') && !!document.querySelector('#new-type')`,
	)
	await view.evaluate(HOLD_UPLOADS)
	await view.evaluate(pick('[data-testid="photo-input"]', count))
	await view.evaluate(`document.querySelector('#new-name').focus()`)
	await view.type('Säge')
	await view.evaluate(`document.querySelector('.save-bar button[type="submit"]').click()`)
	await until(view, `window.uploads.length === 1`)
}

test('cancel on a new item goes back, or to where the item was meant to go', async () => {
	await using app = serveApp(ADMIN, data)
	await using view = await openView({ width: 390, height: 844, phone: true })
	for (const [search, path] of [
		['', '/items'],
		['?loc=garage', '/locations/garage'],
		['?container=box', '/items/box'],
	] as const) {
		// A new document entry: nothing in the app to go back to.
		await view.navigate(app.url(`/items/new${search}`))
		await until(view, `!!${button(messages.common_cancel)}`)
		await view.evaluate(`${button(messages.common_cancel)}.click()`)
		await until(view, at(path))
	}

	await view.navigate(app.url('/items?loc=garage'))
	const add = `document.querySelector('main a[href^="/items/new"]')`
	await until(view, `!!${add}`)
	await view.evaluate(`${add}.click()`)
	await until(view, `${at('/items/new')} && !!${button(messages.common_cancel)}`)
	await view.evaluate(`${button(messages.common_cancel)}.click()`)
	await until(view, at('/items'))
	expect(await view.evaluate(`new URLSearchParams(location.search).get('loc')`)).toBe('garage')
}, 60_000)

test('photos of a saved item ask once before leaving, until they are uploaded', async () => {
	await using app = serveApp(ADMIN, data)
	await using view = await openView({ width: 1200, height: 800 })
	await saveWithPhotos(view, app.url('/items/new?type=tool'), 2)
	expect(await view.evaluate(UNLOAD_BLOCKED)).toBe(true)

	const cancel = `${button(messages.common_cancel)}.click()`
	await view.evaluate(cancel)
	await until(view, `!!${DIALOG}`)
	expect(await view.evaluate(`${DIALOG}.textContent`)).toContain(
		messages.hm_upload_leave_question,
	)
	await view.evaluate(answer(messages.common_cancel))
	await until(view, `!${DIALOG}`)
	expect(await view.evaluate(`location.pathname`)).toBe('/items/new')

	// A failure keeps the photos, and the question.
	await view.evaluate(`window.uploads[0].end(500, null)`)
	await until(view, `!!${linkOf(messages.item_new_continue_without_photo)}`)
	expect(await view.evaluate(UNLOAD_BLOCKED)).toBe(true)
	await view.evaluate(`${button(messages.attachments_retry)}.click()`)
	await until(view, `window.uploads.length === 2`)
	await view.evaluate(`window.uploads[1].end(201, { attachment: { id: 'a' } })`)
	await until(view, `window.uploads.length === 3`)
	expect(await view.evaluate(UNLOAD_BLOCKED)).toBe(true)
	await view.evaluate(`window.uploads[2].end(201, { attachment: { id: 'b' } })`)
	await until(view, at('/items/new-item'))
	expect(await view.evaluate(`!!${DIALOG}`)).toBe(false)
	expect(await view.evaluate(UNLOAD_BLOCKED)).toBe(false)
}, 60_000)

test('continuing without the photos does not ask', async () => {
	await using app = serveApp(ADMIN, data)
	await using view = await openView({ width: 1200, height: 800 })
	await saveWithPhotos(view, app.url('/items/new?type=tool'), 1)
	await view.evaluate(`window.uploads[0].end(500, null)`)
	const go = linkOf(messages.item_new_continue_without_photo)
	await until(view, `!!${go}`)
	await view.evaluate(`${go}.click()`)
	await until(view, at('/items/new-item'))
	expect(await view.evaluate(`!!${DIALOG}`)).toBe(false)
}, 60_000)

test('the upload queue of a location asks while files are missing', async () => {
	await using app = serveApp(ADMIN, {
		...data,
		'locations.list': [garage],
		'locations.get': garage,
	})
	await using view = await openView({ width: 1200, height: 800 })
	await view.navigate(app.url('/locations/garage'))
	const input = '[data-testid="attachment-file-input"]'
	await until(view, `!!document.querySelector('${input}')`)
	await view.evaluate(HOLD_UPLOADS)
	expect(await view.evaluate(UNLOAD_BLOCKED)).toBe(false)
	await view.evaluate(pick(input, 3))
	await until(view, `window.uploads.length === 2`)
	expect(await view.evaluate(UNLOAD_BLOCKED)).toBe(true)

	const leave = `document.querySelector('a[href="/items"], a[href^="/items?"]').click()`
	await view.evaluate(leave)
	await until(view, `!!${DIALOG}`)
	await view.evaluate(answer(messages.hm_upload_leave))
	await until(view, at('/items'))
	// The file still waiting is not sent any more.
	await view.evaluate(`window.uploads[0].end(201, { photo: { id: 'p' } })`)
	await Bun.sleep(200)
	expect(await view.evaluate(`window.uploads.length`)).toBe(2)
	expect(await view.evaluate(UNLOAD_BLOCKED)).toBe(false)
}, 60_000)

test('both cancel buttons of the edit form go back, or to the item', async () => {
	await using app = serveApp(ADMIN, { ...data, 'items.get': saw })
	await using view = await openView({ width: 1200, height: 800 })
	const cancels = `[...document.querySelectorAll('main button')].filter((b) => b.textContent.trim() === '${messages.common_cancel}')`
	for (const index of [0, 1]) {
		await view.navigate(app.url('/items/saw/edit'))
		await until(view, `${cancels}.length === 2`)
		await view.evaluate(`${cancels}[${index}].click()`)
		await until(view, at('/items/saw'))

		// Opened from another page of the app: back there, with its search.
		await view.navigate(app.url('/items?loc=garage'))
		await until(view, `!!document.querySelector('main a[href^="/items/new"]')`)
		await view.evaluate(
			`history.pushState({ __TSR_index: 1, key: 'e', __TSR_key: 'e' }, '', '/items/saw/edit')`,
		)
		await until(view, `${cancels}.length === 2`)
		await view.evaluate(`${cancels}[${index}].click()`)
		await until(view, `${at('/items')} && location.search.includes('garage')`)
	}
}, 60_000)

test('an upload that ends while the question is open answers it', async () => {
	await using app = serveApp(ADMIN, {
		...data,
		'locations.list': [garage],
		'locations.get': garage,
	})
	await using view = await openView({ width: 1200, height: 800 })
	await view.navigate(app.url('/locations/garage'))
	const input = '[data-testid="attachment-file-input"]'
	await until(view, `!!document.querySelector('${input}')`)
	await view.evaluate(HOLD_UPLOADS)
	await view.evaluate(pick(input, 1))
	await until(view, `window.uploads.length === 1`)
	await view.evaluate(`document.querySelector('a[href="/items"], a[href^="/items?"]').click()`)
	await until(view, `!!${DIALOG}`)
	await view.evaluate(`window.uploads[0].end(201, { photo: { id: 'p' } })`)
	await until(view, `${at('/items')} && !${DIALOG}`)
}, 60_000)
