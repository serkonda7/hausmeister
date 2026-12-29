// Leads to the scanned copy of an entry and says what is left to do with it.
import { Link } from '@tanstack/solid-router'
import { allPagesChecked, type DocumentSummary } from 'shared/src/bibliography/document'
import type { EntryRow } from 'shared/src/bibliography/types'
import { m } from 'shared/src/paraglide/messages'
import { iconOf } from '~/components/ui/icons'
import { Pill } from '~/components/ui/pill'

const Book = iconOf('book')
const Search = iconOf('search')
const Activity = iconOf('activity')
const Clock = iconOf('clock')
const Alert = iconOf('alert-triangle')

function look(d: DocumentSummary) {
	switch (d.status === 'ready' && allPagesChecked(d) ? 'reviewed' : d.status) {
		case 'waiting':
			return {
				icon: Clock,
				variant: 'neutral',
				text: m.bib_doc_short_waiting(),
				title: m.bib_doc_state_waiting(),
			} as const
		case 'running':
			return {
				icon: Activity,
				variant: 'neutral',
				text: m.bib_doc_short_running({ done: d.pagesDone, total: d.pageCount }),
				title: m.bib_doc_state_running({ done: d.pagesDone, total: d.pageCount }),
			} as const
		case 'failed':
			return {
				icon: Alert,
				tone: 'destructive',
				text: m.bib_doc_short_failed(),
				title: m.bib_doc_state_failed(),
			} as const
		case 'ready':
			return {
				icon: Search,
				tone: 'warning',
				text: m.bib_doc_short_ready(),
				title: m.bib_doc_state_ready(),
			} as const
		default:
			return {
				icon: Book,
				text: m.bib_doc_short_reviewed(),
				title: m.bib_doc_read(),
			} as const
	}
}

export function DocumentLink(props: { entry: EntryRow; document: DocumentSummary }) {
	const state = () => look(props.document)
	return (
		<Link
			to="/bibliography/$entryId"
			params={{ entryId: props.entry.id }}
			class="document-link"
			title={state().title}
			aria-label={`${m.bib_doc_read_label({ title: props.entry.title })}: ${state().text}`}
		>
			<Pill icon={state().icon} variant={state().variant} tone={state().tone}>
				{state().text}
			</Pill>
		</Link>
	)
}
