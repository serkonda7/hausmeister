// Everything about one entry of the bibliography, beside the table that lists them.
import { Link } from '@tanstack/solid-router'
import { citationText } from 'shared/src/bibliography/citation'
import type { EntryRow } from 'shared/src/bibliography/types'
import { m } from 'shared/src/paraglide/messages'
import { For, type JSX, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button } from '~/components/ui/button'
import { Icon, type IconName } from '~/components/ui/icons'
import { Modal } from '~/components/ui/modal'
import { useChangeScope } from '~/components/unsaved-changes'
import { copyText } from '~/lib/copy-text'
import { rpc } from '~/lib/rpc'
import { siteName } from '~/lib/site-name'
import { SITE_CATEGORY_ICONS, siteCategoryLabel } from '~/lib/sites/labels'
import { EntryByline } from './author-links'
import { DocumentCard } from './document-card'
import { DrawerResize } from './drawer-resize'

export function EntryDrawer(props: {
	/** Closed without one. */
	entry?: EntryRow
	/** The entries of the table as it is shown now, to page through. */
	entries: readonly EntryRow[]
	onShow: (id: string) => void
	onClose: () => void
	onEdit: () => void
	onUploading: (uploading: boolean) => void
	/** Shows the works of an author in the table. */
	onAuthor: (author: string) => void
}) {
	const { Scope, discard } = useChangeScope()
	const close = () => discard(props.onClose)
	return (
		<Show when={props.entry}>
			{(entry) => (
				<Modal
					open
					placement="end"
					class="entry-drawer"
					ariaLabel={entry().title}
					hideCloseButton
					onClose={close}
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
					<EntryBar
						entry={entry()}
						entries={props.entries}
						onShow={props.onShow}
						discard={discard}
						onClose={close}
					/>
					<Scope>
						<EntryDetails
							entry={entry()}
							onUploading={props.onUploading}
							onAuthor={(author) =>
								discard(() => {
									props.onClose()
									props.onAuthor(author)
								})
							}
						/>
					</Scope>
					<DrawerResize />
				</Modal>
			)}
		</Show>
	)
}

/** Place in the table, the entries before and after, and the way out. Stays while the rest scrolls. */
function EntryBar(props: {
	entry: EntryRow
	entries: readonly EntryRow[]
	onShow: (id: string) => void
	/** Asks first while something is unfinished. */
	discard: (go: () => void) => void
	onClose: () => void
}) {
	let bar!: HTMLDivElement
	/** -1 when an edit took the entry out of the filtered table. */
	const index = () => props.entries.findIndex((e) => e.id === props.entry.id)
	const step = (by: 1 | -1) => {
		const next = props.entries[index() + by]
		if (!next) return
		props.discard(() => {
			props.onShow(next.id)
			bar.closest('.modal-body')?.scrollTo({ top: 0 })
		})
	}
	return (
		<div class="entry-bar" ref={bar}>
			<Show when={index() >= 0 && props.entries.length > 1}>
				<span class="hint numeric" role="status">
					{m.bib_position({ n: index() + 1, total: props.entries.length })}
				</span>
				<StepButton
					label={m.bib_previous()}
					icon="chevron-left"
					disabled={index() === 0}
					onClick={() => step(-1)}
				/>
				<StepButton
					label={m.bib_next()}
					icon="chevron-right"
					disabled={index() === props.entries.length - 1}
					onClick={() => step(1)}
				/>
			</Show>
			<Button
				variant="ghost"
				size="icon"
				autofocus
				title={m.common_close()}
				aria-label={m.common_close()}
				onClick={props.onClose}
			>
				<Icon name="x" />
			</Button>
		</div>
	)
}

/** Keeps the focus at either end, which a disabled button would lose. */
function StepButton(props: {
	label: string
	icon: IconName
	disabled: boolean
	onClick: () => void
}) {
	return (
		<Button
			variant="ghost"
			size="icon"
			title={props.label}
			aria-label={props.label}
			aria-disabled={props.disabled}
			onClick={props.onClick}
		>
			<Icon name={props.icon} />
		</Button>
	)
}

function EntryActions(props: { entry: EntryRow; onEdit: () => void; onDeleted: () => void }) {
	const { write } = useSiteWrite()
	return (
		<>
			<Show when={!props.entry.sites.length}>
				<div class="push-left entry-delete">
					<ConfirmButton
						label={m.bib_delete()}
						question={m.bib_delete_question({ title: props.entry.title })}
						size="default"
						variant="ghost"
						destructive
						onConfirm={() =>
							write(() => rpc.bibliography.delete({ id: props.entry.id }), {
								done: props.onDeleted,
							})
						}
					>
						<Icon name="trash" size={16} /> {m.item_action_delete()}
					</ConfirmButton>
				</div>
			</Show>
			<Button variant="secondary" onClick={props.onEdit}>
				<Icon name="pencil" size={16} /> {m.item_action_edit()}
			</Button>
		</>
	)
}

function EntryDetails(props: {
	entry: EntryRow
	onUploading: (uploading: boolean) => void
	onAuthor: (author: string) => void
}) {
	const e = () => props.entry
	const checksum = () => e().document?.pdfSha256
	const citation = () => citationText(e())
	const copy = () =>
		copyText(citation(), {
			copied: m.bib_citation_copied(),
			failed: m.bib_citation_copy_failed(),
		})
	return (
		<>
			<header class="entry-head">
				<h2 class="entry-heading break">{e().title}</h2>
				<Show when={e().subtitle}>
					<p class="muted break">{e().subtitle}</p>
				</Show>
				<Show when={e().author || e().year}>
					<p class="entry-byline break">
						<EntryByline
							author={e().author}
							details={[e().year]}
							onFollow={props.onAuthor}
						/>
					</p>
				</Show>
			</header>
			<DocumentCard entry={e()} onUploading={props.onUploading} />
			<Show when={e().publisher || e().url || e().item || checksum()}>
				<dl class="entry-facts entry-section">
					<Fact label={m.bib_field_publisher()} value={e().publisher} />
					<Fact label={m.bib_field_url()} value={e().url && <WebLink url={e().url!} />} />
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
					<Fact
						label={m.bib_checksum()}
						value={checksum() && <Checksum value={checksum()!} />}
					/>
				</dl>
			</Show>
			<section class="entry-section">
				<h3 class="subheading">
					{m.bib_cited_in()}{' '}
					<Show when={e().sites.length}>
						<span class="entry-count">{e().sites.length}</span>
					</Show>
				</h3>
				<Show when={e().sites.length} fallback={<p class="muted">{m.bib_uncited()}</p>}>
					<ul class="entry-places">
						<For each={e().sites}>
							{(site) => (
								<li>
									<Link
										to="/sites/$siteId"
										params={{ siteId: site.id }}
										class="nav-row"
										title={siteCategoryLabel(site.category)}
									>
										<Icon
											name={SITE_CATEGORY_ICONS[site.category]}
											size={18}
											class="muted"
										/>
										<span class="grow break">{site.name}</span>
										<Icon name="chevron-right" size={16} class="muted" />
									</Link>
								</li>
							)}
						</For>
					</ul>
				</Show>
			</section>
			<section class="entry-section">
				<h3 class="subheading">{m.bib_citation()}</h3>
				<div class="entry-citation">
					<p class="muted break grow">{citation()}</p>
					<Button
						variant="ghost"
						size="icon"
						title={m.bib_citation_copy()}
						aria-label={m.bib_citation_copy_label()}
						onClick={copy}
					>
						<Icon name="copy" size={18} />
					</Button>
				</div>
			</section>
		</>
	)
}

const WebLink = (props: { url: string }) => (
	<a
		href={props.url}
		class="link break-all"
		title={props.url}
		target="_blank"
		rel="noopener noreferrer"
	>
		{siteName(props.url)} <Icon name="external-link" class="icon-inline" />
	</a>
)

/** To tell whether a file is the one the scanned copy was read from. */
const Checksum = (props: { value: string }) => (
	<>
		<div class="entry-citation">
			<span class="mono small break-all grow">{props.value}</span>
			<Button
				variant="ghost"
				size="icon"
				title={m.bib_citation_copy()}
				aria-label={m.bib_checksum_copy_label()}
				onClick={() =>
					copyText(props.value, {
						copied: m.bib_checksum_copied(),
						failed: m.bib_checksum_copy_failed(),
					})
				}
			>
				<Icon name="copy" size={18} />
			</Button>
		</div>
	</>
)

function Fact(props: { label: string; value: JSX.Element }) {
	return (
		<Show when={props.value}>
			<dt class="muted">{props.label}</dt>
			<dd class="break">{props.value}</dd>
		</Show>
	)
}
