// Updating a site with an AI's answer, in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { SiteDetail } from 'shared/src/sites/types'
import { ADMIN, openView, serveApp, until } from './app'

const SITE: SiteDetail = {
	id: '01900000-0000-7000-8000-000000000001',
	version: 3,
	level: 'manage',
	name: 'Ziegelei',
	aliases: null,
	category: 'industry',
	lat: 49,
	lng: 12,
	condition: 'decayed',
	access: 'closed',
	accessNote: 'Loch im Zaun',
	heritage: null,
	usage: 'vacant',
	hazards: [],
	hazardNote: null,
	security: ['cameras'],
	checkedOn: null,
	built: 'um 1890',
	usedUntil: null,
	facts: [],
	timeline: [],
	summary: null,
	article: '## Bauwerk\n\n- Ringofen[^1]',
	unconfirmed: false,
	visibility: 'household',
	createdAt: new Date(0),
	updatedAt: new Date(0),
	photos: [],
	parts: [
		{
			id: 'p1',
			name: 'Ringofen',
			note: null,
			lat: 49,
			lng: 12,
			shape: null,
			access: 'guided',
			hazards: [],
		},
	],
	sources: [
		{
			id: 's1',
			number: 1,
			text: 'Chronik',
			url: 'https://example.org/chronik',
			entryId: null,
			pages: null,
			hasDocument: false,
			item: null,
		},
	],
	items: [],
}
const ARTICLE = '## Bauwerk\n\n- Ringofen[^1]\n- Schornstein 42 m[^2]'
const press = { number: 2, text: 'Zeitung', url: 'https://example.org/zeitung' }
const photo = { number: 3, text: 'Bild: Luftbild', url: 'https://example.org/bild' }
const ANSWER = `Hier ist das Ergebnis:\n\`\`\`json\n${JSON.stringify({
	condition: 'ruin',
	built: 'um 1890',
	usedUntil: 1986,
	hazards: [],
	security: 'none',
	access: 'free',
	accessNote: 'Offen',
	article: ARTICLE,
	sources: [press, photo],
	parts: [
		{ name: 'Ringofen', lat: 49, lng: 12 },
		{ name: 'Tongrube', lat: 49.001, lng: 12 },
	],
})}\n\`\`\``

test.each([
	{ width: 360, height: 800, phone: true },
	{ width: 1280, height: 900 },
])(
	'compares an answer with the entry and saves what is ticked (%o)',
	async (size) => {
		await using app = serveApp(ADMIN, { 'sites.get': SITE, 'sites.extend': { version: 4 } })
		await using view = await openView(size)
		const shot = async (name: string) => {
			if (!process.env.SHOTS) return
			await Bun.sleep(500)
			await Bun.write(
				`${process.env.SHOTS}/update-${size.width}-${name}.png`,
				await view.screenshot(),
			)
		}
		const answer = (text: string) =>
			view.evaluate(`(() => {
				const field = document.querySelector('#siteimport-json')
				field.value = ${JSON.stringify(text)}
				field.dispatchEvent(new InputEvent('input', { bubbles: true }))
				document.querySelector('.save-bar button[type="submit"]').click()
			})()`)
		const error = `document.querySelector('#siteimport-json-error')?.textContent`

		// From the site's page: a button, on phones an entry of the menu.
		await view.navigate(app.url(`/sites/${SITE.id}`))
		await until(view, `!!document.querySelector('.site-detail .page-header .row')`)
		await shot('0-site')
		if (size.phone) {
			await view.evaluate(
				`document.querySelector('.page-header button[aria-label="${messages.site_more}"]').click()`,
			)
			const entry = `[...document.querySelectorAll('[role=menuitem]')].find((e) => e.textContent.trim() === '${messages.siteupdate_open}')`
			await until(view, `!!${entry}`)
			await view.evaluate(`${entry}.click()`)
		} else
			await view.evaluate(
				`document.querySelector('.page-header a[aria-label="${messages.siteupdate_open}"]').click()`,
			)
		await until(view, `!!document.querySelector('#siteimport-json')`)

		// The prompt knows the entry, but not how to get in or its surveillance.
		await view.evaluate(`(() => {
			window.copied = ''
			Object.defineProperty(navigator, 'clipboard', {
				value: { writeText: async (t) => { window.copied = t } },
			})
			document.querySelector('.inline-fields .btn').click()
		})()`)
		await until(view, `!!window.copied`)
		const prompt = String(await view.evaluate(`window.copied`))
		expect(prompt).toContain('"condition": "decayed"')
		expect(prompt).toContain('fortlaufend ab 2')
		expect(prompt).toContain('- accessNote: ')
		for (const secret of ['cameras', 'Loch im Zaun', '"access', '"guided"'])
			expect(prompt).not.toContain(secret)

		await answer('')
		await until(view, `${error} === ${JSON.stringify(messages.siteimport_json_missing)}`)
		await answer('{"built":"um 1890"}')
		await until(view, `${error} === ${JSON.stringify(messages.siteupdate_nothing)}`)
		// A citation without a source, and a number that belongs to another one.
		await answer('{"article":"Neu[^7]"}')
		await until(view, `${error} === 'Quelle 7 fehlt.'`)
		await answer('{"sources":[{"number":1,"text":"Andere"}]}')
		await until(view, `!!${error}?.startsWith('Nummer 1 ')`)
		await shot('1-error')

		await answer(ANSWER)
		const rows = `[...document.querySelectorAll('.siteupdate-row .checkbox')].map((r) => r.textContent + (r.querySelector('input').disabled ? '*' : '')).join()`
		await until(view, `!!document.querySelector('.siteupdate-row')`)
		expect(await view.evaluate(rows)).toBe(
			'Zustand,Zugang,Hinweis zum Zugang,Genutzt bis,Artikel,Neue Quelle 2*,Neue Quelle 3,Neuer Teil: Tongrube',
		)
		expect(
			await view.evaluate(
				`document.documentElement.scrollWidth <= document.documentElement.clientWidth`,
			),
		).toBe(true)
		await shot('2-changes')

		// What would replace something the AI was not shown waits for a tick.
		expect(
			await view.evaluate(
				`[...document.querySelectorAll('.siteupdate-row input')].map((i) => +i.checked).join('')`,
			),
		).toBe('10011111')

		// Without the article its source is free to go, too.
		const tick = (n: number) =>
			view.evaluate(`document.querySelectorAll('.siteupdate-row input')[${n}].click()`)
		await tick(4)
		await until(view, `${rows}.includes('Neue Quelle 2,')`)
		await tick(4)
		await tick(3)
		await tick(6)
		await tick(1)
		await view.evaluate(`document.querySelector('.save-bar .btn-lg').click()`)
		await until(view, `location.pathname === '/sites/${SITE.id}'`)
		expect(app.calls.find((c) => c.name === 'sites.extend')?.input).toEqual({
			id: SITE.id,
			version: 3,
			condition: 'ruin',
			access: 'free',
			article: ARTICLE,
			sources: [press],
			parts: [{ name: 'Tongrube', lat: 49.001, lng: 12 }],
		})
	},
	60_000,
)
