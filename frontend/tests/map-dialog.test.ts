// The pin dialog on the map in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { MapPinRow } from 'shared/src/map-pins/types'
import { RPC_PATH } from 'shared/src/rpc'
import { ADMIN, openView, serveApp, until } from './app'

const DIALOG = `document.querySelector('dialog.pin-dialog')`
const PIN: MapPinRow = {
	id: '01900000-0000-7000-8000-000000000001',
	name: 'Haus',
	icon: 'home',
	lat: 48,
	lng: 11,
	location: null,
	version: 1,
	updatedAt: new Date(0),
}
/** What the page and the dialog's fields show. */
const QUERIES = ['sites.list', 'mapPins.list', 'locations.list']

// A query read under Suspense takes the page out of the document while it refetches;
// the open dialog then comes back without being modal (src/lib/steady-data.ts).
test('the pin dialog stays modal while the data behind it reloads', async () => {
	await using app = serveApp(ADMIN, { 'mapPins.list': [PIN] })
	await using view = await openView({ width: 390, height: 844, phone: true })
	await view.navigate(app.url(`/map?site=${PIN.id}`))
	const edit = `.mappage-card button[aria-label="${messages.mappin_edit}"]`
	await until(view, `!!document.querySelector('${edit}')`)
	await view.click(edit)
	await until(view, `!!${DIALOG}?.matches(':modal')`)
	await view.evaluate(`document.querySelector('#pin-name').select()`)
	await view.type('Oma')

	const loads = (query: string) =>
		`performance.getEntriesByName(new URL('${RPC_PATH}/${query}', location.href).href).length`
	for (const query of QUERIES) await until(view, `${loads(query)} === 1`)

	// Back in the tab an hour later: everything is stale.
	await view.evaluate(`(() => {
		const now = Date.now
		Date.now = () => now() + 3_600_000
		document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
	})()`)
	for (const query of QUERIES) await until(view, `${loads(query)} === 2`)
	await Bun.sleep(300)

	expect(await view.evaluate(`${DIALOG}.matches(':modal')`)).toBe(true)
	expect(await view.evaluate(`${DIALOG}.getBoundingClientRect().top`)).toBe(0)
	expect(await view.evaluate(`document.querySelector('#pin-name').value`)).toBe('Oma')
}, 60_000)
