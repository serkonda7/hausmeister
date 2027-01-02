import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

const site = {
	id: 'tower',
	name: 'Wasserturm',
	level: 'view',
	category: 'building',
	lat: 49,
	lng: 12,
	updatedAt: new Date(0),
	visibility: 'household',
	facts: [],
	hazards: [],
	security: [],
	items: [],
	parts: [],
	article: 'Turm [^1]',
	timeline: [{ date: '1910', text: 'Eröffnung [^10]' }],
	sources: [1, 2, 10].map((number) => ({ id: String(number), number, text: String(number) })),
	photos: ['A', null, 'A'].map((group, i) => ({ id: String(i), group })),
}

for (const shared of [false, true]) {
	test(`grouped photos on the ${shared ? 'public' : 'signed-in'} site page`, async () => {
		await using app = serveApp(ADMIN, {
			'sites.get': site,
			'shares.open': {
				state: 'open',
				content: { ...site, kind: 'site', expiresAt: new Date() },
			},
		})
		await using view = await openView({
			width: shared ? 360 : 1280,
			height: 800,
			phone: shared,
		})
		await view.navigate(app.url(shared ? '/share/test' : '/sites/tower'))
		await until(view, "!!document.querySelector('.photo-strip-actions button')")
		if (!shared) {
			expect(
				await view.evaluate(
					"[...document.querySelectorAll('.source-actions button')].map(b => b.closest('li').id).join()",
				),
			).toBe('source-1,source-10')
		}

		const alt = (n: number) =>
			messages.attachments_photo_alt.replace('{n}', String(n)).replace('{total}', '3')
		const labels =
			"[...document.querySelectorAll('.photo-tile img')].map(img => img.alt).join()"
		expect(await view.evaluate(labels)).toBe([alt(3), alt(2)].join())
		await view.evaluate("document.querySelector('.photo-strip-actions button').click()")
		expect(await view.evaluate(labels)).toBe([alt(1), alt(2), alt(3)].join())
		await view.evaluate("document.querySelectorAll('.photo-tile')[1].click()")
		await until(view, "!!document.querySelector('.photo-viewer img')")
		const current = "document.querySelector('.photo-viewer img').alt"
		expect(await view.evaluate(current)).toBe(alt(2))
		await view.evaluate(
			`document.querySelector('.photo-viewer [aria-label="${messages.attachments_next}"]').click()`,
		)
		expect(await view.evaluate(current)).toBe(alt(3))
	}, 60_000)
}
