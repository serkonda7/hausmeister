import { expect, test } from 'bun:test'
import { ADMIN, openView, serveApp, until } from './app'

const type = { id: 'beer', name: 'Bier', parentId: null, children: [], tracking: 'stock' }
for (const width of [320, 1280]) {
	test(`rating supports zero stars and optional details at ${width}px`, async () => {
		await using app = serveApp(ADMIN, {
			'itemTypes.list': [type],
			'itemTypes.get': {
				...type,
				effectiveFields: [{ key: 'taste', label: 'Geschmack', kind: 'rating' }],
			},
			'items.fieldSuggestions': {},
			'items.principals': { users: [] },
			'tags.list': [],
		})
		await using view = await openView({ width, height: 800, phone: width < 600 })
		await view.navigate(app.url('/items/new?type=beer'))
		await until(view, "!!document.querySelector('#new-attr-taste-0')")
		const selection = "document.querySelector('.rating-input input:checked')?.value ?? null"
		expect(await view.evaluate(selection)).toBeNull()
		await view.evaluate("document.querySelector('#new-attr-taste-0').click()")
		expect(await view.evaluate(selection)).toBe('0')
		await until(view, "!!document.querySelector('#new-attr-taste-comment')")
		await view.evaluate(`(()=>{for (const [id,value] of [['date','2026-03-01'],['comment','Malzig']]) {
			const el = document.getElementById('new-attr-taste-'+id)
			el.value = value
			el.dispatchEvent(new Event('input',{bubbles:true}))
		}})()`)
		await view.evaluate("document.querySelector('#new-attr-taste-4').click()")
		expect(
			await view.evaluate(
				`['date','comment'].map(id=>document.getElementById('new-attr-taste-'+id).value)`,
			),
		).toEqual(['2026-03-01', 'Malzig'])
		expect(await view.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true)
		expect(
			await view.evaluate(`['date','comment'].every(id => {
			const control = document.getElementById('new-attr-taste-'+id)
			const label = control.labels[0].getBoundingClientRect()
			const box = control.getBoundingClientRect()
			return label.right <= box.left && label.top < box.bottom && label.bottom > box.top
		})`),
		).toBe(true)
		await view.evaluate("document.querySelector('.rating-input button').click()")
		await until(view, "!document.querySelector('#new-attr-taste-comment')")
		expect(await view.evaluate(selection)).toBeNull()
	}, 60000)
}

for (const width of [320, 1280]) {
	test(`rate from item details at ${width}px`, async () => {
		const existing = width === 1280
		await using app = serveApp(ADMIN, {
			'items.get': {
				item: {
					id: 'pils',
					name: 'Pils',
					typeId: 'beer',
					version: 1,
					status: 'available',
					visibility: 'household',
					quantity: 1,
					level: 'edit',
					locationId: null,
					containerItemId: null,
					attributes: existing
						? {
								taste: [
									{ userId: ADMIN.id, score: 4, comment: 'Malzig' },
									{ userId: 'other', score: 3, comment: 'Herb' },
								],
							}
						: {},
				},
				type: {
					...type,
					effectiveFields: [{ key: 'taste', label: 'Geschmack', kind: 'rating' }],
				},
				path: [],
				tags: [],
				owner: { kind: 'household', id: null, name: 'Haushalt' },
				permissions: { canEdit: true, canUse: true },
				references: { users: { other: 'Anna' }, items: {} },
				hiddenReferences: {},
				contentsCount: 0,
			},
			'attachments.list': { attachments: [] },
			'loans.forItem': { open: [] },
			'transfers.forItem': null,
			'relations.list': { relations: [] },
			'items.update': { version: 2 },
			'items.principals': { users: [] },
			'itemTypes.list': [type],
		})
		await using view = await openView({ width, height: 800, phone: width < 600 })
		await view.navigate(app.url('/items/pils'))
		const list = "document.querySelector('.rating-list')"
		await until(view, `!!${list}`)
		if (existing) {
			expect(await view.evaluate(`${list}.innerText`)).toContain('3,5/5')
			expect(await view.evaluate(`${list}.innerText`)).toContain('Malzig')
			expect(await view.evaluate(`${list}.querySelector('details').open`)).toBe(false)
			await view.evaluate(`${list}.querySelector('summary').click()`)
			expect(await view.evaluate(`${list}.innerText`)).toContain('Herb')
		}
		await view.evaluate(`${list}.querySelector('button').click()`)
		await until(view, "!!document.querySelector('dialog:modal #rate-score-5')")
		await view.evaluate("document.querySelector('#rate-score-5').click()")
		await until(view, "!!document.querySelector('#rate-score-date')")
		expect(
			await view.evaluate(
				"document.querySelector('dialog:modal').scrollWidth <= document.querySelector('dialog:modal').clientWidth",
			),
		).toBe(true)
		await view.evaluate("document.querySelector('button[form=rate-item]').click()")
		await until(view, "!document.querySelector('dialog:modal')")
		expect(await view.evaluate('location.pathname')).toBe('/items/pils')
	}, 60000)
}
