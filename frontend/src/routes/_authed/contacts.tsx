// External contacts (admins and members): people without an account who borrow things.
// Name is enough; e-mail and phone help remind them (email reminders come with v1.2).
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, notFound } from '@tanstack/solid-router'
import { createContactFn, deleteContactFn, updateContactFn } from 'backend/src/contacts/functions'
import type { ContactInput } from 'shared/src/loans/inputs'
import type { ContactRow } from 'shared/src/loans/types'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { inputClass } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { Textarea } from '~/components/ui/textarea'
import { contactsQuery } from '~/lib/loans/queries'
import { runAction } from '~/lib/run-action'

export const Route = createFileRoute('/_authed/contacts')({
	beforeLoad: ({ context }) => {
		if (context.user.role === 'guest') throw notFound()
	},
	loader: ({ context }) => context.queryClient.ensureQueryData(contactsQuery()),
	head: () => ({ meta: [{ title: `${m.contacts_title()} · ${m.app_name()}` }] }),
	component: ContactsPage,
})

type Values = { name: string; email: string; phone: string; notes: string }
const empty = (): Values => ({ name: '', email: '', phone: '', notes: '' })
const toInput = (v: Values): ContactInput => ({
	name: v.name.trim(),
	email: v.email.trim() || null,
	phone: v.phone.trim() || null,
	notes: v.notes.trim() || null,
})

function ContactFields(props: {
	prefix: string
	values: Values
	set: (k: keyof Values, v: string) => void
	error?: string
}) {
	const field = (k: Exclude<keyof Values, 'notes'>, label: string, type = 'text') => (
		<div class="stack">
			<label for={`${props.prefix}-${k}`} class="label-text">
				{label}
			</label>
			<input
				id={`${props.prefix}-${k}`}
				type={type}
				class={inputClass}
				autocomplete="off"
				value={props.values[k]}
				aria-invalid={k === 'name' && props.error ? true : undefined}
				aria-describedby={k === 'name' && props.error ? `${props.prefix}-error` : undefined}
				onInput={(e) => props.set(k, e.currentTarget.value)}
			/>
		</div>
	)
	return (
		<div class="stack gap-4">
			{field('name', m.contacts_field_name())}
			<Show when={props.error}>
				<p id={`${props.prefix}-error`} class="error-text">
					{props.error}
				</p>
			</Show>
			<div class="columns gap-3">
				{field('email', m.contacts_field_email(), 'email')}
				{field('phone', m.contacts_field_phone(), 'tel')}
			</div>
			<div class="stack">
				<label for={`${props.prefix}-notes`} class="label-text">
					{m.contacts_field_notes()}
				</label>
				<Textarea
					id={`${props.prefix}-notes`}
					rows={2}
					value={props.values.notes}
					onInput={(e) => props.set('notes', e.currentTarget.value)}
				/>
			</div>
		</div>
	)
}

function ContactsPage() {
	const qc = useQueryClient()
	const q = useQuery(() => contactsQuery())
	const [values, setValues] = createSignal(empty())
	const [error, setError] = createSignal<string>()
	const refresh = () => qc.invalidateQueries({ queryKey: ['contacts'] })

	async function add(e: SubmitEvent) {
		e.preventDefault()
		if (!values().name.trim()) {
			setError(m.contacts_error_name())
			document.getElementById('new-contact-name')?.focus()
			return
		}
		setError(undefined)
		const r = await runAction(() => createContactFn({ data: toInput(values()) }), {
			success: m.contacts_added({ name: values().name.trim() }),
		})
		if (!r) return
		setValues(empty())
		await refresh()
	}

	return (
		<div class="stack gap-6">
			<div class="stack gap-1">
				<h1 class="page-title">{m.contacts_title()}</h1>
				<p class="hint">{m.contacts_intro()}</p>
			</div>
			<form class="panel" noValidate onSubmit={add}>
				<h2 class="section-title">{m.contacts_add()}</h2>
				<ContactFields
					prefix="new-contact"
					values={values()}
					set={(k, v) => setValues((x) => ({ ...x, [k]: v }))}
					error={error()}
				/>
				<div>
					<Button type="submit">{m.contacts_add()}</Button>
				</div>
			</form>
			<Show when={(q.data ?? []).length} fallback={<p class="muted">{m.contacts_empty()}</p>}>
				<ul class="stack" aria-label={m.contacts_title()}>
					<For each={q.data}>{(c) => <ContactItem contact={c} onChange={refresh} />}</For>
				</ul>
			</Show>
		</div>
	)
}

function ContactItem(props: { contact: ContactRow; onChange: () => unknown }) {
	const [open, setOpen] = createSignal(false)
	const [values, setValues] = createSignal(empty())
	const [error, setError] = createSignal<string>()
	const c = () => props.contact
	async function save() {
		if (!values().name.trim()) return setError(m.contacts_error_name())
		const r = await runAction(
			() => updateContactFn({ data: { id: c().id, ...toInput(values()) } }),
			{ success: m.contacts_saved() },
		)
		if (!r) return
		setOpen(false)
		await props.onChange()
	}
	return (
		<li class="panel panel-tight gap-1" data-testid="contact">
			<div class="cluster">
				<p class="grow break medium">{c().name}</p>
				<Button
					size="sm"
					variant="outline"
					onClick={() => {
						setValues({
							name: c().name,
							email: c().email ?? '',
							phone: c().phone ?? '',
							notes: c().notes ?? '',
						})
						setError(undefined)
						setOpen(true)
					}}
				>
					{m.contacts_edit()}
				</Button>
				<ConfirmButton
					label={m.contacts_delete()}
					question={m.contacts_delete_question({ name: c().name })}
					destructive
					onConfirm={async () => {
						const r = await runAction(() => deleteContactFn({ data: { id: c().id } }), {
							success: m.contacts_deleted({ name: c().name }),
						})
						if (r) await props.onChange()
					}}
				/>
			</div>
			<p class="cluster contact-links hint">
				<Show when={c().email}>
					<a href={`mailto:${c().email}`} class="hover-link">
						{c().email}
					</a>
				</Show>
				<Show when={c().phone}>
					<a href={`tel:${c().phone}`} class="hover-link">
						{c().phone}
					</a>
				</Show>
				<Show when={c().openLoans > 0}>
					<span>{m.contacts_open_loans({ count: c().openLoans })}</span>
				</Show>
			</p>
			<Show when={c().notes}>
				<p class="pre-line small">{c().notes}</p>
			</Show>
			<Modal
				open={open()}
				onClose={() => setOpen(false)}
				title={m.contacts_edit_title({ name: c().name })}
				footer={
					<>
						<Button variant="outline" onClick={() => setOpen(false)}>
							{m.common_cancel()}
						</Button>
						<Button onClick={save}>{m.common_save()}</Button>
					</>
				}
			>
				<ContactFields
					prefix={`contact-${c().id}`}
					values={values()}
					set={(k, v) => setValues((x) => ({ ...x, [k]: v }))}
					error={error()}
				/>
			</Modal>
		</li>
	)
}
