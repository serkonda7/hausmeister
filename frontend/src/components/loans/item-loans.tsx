// The loan section of the item page: who has it, open requests, and "Ausleihen" (use: hand it out now) or "Ausleihe anfragen" (view: ask the owner).
// Reads itemLoansQuery; the loader warms it.
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import type { SessionUser } from 'backend/src/auth/rpc'
import { formatNumber, parseDecimalDe } from 'shared/src/format'
import type { ItemDetail } from 'shared/src/items/types'
import type { BorrowerInput } from 'shared/src/loans/inputs'
import type { ItemLoans } from 'shared/src/loans/types'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, Show } from 'solid-js'
import { NoteField } from '~/components/items/note-field'
import { useItemWrite } from '~/components/items/use-item-write'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { iconOf } from '~/components/ui/icons'
import { inputClass } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { principalsQuery } from '~/lib/items/queries'
import { contactsQuery, itemLoansQuery } from '~/lib/loans/queries'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { steadyData } from '~/lib/steady-data'
import { DueField, LoanCard } from './loan-actions'

export function ItemLoansSection(props: { detail: ItemDetail; user: SessionUser }) {
	const q = useQuery(() => itemLoansQuery(props.detail.item.id))
	const loans = steadyData(q)
	const it = () => props.detail.item
	const stock = () => loans()?.tracking === 'stock'
	return (
		<Show when={loans()}>
			{(l) => (
				<Show when={l().open.length || l().canCheckout || l().canRequest}>
					<section class="page-section" aria-labelledby="item-loans">
						<div class="cluster">
							<h2 id="item-loans" class="push-left section-title">
								{m.loans_section()}
							</h2>
							<LoanStartActions detail={props.detail} loans={l()} user={props.user} />
						</div>
						<Show when={stock()}>
							<p class="hint" data-testid="loan-available">
								{m.loans_available({
									n: formatNumber(l().available, 3),
									unit: it().unit ?? '',
								})}
							</p>
						</Show>
						<Show
							when={l().open.length}
							fallback={<p class="hint">{m.loans_none_open()}</p>}
						>
							<ul class="stack">
								<For each={l().open}>
									{(loan) => (
										<LoanCard
											loan={loan}
											itemName={it().name}
											stock={stock()}
											unit={it().unit}
										/>
									)}
								</For>
							</ul>
						</Show>
					</section>
				</Show>
			)}
		</Show>
	)
}

export function LoanStartActions(props: {
	detail: ItemDetail
	loans: ItemLoans
	user: SessionUser
	showUnavailable?: boolean
}) {
	return (
		<>
			<Show when={props.loans.canCheckout && props.loans.available > 0}>
				<CheckoutDialog detail={props.detail} loans={props.loans} user={props.user} />
			</Show>
			<Show when={!props.loans.canCheckout && props.loans.canRequest}>
				<RequestDialog detail={props.detail} loans={props.loans} />
			</Show>
			<Show
				when={
					props.showUnavailable &&
					(props.loans.canCheckout ? props.loans.available <= 0 : !props.loans.canRequest)
				}
			>
				<p class="hint">{m.loans_unavailable()}</p>
			</Show>
		</>
	)
}

/** What checking out and requesting have in common: amount (stock items), due date and note. */
function useLoanTerms(stock: () => boolean, max: () => number) {
	const [due, setDue] = createSignal('')
	const [qty, setQty] = createSignal('1')
	const [note, setNote] = createSignal('')
	const [qtyError, setQtyError] = createSignal<string>()
	return {
		stock,
		max,
		due,
		setDue,
		qty,
		setQty,
		note,
		setNote,
		qtyError,
		changed: () => qty() !== '1' || !!note() || !!due(),
		reset() {
			setDue('')
			setQty('1')
			setNote('')
			setQtyError(undefined)
		},
		/** The input for the server, or undefined (with the error shown) for a bad amount. */
		read() {
			const n = stock() ? parseDecimalDe(qty()) : undefined
			const bad = n === null || (n !== undefined && (n <= 0 || n > max()))
			setQtyError(bad ? m.loans_error_quantity() : undefined)
			if (bad) return undefined
			return {
				...(n !== undefined ? { quantity: n } : {}),
				dueOn: due() || null,
				note: note().trim() || null,
			}
		},
	}
}

function LoanTermsFields(props: {
	idPrefix: string
	terms: ReturnType<typeof useLoanTerms>
	unit: string | null
	dueLabel?: string
	noteLabel: string
}) {
	const t = props.terms
	const qtyId = () => `${props.idPrefix}-qty`
	return (
		<>
			<Show when={t.stock()}>
				<div class="stack">
					<label for={qtyId()} class="label-text">
						{m.loans_quantity()}
						<Show when={props.unit}> ({props.unit})</Show>
					</label>
					<input
						id={qtyId()}
						class={inputClass}
						inputmode="decimal"
						autocomplete="off"
						value={t.qty()}
						onInput={(e) => t.setQty(e.currentTarget.value)}
						aria-invalid={t.qtyError() ? true : undefined}
						aria-describedby={`${qtyId()}-hint`}
					/>
					<p id={`${qtyId()}-hint`} class={t.qtyError() ? 'error-text' : 'hint'}>
						{t.qtyError() ?? m.loans_quantity_max({ n: formatNumber(t.max(), 3) })}
					</p>
				</div>
			</Show>
			<DueField
				id={`${props.idPrefix}-due`}
				value={t.due()}
				onInput={t.setDue}
				label={props.dueLabel}
			/>
			<NoteField
				id={`${props.idPrefix}-note`}
				label={props.noteLabel}
				value={t.note()}
				onInput={t.setNote}
			/>
		</>
	)
}

function CheckoutDialog(props: { detail: ItemDetail; loans: ItemLoans; user: SessionUser }) {
	const { write, busy } = useItemWrite({ inbox: true })
	const [saving, setSaving] = createSignal(false)
	const terms = useLoanTerms(
		() => props.loans.tracking === 'stock',
		() => props.loans.available,
	)
	const [open, setOpen] = createSignal(false)
	const [who, setWho] = createSignal<'me' | 'user' | 'contact'>('me')
	const [userId, setUserId] = createSignal('')
	const [contactId, setContactId] = createSignal('')
	const [newContact, setNewContact] = createSignal('')
	const discard = useUnsavedChanges(() => open() && (who() !== 'me' || terms.changed()))
	const requestClose = () => discard(() => setOpen(false))
	const [error, setError] = createSignal<string>()
	const others = () => props.loans.canLendToOthers
	const people = useQuery(() => ({ ...principalsQuery(), enabled: open() && others() }))
	const principals = steadyData(people)
	const contacts = useQuery(() => ({ ...contactsQuery(), enabled: open() && others() }))
	const contactList = steadyData(contacts)

	function reset() {
		setWho('me')
		setUserId('')
		setContactId('')
		setNewContact('')
		terms.reset()
		setError(undefined)
	}

	async function borrower(): Promise<BorrowerInput | undefined | null> {
		if (who() === 'me') return undefined
		if (who() === 'user') return userId() ? { kind: 'user', id: userId() } : null
		if (contactId() && contactId() !== 'new') return { kind: 'contact', id: contactId() }
		const name = newContact().trim()
		if (!name) return null
		const c = await runAction(() => rpc.contacts.create({ name }))
		if (!c) return null
		setContactId(c.id)
		return { kind: 'contact', id: c.id }
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault()
		const input = terms.read()
		setError(undefined)
		if (!input) return
		setSaving(true)
		const b = await borrower()
		setSaving(false)
		if (b === null) return setError(m.loans_error_pick_borrower())
		const it = props.detail.item
		const r = await write(
			() =>
				rpc.loans.checkout({
					itemId: it.id,
					...(b ? { borrower: b } : {}),
					...input,
				}),
			{ success: m.loans_lent_toast({ name: it.name }) },
		)
		if (r) setOpen(false)
	}

	return (
		<>
			<Button
				onClick={() => {
					reset()
					setOpen(true)
				}}
			>
				{m.loans_action_checkout()}
			</Button>
			<Modal
				open={open()}
				onClose={requestClose}
				title={m.loans_checkout_title({ name: props.detail.item.name })}
				footer={
					<DialogActions onCancel={requestClose}>
						<Button type="submit" form="checkout-form" disabled={saving() || busy()}>
							{m.loans_action_checkout_confirm()}
						</Button>
					</DialogActions>
				}
			>
				<form id="checkout-form" class="stack gap-4" noValidate onSubmit={submit}>
					<Show when={others()}>
						<div class="stack">
							<span id="checkout-who" class="label-text">
								{m.loans_borrower()}
							</span>
							<SegmentedControl
								labelledBy="checkout-who"
								layout="grid"
								options={[
									{ value: 'me', label: m.loans_borrower_me() },
									{ value: 'user', label: m.loans_borrower_user() },
									{ value: 'contact', label: m.loans_borrower_contact() },
								]}
								value={who()}
								onChange={setWho}
							/>
						</div>
						<Show when={who() === 'user'}>
							<div class="stack">
								<label for="checkout-user" class="label-text">
									{m.loans_which_person()}
								</label>
								<Combobox
									id="checkout-user"
									value={userId()}
									options={(principals()?.users ?? [])
										.filter((u) => u.id !== props.user.id)
										.map((u) => ({ value: u.id, label: u.displayName }))}
									placeholder={m.loans_pick_person()}
									onChange={setUserId}
								/>
							</div>
						</Show>
						<Show when={who() === 'contact'}>
							<div class="stack">
								<label for="checkout-contact" class="label-text">
									{m.loans_which_contact()}
								</label>
								<Combobox
									id="checkout-contact"
									value={contactId()}
									options={[
										...(contactList() ?? []).map((c) => ({
											value: c.id,
											label: c.name,
										})),
										{
											value: 'new',
											label: m.loans_new_contact(),
											icon: iconOf('plus'),
										},
									]}
									placeholder={m.loans_pick_contact()}
									onChange={setContactId}
									onAdd={(name) => {
										setContactId('new')
										setNewContact(name)
									}}
									addLabel={m.loans_new_contact()}
								/>
								<Show
									when={
										contactId() === 'new' || (contactList()?.length ?? 0) === 0
									}
								>
									<label for="checkout-new-contact" class="label-text">
										{m.contacts_field_name()}
									</label>
									<input
										id="checkout-new-contact"
										class={inputClass}
										maxLength={100}
										autocomplete="off"
										value={newContact()}
										onInput={(e) => {
											setNewContact(e.currentTarget.value)
											setContactId('new')
										}}
									/>
								</Show>
							</div>
						</Show>
					</Show>
					<LoanTermsFields
						idPrefix="checkout"
						terms={terms}
						unit={props.detail.item.unit}
						noteLabel={m.loans_note()}
					/>
					<Show when={error()}>
						<p role="alert" class="error-text">
							{error()}
						</p>
					</Show>
				</form>
			</Modal>
		</>
	)
}

function RequestDialog(props: { detail: ItemDetail; loans: ItemLoans }) {
	const { write, busy } = useItemWrite()
	const terms = useLoanTerms(
		() => props.loans.tracking === 'stock',
		() => props.detail.item.quantity,
	)
	const [open, setOpen] = createSignal(false)
	const discard = useUnsavedChanges(() => open() && terms.changed())
	const requestClose = () => discard(() => setOpen(false))

	async function submit(e: SubmitEvent) {
		e.preventDefault()
		const input = terms.read()
		if (!input) return
		const r = await write(
			() =>
				rpc.loans.request({
					itemId: props.detail.item.id,
					...input,
				}),
			{ success: m.loans_requested_toast() },
		)
		if (r) setOpen(false)
	}

	return (
		<>
			<Button
				onClick={() => {
					terms.reset()
					setOpen(true)
				}}
			>
				{m.loans_action_request()}
			</Button>
			<Modal
				open={open()}
				onClose={requestClose}
				title={m.loans_request_title({ name: props.detail.item.name })}
				footer={
					<DialogActions onCancel={requestClose}>
						<Button type="submit" form="request-form" disabled={busy()}>
							{m.loans_action_request_confirm()}
						</Button>
					</DialogActions>
				}
			>
				<form id="request-form" class="stack gap-4" noValidate onSubmit={submit}>
					<LoanTermsFields
						idPrefix="request"
						terms={terms}
						unit={props.detail.item.unit}
						dueLabel={m.loans_due_until()}
						noteLabel={m.loans_request_note()}
					/>
				</form>
			</Modal>
		</>
	)
}
