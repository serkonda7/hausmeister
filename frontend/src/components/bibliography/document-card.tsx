// The scanned copy of an entry in its drawer: how far it is and the next thing to do with it.
import { Link } from '@tanstack/solid-router'
import {
	allPagesChecked,
	type DocumentSummary,
	type OcrScript,
} from 'shared/src/bibliography/document'
import type { EntryRow } from 'shared/src/bibliography/types'
import { m } from 'shared/src/paraglide/messages'
import { createEffect, For, type JSX, Match, onCleanup, Show, Switch } from 'solid-js'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon, type IconName } from '~/components/ui/icons'
import { rpc } from '~/lib/rpc'
import { useDocumentUpload, useFileDrop } from './use-document-upload'

type RowDocument = NonNullable<EntryRow['document']>

type Look = { icon: IconName; tone?: string; title: string; detail: string }

/** How the state of a document is shown. */
export function documentLook(d: DocumentSummary): Look {
	const pages = m.bib_doc_page_count({ count: d.pageCount })
	const checked = allPagesChecked(d)
		? m.bib_doc_pages_reviewed({ count: d.pageCount })
		: m.bib_doc_pages_checked({ done: d.pagesChecked, total: d.pageCount })
	switch (d.status === 'ready' && allPagesChecked(d) ? 'reviewed' : d.status) {
		case 'waiting':
			return { icon: 'clock', title: m.bib_doc_state_waiting(), detail: pages }
		case 'running':
			return {
				icon: 'activity',
				title: m.bib_doc_progress(),
				detail: m.bib_doc_pages_done({ done: d.pagesDone, total: d.pageCount }),
			}
		case 'failed':
			return {
				icon: 'alert-triangle',
				tone: 'danger',
				title: m.bib_doc_state_failed(),
				detail: m.bib_doc_stopped_at({ page: d.pagesDone + 1, total: d.pageCount }),
			}
		case 'ready':
			return {
				icon: 'search',
				tone: 'entry-doc-warning',
				title: m.bib_doc_state_ready(),
				detail: checked,
			}
		default:
			return {
				icon: 'book',
				tone: 'success-text',
				title: m.bib_document(),
				detail: checked,
			}
	}
}

export function DocumentCard(props: {
	entry: EntryRow
	onUploading: (uploading: boolean) => void
}) {
	return (
		<Show
			when={props.entry.document}
			fallback={
				// Keyed: an upload belongs to the entry it started on.
				<Show when={props.entry.canEdit && props.entry.id} keyed>
					{(_id) => <Missing entry={props.entry} onUploading={props.onUploading} />}
				</Show>
			}
		>
			{(d) => <Existing entry={props.entry} document={d()} />}
		</Show>
	)
}

const SCRIPTS: { value: OcrScript; label: () => string }[] = [
	{ value: 'roman', label: m.bib_doc_script_roman },
	{ value: 'fraktur', label: m.bib_doc_script_fraktur },
]

/** Takes a dropped PDF. Where it is dropped says which script to read. */
function Missing(props: { entry: EntryRow; onUploading: (uploading: boolean) => void }) {
	const { upload, busy, sent, progressText } = useDocumentUpload(props.entry.id, {
		label: m.bib_doc_leave_entry(),
		question: m.bib_doc_leave_entry_question(),
	})
	createEffect(() => props.onUploading(busy()))
	onCleanup(() => props.onUploading(false))
	let card!: HTMLElement
	const { dragging, over } = useFileDrop({
		disabled: busy,
		targetAt: (e) => {
			const zone = (e.target as Element).closest<HTMLElement>('[data-script]')
			if (!zone || !card.contains(zone)) return
			return SCRIPTS.find((s) => s.value === zone.dataset.script)?.value
		},
		onFile: (file, script) => void upload(file, script),
	})
	return (
		<section ref={card} class="entry-doc entry-doc-none" aria-label={m.bib_document()}>
			<Switch
				fallback={
					<>
						<Icon name="scan" class="muted" />
						<div class="entry-doc-text muted">
							<p>{m.bib_doc_missing()}</p>
							<p class="hint wide-only">{m.bib_doc_drop_here()}</p>
						</div>
						<OpenDocument entry={props.entry} text={m.common_add()} icon="plus" />
					</>
				}
			>
				<Match when={busy()}>
					<Icon name="upload" class="muted" />
					<p class="entry-doc-text" role="status">
						{progressText()}
					</p>
					<div
						class="progress"
						role="progressbar"
						aria-label={m.bib_doc_upload()}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={Math.round(sent() * 100)}
					>
						<div class="progress-bar" style={{ width: `${sent() * 100}%` }} />
					</div>
				</Match>
				<Match when={dragging()}>
					<For each={SCRIPTS}>
						{(script) => (
							<div
								class="entry-doc-drop"
								classList={{ 'entry-doc-drop-over': over() === script.value }}
								data-script={script.value}
							>
								<Icon name="upload" />
								{script.label()}
							</div>
						)}
					</For>
				</Match>
			</Switch>
		</section>
	)
}

function Existing(props: { entry: EntryRow; document: RowDocument }) {
	const { write, busy } = useSiteWrite()
	const d = () => props.document
	return (
		<StatusCard document={d()}>
			<Switch fallback={<OpenDocument entry={props.entry} text={m.bib_doc_open()} />}>
				<Match when={d().status === 'failed' && d().canEdit}>
					<div class="cluster">
						<Show when={d().pagesDone}>
							<OpenDocument entry={props.entry} text={m.bib_doc_open()} />
						</Show>
						<Button
							size="sm"
							disabled={busy()}
							onClick={() =>
								void write(() => rpc.bibliography.retryDocument({ id: d().id }))
							}
						>
							{m.bib_doc_retry()}
						</Button>
					</div>
				</Match>
				<Match when={d().status === 'ready' && d().canEdit && !allPagesChecked(d())}>
					<OpenDocument entry={props.entry} text={m.bib_doc_check()} primary />
				</Match>
				<Match when={d().status === 'ready' || d().status === 'reviewed'}>
					<OpenDocument entry={props.entry} text={m.bib_doc_short_reviewed()} primary />
				</Match>
			</Switch>
		</StatusCard>
	)
}

/** How far a document is, with the actions for it as children. */
export function StatusCard(props: {
	document: DocumentSummary
	/** What happens next. */
	note?: string
	children?: JSX.Element
}) {
	const d = () => props.document
	const state = () => documentLook(d())
	return (
		<section class="entry-doc" aria-label={m.bib_document()}>
			<Icon name={state().icon} class={state().tone ?? 'muted'} />
			<div class="entry-doc-text">
				<p class="medium">{state().title}</p>
				<p class="muted">{state().detail}</p>
				<Show when={props.note}>{(note) => <p class="hint">{note()}</p>}</Show>
			</div>
			{props.children}
			<Show when={d().status === 'running'}>
				<div
					class="progress"
					role="progressbar"
					aria-label={m.bib_doc_progress()}
					aria-valuemin={0}
					aria-valuemax={d().pageCount}
					aria-valuenow={d().pagesDone}
				>
					<div
						class="progress-bar"
						style={{ width: `${(d().pagesDone / d().pageCount) * 100}%` }}
					/>
				</div>
			</Show>
		</section>
	)
}

function OpenDocument(props: {
	entry: EntryRow
	text: string
	icon?: IconName
	primary?: boolean
}) {
	return (
		<Link
			to="/bibliography/$entryId"
			params={{ entryId: props.entry.id }}
			class={buttonVariants({ variant: props.primary ? 'default' : 'secondary', size: 'sm' })}
		>
			<Show when={props.icon}>{(icon) => <Icon name={icon()} size={16} />}</Show>
			{props.text}
		</Link>
	)
}
