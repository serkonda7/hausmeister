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
import { useItemWrite } from '~/components/items/use-item-write'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { iconOf } from '~/components/ui/icons'
import { inputClass } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { Textarea } from '~/components/ui/textarea'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { principalsQuery } from '~/lib/items/queries'
import { contactsQuery, itemLoansQuery } from '~/lib/loans/queries'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { DueField, LoanCard, useLoanWrite } from './loan-actions'

export function ItemLoansSection(props: { detail: ItemDetail; user: SessionUser }) {
	const q = useQuery(() => itemLoansQuery(props.detail.item.id))
	const it = () => props.detail.item
	const stock = () => q.data?.tracking === 'stock'
	return (
		<Show when={q.data}>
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

function QuantityField(props: {
	id: string
	value: string
	onInput: (v: string) => void
	max: number
	unit: string | null
	error?: string
}) {
	return (
		<div class="stack">
			<label for={props.id} class="label-text">
				{m.loans_quantity()}
				<Show when={props.unit}> ({props.unit})</Show>
			</label>
			<input
				id={props.id}
				class={inputClass}
				inputmode="decimal"
				autocomplete="off"
				value={props.value}
				onInput={(e) => props.onInput(e.currentTarget.value)}
				aria-invalid={props.error ? true : undefined}
				aria-describedby={`${props.id}-hint`}
			/>
			<p id={`${props.id}-hint`} class={props.error ? 'error-text' : 'hint'}>
				{props.error ?? m.loans_quantity_max({ n: formatNumber(props.max, 3) })}
			</p>
		</div>
	)
}

/** Parses the quantity field; undefined for individual items. */
function parseQuantity(stock: boolean, raw: string, max: number): number | undefined | null {
	if (!stock) return undefined
	const n = parseDecimalDe(raw)
	return n === null || n <= 0 || n > max ? null : n
}

function CheckoutDialog(props: { detail: ItemDetail; loans: ItemLoans; user: SessionUser }) {
	const write = useLoanWrite()
	const [open, setOpen] = createSignal(false)
	const [who, setWho] = createSignal<'me' | 'user' | 'contact'>('me')
	const [userId, setUserId] = createSignal('')
	const [contactId, setContactId] = createSignal('')
	const [newContact, setNewContact] = createSignal('')
	const [due, setDue] = createSignal('')
	const [qty, setQty] = createSignal('1')
	const [note, setNote] = createSignal('')
	const discard = useUnsavedChanges(
		() => open() && (who() !== 'me' || qty() !== '1' || !!note() || !!due()),
	)
	const requestClose = () => discard(() => setOpen(false))
	const [error, setError] = createSignal<string>()
	const [busy, setBusy] = createSignal(false)
	const others = () => props.loans.canLendToOthers
	const people = useQuery(() => ({ ...principalsQuery(), enabled: open() && others() }))
	const contacts = useQuery(() => ({ ...contactsQuery(), enabled: open() && others() }))
	const stock = () => props.loans.tracking === 'stock'

	function reset() {
		setWho('me')
		setUserId('')
		setContactId('')
		setNewContact('')
		setDue('')
		setQty('1')
		setNote('')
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
		const quantity = parseQuantity(stock(), qty(), props.loans.available)
		if (quantity === null) return setError(m.loans_error_quantity())
		setError(undefined)
		setBusy(true)
		const b = await borrower()
		if (b === null) {
			setBusy(false)
			return setError(m.loans_error_pick_borrower())
		}
		const it = props.detail.item
		const r = await write(
			() =>
				rpc.loans.checkout({
					itemId: it.id,
					...(b ? { borrower: b } : {}),
					...(quantity !== undefined ? { quantity } : {}),
					dueOn: due() || null,
					note: note().trim() || null,
				}),
			m.loans_lent_toast({ name: it.name }),
		)
		setBusy(false)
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
						<Button type="submit" form="checkout-form" disabled={busy()}>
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
									options={(people.data?.users ?? [])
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
										...(contacts.data ?? []).map((c) => ({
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
										contactId() === 'new' || (contacts.data?.length ?? 0) === 0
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
					<Show when={stock()}>
						<QuantityField
							id="checkout-qty"
							value={qty()}
							onInput={setQty}
							max={props.loans.available}
							unit={props.detail.item.unit}
						/>
					</Show>
					<DueField id="checkout-due" value={due()} onInput={setDue} />
					<div class="stack">
						<label for="checkout-note" class="label-text">
							{m.loans_note()}
						</label>
						<Textarea
							id="checkout-note"
							rows={2}
							maxLength={500}
							value={note()}
							onInput={(e) => setNote(e.currentTarget.value)}
						/>
					</div>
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
	const write = useItemWrite()
	const [open, setOpen] = createSignal(false)
	const [due, setDue] = createSignal('')
	const [qty, setQty] = createSignal('1')
	const [note, setNote] = createSignal('')
	const discard = useUnsavedChanges(() => open() && (qty() !== '1' || !!note() || !!due()))
	const requestClose = () => discard(() => setOpen(false))
	const [error, setError] = createSignal<string>()
	const [busy, setBusy] = createSignal(false)
	const stock = () => props.loans.tracking === 'stock'

	async function submit(e: SubmitEvent) {
		e.preventDefault()
		const quantity = parseQuantity(stock(), qty(), props.detail.item.quantity)
		if (quantity === null) return setError(m.loans_error_quantity())
		setError(undefined)
		setBusy(true)
		const r = await write(
			() =>
				rpc.loans.request({
					itemId: props.detail.item.id,
					...(quantity !== undefined ? { quantity } : {}),
					dueOn: due() || null,
					note: note().trim() || null,
				}),
			{ success: m.loans_requested_toast() },
		)
		setBusy(false)
		if (r) setOpen(false)
	}

	return (
		<>
			<Button
				onClick={() => {
					setDue('')
					setQty('1')
					setNote('')
					setError(undefined)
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
				<p class="hint">{m.loans_request_intro({ owner: props.detail.owner.name })}</p>
				<form id="request-form" class="stack gap-4" noValidate onSubmit={submit}>
					<Show when={stock()}>
						<QuantityField
							id="request-qty"
							value={qty()}
							onInput={setQty}
							max={props.detail.item.quantity}
							unit={props.detail.item.unit}
							error={error()}
						/>
					</Show>
					<DueField
						id="request-due"
						value={due()}
						onInput={setDue}
						label={m.loans_due_until()}
					/>
					<div class="stack">
						<label for="request-note" class="label-text">
							{m.loans_request_note()}
						</label>
						<Textarea
							id="request-note"
							rows={2}
							maxLength={500}
							value={note()}
							onInput={(e) => setNote(e.currentTarget.value)}
						/>
					</div>
				</form>
			</Modal>
		</>
	)
}
