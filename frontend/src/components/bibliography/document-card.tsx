// The scanned copy of an entry in its drawer: how far it is and the next thing to do with it.
import { Link } from '@tanstack/solid-router'
import type { EntryRow } from 'shared/src/bibliography/types'
import { m } from 'shared/src/paraglide/messages'
import { Match, Show, Switch } from 'solid-js'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon, type IconName } from '~/components/ui/icons'
import { rpc } from '~/lib/rpc'

type RowDocument = NonNullable<EntryRow['document']>

type Look = { icon: IconName; tone?: string; title: string; detail: string }

function look(d: RowDocument): Look {
	const pages = m.bib_doc_page_count({ count: d.pageCount })
	switch (d.status) {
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
				detail: pages,
			}
		default:
			return {
				icon: 'book',
				tone: 'success-text',
				title: m.bib_document(),
				detail: m.bib_doc_pages_reviewed({ count: d.pageCount }),
			}
	}
}

export function DocumentCard(props: { entry: EntryRow }) {
	return (
		<Show
			when={props.entry.document}
			fallback={
				<Show when={props.entry.canEdit}>
					<section class="entry-doc entry-doc-none" aria-label={m.bib_document()}>
						<Icon name="scan" class="muted" />
						<p class="entry-doc-text muted">{m.bib_doc_missing()}</p>
						<OpenDocument entry={props.entry} text={m.common_add()} icon="plus" />
					</section>
				</Show>
			}
		>
			{(d) => <Existing entry={props.entry} document={d()} />}
		</Show>
	)
}

function Existing(props: { entry: EntryRow; document: RowDocument }) {
	const { write, busy } = useSiteWrite()
	const d = () => props.document
	const state = () => look(d())
	return (
		<section class="entry-doc" aria-label={m.bib_document()}>
			<Icon name={state().icon} class={state().tone ?? 'muted'} />
			<div class="entry-doc-text">
				<p class="medium">{state().title}</p>
				<p class="muted">{state().detail}</p>
			</div>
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
				<Match when={d().status === 'ready' && d().canEdit}>
					<OpenDocument entry={props.entry} text={m.bib_doc_check()} primary />
				</Match>
				<Match when={d().status === 'ready' || d().status === 'reviewed'}>
					<OpenDocument entry={props.entry} text={m.bib_doc_short_reviewed()} primary />
				</Match>
			</Switch>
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
