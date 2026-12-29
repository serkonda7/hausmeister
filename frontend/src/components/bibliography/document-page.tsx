// One page of a scanned document: the scan and beside it the recognized text, which editors
// correct in place.
import {
	type DocumentPageRow,
	type EntryDocument,
	figureUrl,
	MAX_PAGE_MARKDOWN,
	originalPageUrl,
	pageScanUrl,
} from 'shared/src/bibliography/document'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, onMount, Show } from 'solid-js'
import { PageScan } from '~/components/bibliography/page-scan'
import { Article } from '~/components/sites/article'
import { field } from '~/components/sites/form-dialog'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button, buttonVariants } from '~/components/ui/button'
import { DialogActions } from '~/components/ui/dialog-actions'
import { Icon } from '~/components/ui/icons'
import { Textarea } from '~/components/ui/textarea'
import { useChangeScope, useFormChanges } from '~/components/unsaved-changes'
import { pageHeadingId } from '~/lib/bibliography/use-page-position'
import { rpc } from '~/lib/rpc'

export function DocumentPage(props: {
	page: DocumentPageRow
	entry: EntryDocument['entry']
	canEdit: boolean
	/** Of a search, see `searchTerms`. */
	terms: readonly string[]
	/** Called with the first mark on the scan. */
	reveal?: (mark: HTMLElement) => void
}) {
	const [editing, setEditing] = createSignal(false)
	const { Scope, discard } = useChangeScope()
	const p = () => props.page
	const pictureUrl = (name: string) => {
		const figure = p().figures.find((f) => f.name === name)
		return figure && figureUrl(figure.id)
	}
	const headingId = () => pageHeadingId(p().number)
	const original = () => originalPageUrl(props.entry.url, p().number)
	const editLabel = () => m.bib_doc_page_edit_label({ number: p().number })
	const openLabel = () => m.bib_doc_scan_open({ number: p().number })
	return (
		<section
			class="page-section doc-page"
			style={{ '--doc-ratio': `${p().height / p().width}` }}
			aria-labelledby={headingId()}
		>
			<div class="doc-page-head">
				<h2 id={headingId()} class="section-title" tabindex={-1}>
					{m.bib_doc_page({ number: p().number })}
				</h2>
				<div class="doc-page-actions">
					<Show when={original()}>
						{(url) => (
							<a
								href={url()}
								class="link small touch-line"
								target="_blank"
								rel="noopener noreferrer"
								aria-label={m.bib_doc_original_label({ number: p().number })}
							>
								{m.bib_doc_original()}
							</a>
						)}
					</Show>
					<a
						href={pageScanUrl(p().id)}
						class={buttonVariants({ variant: 'ghost', size: 'icon' })}
						target="_blank"
						rel="noopener noreferrer"
						title={openLabel()}
						aria-label={openLabel()}
					>
						<Icon name="arrows-maximize" size={16} />
					</a>
					<Show when={props.canEdit}>
						<Button
							variant="ghost"
							size="icon"
							title={editLabel()}
							aria-label={editLabel()}
							disabled={editing()}
							onClick={() => setEditing(true)}
						>
							<Icon name="pencil" size={16} />
						</Button>
					</Show>
				</div>
			</div>
			<div class="doc-columns">
				<PageScan page={p()} terms={props.terms} reveal={props.reveal} />
				<Show
					when={editing()}
					fallback={
						<div class="doc-recognized">
							<Show
								when={p().markdown.trim()}
								fallback={<p class="hint">{m.bib_doc_page_empty()}</p>}
							>
								<Article markdown={p().markdown} pictureUrl={pictureUrl} />
							</Show>
						</div>
					}
				>
					<Scope>
						<PageForm
							page={p()}
							onClose={() => setEditing(false)}
							onCancel={() => discard(() => setEditing(false))}
						/>
					</Scope>
				</Show>
			</div>
		</section>
	)
}

function PageForm(props: { page: DocumentPageRow; onClose: () => void; onCancel: () => void }) {
	const { write, busy } = useSiteWrite()
	const changes = useFormChanges()
	let form!: HTMLFormElement
	// On phones it opens below the scan, out of sight.
	onMount(() => form.scrollIntoView({ block: 'nearest' }))
	return (
		<form
			ref={(el) => {
				form = el
				changes.ref(el)
			}}
			class="stack gap-3"
			onSubmit={async (e) => {
				e.preventDefault()
				const markdown = field(new FormData(e.currentTarget), 'markdown')
				const { id, version } = props.page
				if (await write(() => rpc.bibliography.updatePage({ id, version, markdown })))
					props.onClose()
			}}
		>
			{/* Keyed: after a version conflict it shows what the other person saved. */}
			<Show when={props.page.version} keyed>
				{(_version) => (
					<Textarea
						name="markdown"
						class="doc-text"
						aria-label={m.bib_doc_page_text()}
						maxLength={MAX_PAGE_MARKDOWN}
						value={props.page.markdown}
					/>
				)}
			</Show>
			<DialogActions onCancel={props.onCancel}>
				<Button type="submit" disabled={busy()}>
					{m.common_save()}
				</Button>
			</DialogActions>
		</form>
	)
}
