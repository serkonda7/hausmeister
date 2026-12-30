// The page for a new pin in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

test('a new pin needs a name, keeps the picked spot and leads to the map', async () => {
	await using app = serveApp(ADMIN, { 'mapPins.create': { id: 'new-pin' } })
	await using view = await openView({ width: 390, height: 844, phone: true })
	await view.navigate(app.url('/map/pin?lat=48.5&lng=11.5'))
	await until(view, `!!document.querySelector('#pin-name')`)
	expect(await view.evaluate(`document.querySelector('#pin-position').value`)).toContain('48.5')

	const save = `document.querySelector('.save-bar button[type="submit"]').click()`
	await view.evaluate(save)
	await until(view, `!!document.querySelector('#pin-name-error')`)
	expect(await view.evaluate(`document.querySelector('#pin-name-error').textContent`)).toBe(
		messages.siteform_name_required,
	)
	expect(await view.evaluate(`document.activeElement.id`)).toBe('pin-name')

	await view.type('Oma')
	await until(view, `!document.querySelector('#pin-name-error')`)
	await view.evaluate(save)
	// Without a question about unsaved changes.
	await until(view, `location.pathname === '/map'`)
	expect(await view.evaluate(`new URLSearchParams(location.search).get('site')`)).toBe('new-pin')
}, 60_000)
