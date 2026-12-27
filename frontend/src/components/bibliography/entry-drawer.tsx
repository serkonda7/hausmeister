// Everything about one entry of the bibliography, beside the table that lists them.
import { Link } from '@tanstack/solid-router'
import { citationText } from 'shared/src/bibliography/citation'
import type { EntryRow } from 'shared/src/bibliography/types'
import { m } from 'shared/src/paraglide/messages'
import { For, type JSX, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Modal } from '~/components/ui/modal'
import { showToast } from '~/components/ui/toast'
import { rpc } from '~/lib/rpc'
import { DocumentLink } from './document-link'

export function EntryDrawer(props: {
	/** Closed without one. */
	entry?: EntryRow
	onClose: () => void
	onEdit: () => void
}) {
	return (
		<Show when={props.entry}>
			{(entry) => (
				<Modal
					open
					placement="end"
					class="entry-drawer"
					title={<span class="break">{entry().title}</span>}
					onClose={props.onClose}
					footer={
						entry().canEdit ? (
							<EntryActions
								entry={entry()}
								onEdit={props.onEdit}
								onDeleted={props.onClose}
							/>
						) : undefined
					}
				>
					<EntryDetails entry={entry()} />
				</Modal>
			)}
		</Show>
	)
}

function EntryActions(props: { entry: EntryRow; onEdit: () => void; onDeleted: () => void }) {
	const { write } = useSiteWrite()
	return (
		<>
			<Show when={!props.entry.sites.length}>
				<div class="push-left">
					<ConfirmButton
						label={m.bib_delete()}
						question={m.bib_delete_question({ title: props.entry.title })}
						ariaLabel={m.bib_delete()}
						size="icon"
						destructive
						onConfirm={() =>
							write(() => rpc.bibliography.delete({ id: props.entry.id }), {
								done: props.onDeleted,
							})
						}
					>
						<Icon name="trash" size={16} />
					</ConfirmButton>
				</div>
			</Show>
			<Button onClick={props.onEdit}>
				<Icon name="pencil" size={16} /> {m.bib_edit()}
			</Button>
		</>
	)
}

function EntryDetails(props: { entry: EntryRow }) {
	const e = () => props.entry
	const citation = () => citationText(e())
	async function copy() {
		try {
			await navigator.clipboard.writeText(citation())
			showToast({ title: m.bib_citation_copied() })
		} catch {
			// No clipboard without HTTPS: it is in the drawer to select.
			showToast({ title: m.bib_citation_copy_failed(), variant: 'error' })
		}
	}
	return (
		<>
			<Show when={e().subtitle}>
				<p class="muted break">{e().subtitle}</p>
			</Show>
			<Show when={e().author || e().publisher || e().year || e().url || e().item}>
				<dl class="entry-facts small">
					<Fact label={m.bib_field_author()} value={e().author} />
					<Fact label={m.bib_field_publisher()} value={e().publisher} />
					<Fact label={m.bib_field_year()} value={e().year} />
					<Fact
						label={m.bib_field_url()}
						value={
							e().url && (
								<a
									href={e().url!}
									class="link break-all"
									target="_blank"
									rel="noopener noreferrer"
								>
									{e().url}
								</a>
							)
						}
					/>
					<Fact
						label={m.bib_field_item()}
						value={
							e().item && (
								<Link
									to="/items/$itemId"
									params={{ itemId: e().item!.id }}
									class="link"
								>
									{e().item!.name}
								</Link>
							)
						}
					/>
				</dl>
			</Show>
			<Show when={e().document || e().canEdit}>
				<section class="stack divided-top">
					<h3 class="subheading">{m.bib_document()}</h3>
					<Show
						when={e().document}
						fallback={
							<Link
								to="/bibliography/$entryId"
								params={{ entryId: e().id }}
								class={`${buttonVariants({ variant: 'secondary', size: 'sm' })} self-start`}
							>
								<Icon name="plus" size={16} /> {m.bib_doc_add()}
							</Link>
						}
					>
						{(d) => (
							<div class="split">
								<span class="hint">
									{m.bib_doc_page_count({ count: d().pageCount })}
								</span>
								<DocumentLink entry={e()} document={d()} />
							</div>
						)}
					</Show>
				</section>
			</Show>
			<section class="stack divided-top">
				<h3 class="subheading">{m.bib_cited_in()}</h3>
				<Show when={e().sites.length} fallback={<p class="hint">{m.bib_uncited()}</p>}>
					<ul class="stack gap-0 small">
						<For each={e().sites}>
							{(site) => (
								<li>
									<Link
										to="/sites/$siteId"
										params={{ siteId: site.id }}
										class="link break touch-line"
									>
										{site.name}
									</Link>
								</li>
							)}
						</For>
					</ul>
				</Show>
			</section>
			<section class="stack divided-top">
				<h3 class="subheading">{m.bib_citation()}</h3>
				<p class="note break">{citation()}</p>
				<Button variant="secondary" size="sm" class="self-start" onClick={copy}>
					<Icon name="copy" size={16} /> {m.bib_citation_copy()}
				</Button>
			</section>
		</>
	)
}

function Fact(props: { label: string; value: JSX.Element }) {
	return (
		<Show when={props.value}>
			<dt class="muted">{props.label}</dt>
			<dd class="break">{props.value}</dd>
		</Show>
	)
}
