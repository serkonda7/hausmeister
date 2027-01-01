import { expect, test } from 'bun:test'
import { ADMIN, openView, serveApp, until } from './app'

const entry = (id: string, title: string, year: number) => ({
	id,
	title,
	subtitle: null,
	author: null,
	year,
	url: null,
	item: null,
	document: null,
	sites: [],
	canEdit: true,
})

for (const width of [320, 1280]) {
	test(`changing and deleting a saved bibliography filter at ${width}px`, async () => {
		await using app = serveApp(ADMIN, {
			'bibliography.list': [
				entry('a', 'Burgen im Harz', 1990),
				entry('b', 'Alte Wege', 2010),
			],
			'savedFilters.list': [{ name: 'Alt', values: { year: '..2000' } }],
			'savedFilters.save': { ok: true },
			'savedFilters.delete': { ok: true },
		})
		await using view = await openView({ width, height: 800, phone: width < 600 })
		await view.navigate(app.url('/bibliography'))
		await until(view, `!!document.querySelector('.filter-table')`)
		await view.evaluate(`(() => {
			window.sent = []
			const original = window.fetch
			window.fetch = (input, init) => {
				const url = String(input?.url ?? input)
				if (/savedFilters\\.(save|delete)/.test(url)) window.sent.push(url.split('/').pop())
				return original(input, init)
			}
		})()`)
		const button = (text: string, root = '.filter-table-form') =>
			`[...document.querySelectorAll('${root} button')].find((b) => b.textContent.trim() === '${text}' && b.checkVisibility())`
		const trash = `document.querySelector('button[aria-label="Gespeicherten Filter löschen: Alt"]')`
		const saved = `document.querySelector('.filter-table-saved-field')`
		// An icon beside the picker, disabled until the filter changed.
		const save = `document.querySelector('button[aria-label="Änderungen speichern: Alt"]:not(:disabled)')`

		await view.evaluate(
			`[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.startsWith('Filter')).click()`,
		)
		await until(view, `!!${saved}?.checkVisibility()`)
		await view.evaluate(`${saved}.querySelector('input, button').focus()`)
		await view.evaluate(`${saved}.querySelector('input, button').click()`)
		const option = `[...document.querySelectorAll('[role=option]')].find((o) => o.checkVisibility() && o.textContent.includes('Alt'))`
		await until(view, `!!${option}`)
		await view.evaluate(`(() => {
			const option = ${option}
			for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
				option.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }))
		})()`)
		await until(view, `!!${trash}`)
		expect(await view.evaluate(`!!${save}`)).toBe(false)

		await view.evaluate(`(() => {
			const max = document.querySelectorAll('.filter-table-range input')[1]
			max.value = '1995'
			max.dispatchEvent(new Event('input', { bubbles: true }))
			max.dispatchEvent(new Event('change', { bubbles: true }))
		})()`)
		await until(view, `!!${save}`)
		expect(await view.evaluate(`${saved}.textContent`)).toContain('geändert')
		expect(await view.evaluate(`!!${button('Als neu speichern')}`)).toBe(true)
		expect(
			await view.evaluate(
				'document.documentElement.scrollWidth <= document.documentElement.clientWidth',
			),
		).toBe(true)
		await view.evaluate(`${save}.click()`)
		await until(view, `window.sent.some((u) => u.startsWith('savedFilters.save'))`)

		// Asked once, by the table itself.
		await until(view, `!!${trash}`)
		await view.evaluate(`${trash}.click()`)
		await until(view, `!!document.querySelector('dialog:modal')`)
		expect(await view.evaluate(`document.querySelector('dialog:modal').textContent`)).toContain(
			'Filter „Alt“ wirklich löschen?',
		)
		expect(await view.evaluate('window.sent.some((u) => u.includes("delete"))')).toBe(false)
		await view.evaluate(`${button('Löschen', 'dialog:modal')}.click()`)
		await until(view, `window.sent.some((u) => u.startsWith('savedFilters.delete'))`)
		await until(view, `!document.querySelector('dialog:modal')`)
	}, 60000)
}
