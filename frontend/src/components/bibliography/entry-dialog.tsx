// Creates or edits one entry of the bibliography.
import type { EntryRow } from 'shared/src/bibliography/types'
import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'
import { FormDialog, type NextStep } from '~/components/sites/form-dialog'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { rpc } from '~/lib/rpc'
import { EntryFields, readEntry } from './entry-fields'

export function EntryDialog(props: {
	open: boolean
	entry?: EntryRow
	onClose: () => void
	/** Adds a button that saves and goes on. */
	next?: NextStep
}) {
	const { write, busy } = useSiteWrite()
	return (
		<FormDialog
			open={props.open}
			onClose={props.onClose}
			class="wide-dialog"
			title={props.entry ? m.bib_edit() : m.bib_add()}
			submitLabel={m.common_save()}
			busy={busy()}
			next={props.next}
			onSubmit={(data) => {
				const entry = props.entry
				const input = readEntry(data, entry)
				return write<unknown>(
					() =>
						entry
							? rpc.bibliography.update({
									id: entry.id,
									version: entry.version,
									...input,
								})
							: rpc.bibliography.create(input),
					{ success: m.bib_saved() },
				)
			}}
		>
			<Show when={props.entry}>
				<p class="hint">{m.bib_edit_hint()}</p>
			</Show>
			{/* Keyed: after a version conflict the fields show what the other person saved. */}
			<Show when={props.entry?.version ?? 'new'} keyed>
				{(_version) => <EntryFields id="bib-entry" entry={props.entry} />}
			</Show>
		</FormDialog>
	)
}
