// Sources as rows.
import { Link } from '@tanstack/solid-router'
import { allPagesChecked, type DocumentSummary } from 'shared/src/bibliography/document'
import type { EntryRow } from 'shared/src/bibliography/types'
import { m } from 'shared/src/paraglide/messages'
import { For, type JSX, Show } from 'solid-js'
import { documentLook } from '~/components/bibliography/document-card'
import { Icon, type IconName } from '~/components/ui/icons'

/** Sources found by the search: who wrote them and where they are cited. They open in the bibliography's drawer. */
export function SourceRows(props: { entries: readonly EntryRow[]; label: string }) {
	const cited = ({ sites }: EntryRow) =>
		sites.length === 1
			? `${m.bib_cited_in()} ${sites[0]!.name}`
			: sites.length
				? `${m.bib_cited_in()} ${m.bib_sites_other({ count: sites.length })}`
				: m.bib_uncited()
	return (
		<Rows entries={props.entries} label={props.label}>
			{(entry) => (
				<Row
					entry={entry}
					link={{ to: '/bibliography', search: { entry: entry.id } }}
					icon="book"
					note={[entry.document && m.bib_document(), cited(entry)]
						.filter(Boolean)
						.join(' · ')}
				/>
			)}
		</Rows>
	)
}

/** Sources whose scanned copy waits for someone: how far it is. They lead to the copy. */
export function ScanRows(props: { entries: readonly EntryRow[]; label: string }) {
	return (
		<Rows entries={props.entries} label={props.label}>
			{(entry) => (
				<Show when={entry.document}>
					{(d) => (
						<Row
							entry={entry}
							link={{ to: '/bibliography/$entryId', params: { entryId: entry.id } }}
							icon={documentLook(d()).icon}
							tone={documentLook(d()).tone}
							note={scanNote(d())}
						/>
					)}
				</Show>
			)}
		</Rows>
	)
}

function scanNote(d: DocumentSummary) {
	const { title, detail } = documentLook(d)
	if (d.status === 'failed') return `${title} · ${detail}`
	return allPagesChecked(d) ? m.trespass_scan_finish() : detail
}

function Rows(props: {
	entries: readonly EntryRow[]
	label: string
	children: (entry: EntryRow) => JSX.Element
}) {
	return (
		<ul class="divided" aria-label={props.label}>
			<For each={props.entries}>{(entry) => <li>{props.children(entry)}</li>}</For>
		</ul>
	)
}

type RowLink =
	| { to: '/bibliography'; search: { entry: string } }
	| { to: '/bibliography/$entryId'; params: { entryId: string } }

function Row(props: {
	entry: EntryRow
	link: RowLink
	icon: IconName
	tone?: string
	note: string
}) {
	const byline = () =>
		[props.entry.author, props.entry.publisher, props.entry.year].filter(Boolean).join(' · ')
	return (
		<Link {...props.link} class="nav-row trespass-entry focus-ring">
			<Icon name={props.icon} size={20} class={props.tone ?? 'muted'} />
			<span class="stack gap-0 grow break">
				<span class="medium">{props.entry.title}</span>
				<Show when={props.entry.subtitle}>
					<span class="small">{props.entry.subtitle}</span>
				</Show>
				<Show when={byline()}>
					<span class="hint">{byline()}</span>
				</Show>
				<span class="fine-print">{props.note}</span>
			</span>
		</Link>
	)
}
