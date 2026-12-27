// One page of a scanned document: the scan and its recognized text, which editors correct in place.
import {
	type DocumentPageRow,
	figureUrl,
	MAX_PAGE_MARKDOWN,
	pageScanUrl,
} from 'shared/src/bibliography/document'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, Show } from 'solid-js'
import { Article } from '~/components/sites/article'
import { field } from '~/components/sites/form-dialog'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button } from '~/components/ui/button'
import { DialogActions } from '~/components/ui/dialog-actions'
import { Icon } from '~/components/ui/icons'
import { Textarea } from '~/components/ui/textarea'
import { useChangeScope, useFormChanges } from '~/components/unsaved-changes'
import { rpc } from '~/lib/rpc'

export function DocumentPage(props: { page: DocumentPageRow; canEdit: boolean }) {
	const [editing, setEditing] = createSignal(false)
	const { Scope, discard } = useChangeScope()
	const p = () => props.page
	const pictureUrl = (name: string) => {
		const figure = p().figures.find((f) => f.name === name)
		return figure && figureUrl(figure.id)
	}
	const headingId = () => `doc-page-${p().number}`
	return (
		<section class="page-section doc-page" aria-labelledby={headingId()}>
			<h2 id={headingId()} class="section-title">
				{m.bib_doc_page({ number: p().number })}
			</h2>
			<div class="doc-columns">
				<a
					href={pageScanUrl(p().id)}
					class="doc-scan focus-ring"
					target="_blank"
					rel="noopener noreferrer"
				>
					<img
						src={pageScanUrl(p().id)}
						alt={m.bib_doc_scan_alt({ number: p().number })}
						width={p().width}
						height={p().height}
						loading="lazy"
						decoding="async"
					/>
				</a>
				<Show
					when={editing()}
					fallback={
						<div class="doc-recognized">
							<Show when={props.canEdit}>
								<Button
									variant="ghost"
									size="icon"
									class="doc-edit"
									title={m.bib_doc_page_edit_label({ number: p().number })}
									aria-label={m.bib_doc_page_edit_label({ number: p().number })}
									onClick={() => setEditing(true)}
								>
									<Icon name="pencil" size={16} />
								</Button>
							</Show>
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
	return (
		<form
			ref={changes.ref}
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
