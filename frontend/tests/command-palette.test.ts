// The Ctrl+K command palette in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import type { SessionUser } from 'backend/src/auth/rpc'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

const type = { id: 'tool', name: 'Werkzeug', parentId: null, children: [] }
const drill = { id: 'drill', name: 'Bohrmaschine', typeName: type.name, locationName: 'Garage' }
const data = {
	'itemTypes.list': [type],
	'locations.list': [
		{ id: 'garage', name: 'Garage', kind: 'room', parentId: null, children: [] },
	],
	'tags.list': [],
	'sites.search': [],
}

const OPEN = `!!document.querySelector('dialog.command-palette[open]')`
const FOCUSED = `document.activeElement?.matches('.command-palette-input')`
const ACTIVE = `document.querySelector('.command-palette-option[aria-selected="true"]')?.textContent`
const OPTIONS = `[...document.querySelectorAll('.command-palette-option')].map(o => o.textContent)`

const toggle = (view: Bun.WebView) => view.press('k', { modifiers: ['Control'] })

/** Opens the palette on `/scan`, a page that loads no data of its own. */
async function openPalette(view: Bun.WebView, url: string) {
	await view.navigate(url)
	await until(view, `!!document.querySelector('.palette-trigger')`)
	await toggle(view)
	await until(view, `${OPEN} && ${FOCUSED}`)
}

test('Ctrl+K toggles the palette, and a page name with Enter opens the page', async () => {
	await using app = serveApp(ADMIN, data)
	await using view = await openView({ width: 1280, height: 800 })
	await openPalette(view, app.url('/scan'))
	await toggle(view)
	await until(view, `!${OPEN}`)
	await toggle(view)
	await until(view, `${OPEN} && ${FOCUSED}`)
	await view.type(messages.nav_locations.toLowerCase())
	await until(view, `${ACTIVE}?.startsWith('${messages.nav_locations}')`)
	await view.press('Enter')
	await until(view, `location.pathname === '/locations' && !${OPEN}`)
}, 60_000)

test('Enter on an item hit opens the item', async () => {
	await using app = serveApp(ADMIN, {
		...data,
		'search.items': { items: [drill], total: 1, nextCursor: null },
	})
	await using view = await openView({ width: 1280, height: 800 })
	await openPalette(view, app.url('/scan'))
	await view.type('bohr')
	await until(view, `${ACTIVE}?.startsWith('${drill.name}')`)
	await view.press('Enter')
	await until(view, `location.pathname === '/items/${drill.id}' && !${OPEN}`)
}, 60_000)

test('Tab completes a filter and Enter opens the filtered list', async () => {
	await using app = serveApp(ADMIN, data)
	await using view = await openView({ width: 1280, height: 800 })
	await openPalette(view, app.url('/scan'))
	await view.type('werkz')
	await until(
		view,
		`document.querySelector('.command-palette-completion')?.textContent === 'werkzeug'`,
	)
	await view.press('Tab')
	expect(await view.evaluate(`document.querySelector('.command-palette-input').value`)).toBe(
		'werkzeug',
	)
	expect(await view.evaluate(FOCUSED)).toBe(true)
	await view.press('Enter')
	await until(view, `location.pathname === '/items' && !${OPEN}`)
	expect(await view.evaluate('Object.fromEntries(new URLSearchParams(location.search))')).toEqual(
		{
			type: type.id,
		},
	)
}, 60_000)

test('without the map right there are no Spürnase entries', async () => {
	const member: SessionUser = {
		...ADMIN,
		admin: false,
		rights: { ...ADMIN.rights, map: 'none' },
	}
	await using app = serveApp(member, data)
	await using view = await openView({ width: 1280, height: 800 })
	await openPalette(view, app.url('/scan'))
	const spurnase = [
		messages.nav_map,
		messages.nav_sites,
		messages.nav_bibliography,
		messages.area_spurnase,
	]
	const shown = async () => ((await view.evaluate(OPTIONS)) as string[]).join('\n')
	for (const query of [messages.nav_map, messages.nav_bibliography]) {
		await view.evaluate(`document.querySelector('.command-palette-input').select()`)
		await view.type(query)
		const nothing = messages.palette_no_match.replace('{q}', query)
		await until(
			view,
			`document.querySelector('.command-palette-status')?.textContent === '${nothing}'`,
		)
		// Only the search for the typed words itself names them.
		const others = (await shown()).split('\n').filter((o) => !o.includes(`„${query}“`))
		for (const name of spurnase) expect(others.join('\n')).not.toContain(name)
		expect(await view.evaluate(`!!document.querySelector('[role="alert"]')`)).toBe(false)
	}
}, 60_000)

test('a guest finds the items shared with them', async () => {
	const guest: SessionUser = {
		...ADMIN,
		admin: false,
		rights: { ...ADMIN.rights, items: 'none', map: 'none' },
	}
	await using app = serveApp(guest, {
		...data,
		'search.items': { items: [drill], total: 1, nextCursor: null },
	})
	await using view = await openView({ width: 1280, height: 800 })
	await openPalette(view, app.url('/scan'))
	await view.type('bohr')
	await until(view, `${ACTIVE}?.startsWith('${drill.name}')`)
}, 60_000)

test('on a phone the top-bar button opens it, and Escape returns the focus', async () => {
	await using app = serveApp(ADMIN, data)
	await using view = await openView({ width: 390, height: 844, phone: true })
	await view.navigate(app.url('/scan'))
	await until(view, `!!document.querySelector('.palette-trigger')`)
	const fits = `document.documentElement.scrollWidth <= document.documentElement.clientWidth`
	expect(await view.evaluate(fits)).toBe(true)
	await view.click('.palette-trigger')
	await until(view, `${OPEN} && ${FOCUSED}`)
	await view.type('gar')
	await until(view, `${OPTIONS}.some(o => o.startsWith('Garage'))`)
	expect(await view.evaluate(fits)).toBe(true)
	// The backdrop stays reachable below the dialog, which closes it without a keyboard.
	expect(
		await view.evaluate(
			`document.querySelector('dialog.command-palette').getBoundingClientRect().bottom < innerHeight - 100`,
		),
	).toBe(true)
	await view.press('Escape')
	await until(view, `!${OPEN}`)
	expect(await view.evaluate(`document.activeElement.matches('.palette-trigger')`)).toBe(true)
	await view.click('.palette-trigger')
	await until(view, OPEN)
	await view.click(195, 820)
	await until(view, `!${OPEN}`)
}, 60_000)
