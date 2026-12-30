import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { LoanListRow } from 'shared/src/loans/types'
import { ADMIN, openView, serveApp, until } from './app'

const loan: LoanListRow = {
	id: 'loan',
	itemId: 'item',
	item: { id: 'item', name: 'Bohrmaschine', shortCode: null, typeIcon: null, visible: true },
	status: 'approved',
	quantity: 1,
	dueOn: null,
	overdue: false,
	note: null,
	borrower: { kind: 'user', id: 'guest', name: 'Max' },
	mine: false,
	requestedBy: null,
	createdAt: new Date(0),
	outAt: null,
	actions: {
		approve: false,
		decline: true,
		handOver: true,
		return: false,
		cancel: false,
		changeDue: true,
	},
}

test('loan handover stays visible and declining from the menu still asks first', async () => {
	const single = {
		...loan,
		id: 'second',
		actions: { ...loan.actions, changeDue: false, handOver: false },
	}
	await using app = serveApp(ADMIN, {
		'loans.overview': { mine: [], requests: [loan, single], lentOut: [] },
	})
	await using view = await openView({ width: 360, height: 800, phone: true })
	await view.navigate(app.url('/loans'))
	const rows = `document.querySelectorAll('[data-testid="loan"]')`
	await until(view, `${rows}.length === 2`)
	expect(await view.evaluate(`${rows}[0].innerText`)).toContain(messages.loans_action_hand_over)
	expect(await view.evaluate(`${rows}[1].innerText`)).toContain(messages.loans_action_decline)
	expect(await view.evaluate(`!!${rows}[1].querySelector('[aria-haspopup="menu"]')`)).toBe(false)
	await view.evaluate(`${rows}[0].querySelector('[aria-haspopup="menu"]').click()`)
	await until(view, `!!document.querySelector('[role="menuitem"]')`)
	await view.evaluate(
		`[...document.querySelectorAll('[role="menuitem"]')].find(e=>e.textContent.trim()==='${messages.loans_action_decline}').click()`,
	)
	await until(view, `!!document.querySelector('dialog:modal')`)
	expect(await view.evaluate(`document.querySelector('dialog:modal').innerText`)).toContain(
		loan.borrower.name,
	)
}, 60000)
