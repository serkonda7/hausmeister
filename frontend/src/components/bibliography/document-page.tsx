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
import { Icon, iconOf } from '~/components/ui/icons'
import { Pill } from '~/components/ui/pill'
import { Textarea } from '~/components/ui/textarea'
import { useChangeScope, useFormChanges } from '~/components/unsaved-changes'
import { pageHeadingId } from '~/lib/bibliography/use-page-position'
import { rpc } from '~/lib/rpc'

const Check = iconOf('check')

export function DocumentPage(props: {
	page: DocumentPageRow
	canEdit: boolean
	/** Resolves to whether it worked. */
	onCheck: (page: DocumentPageRow, checked: boolean) => Promise<boolean>
	/** After the button below the text. */
	onChecked: (page: DocumentPageRow) => void
}) {
	const [saving, setSaving] = createSignal(false)
	async function check(checked: boolean) {
		setSaving(true)
		try {
			return await props.onCheck(props.page, checked)
		} finally {
			setSaving(false)
		}
	}
	const [editing, setEditing] = createSignal(false)
	const { Scope, discard } = useChangeScope()
	const p = () => props.page
	const pictureUrl = (name: string) => {
		const figure = p().figures.find((f) => f.name === name)
		return figure && figureUrl(figure.id)
	}
	const headingId = () => pageHeadingId(p().number)
	return (
		<section class="page-section doc-page" aria-labelledby={headingId()}>
			<div class="doc-page-head">
				<h2 id={headingId()} class="section-title" tabindex={-1}>
					{m.bib_doc_page({ number: p().number })}
				</h2>
				<Show
					when={props.canEdit}
					fallback={
						<Show when={p().checked}>
							<Pill icon={Check} tone="success">
								{m.bib_doc_checked()}
							</Pill>
						</Show>
					}
				>
					<Button
						variant="outline"
						size="sm"
						class="doc-check"
						aria-pressed={p().checked}
						aria-label={m.bib_doc_checked_label({ number: p().number })}
						disabled={saving() || editing()}
						onClick={() => void check(!p().checked)}
					>
						<Show when={p().checked} fallback={<span class="doc-check-box" />}>
							<Icon name="check" size={16} />
						</Show>
						{m.bib_doc_checked()}
					</Button>
				</Show>
			</div>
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
			<Show when={props.canEdit && !p().checked && !editing()}>
				<Button
					class="doc-check-next"
					disabled={saving()}
					onClick={async () => {
						const page = p()
						if (await check(true)) props.onChecked(page)
					}}
				>
					<Icon name="check" size={16} />
					{m.bib_doc_check_next()}
				</Button>
			</Show>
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
