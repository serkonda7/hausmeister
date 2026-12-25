// Uploads the scanned PDF of a bibliography entry, which starts the text recognition.
import { SegmentedControl } from '@serkonda7/solid-components'
import { MAX_PDF_BYTES, type OcrScript } from 'shared/src/bibliography/document'
import { m } from 'shared/src/paraglide/messages'
import { createSignal } from 'solid-js'
import { uploadDocument } from '~/components/attachments/upload-client'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'

export function DocumentUpload(props: { entryId: string }) {
	const { write, busy } = useSiteWrite()
	const [script, setScript] = createSignal<OcrScript>('roman')
	/** The part already sent, 0 to 1. */
	const [sent, setSent] = createSignal(0)

	const upload = (file: File) =>
		write(async () => {
			setSent(0)
			const r = await uploadDocument(props.entryId, script(), file, setSent)
			if (!r.ok) throw r.error
		})

	let fileInput!: HTMLInputElement

	return (
		<div class="stack gap-3 inline-fields">
			<p class="hint">{m.bib_doc_upload_intro()}</p>
			<div class="stack">
				<span id="doc-script" class="label-text">
					{m.bib_doc_script()}
				</span>
				<SegmentedControl
					labelledBy="doc-script"
					class="self-start"
					options={[
						{ value: 'roman', label: m.bib_doc_script_roman() },
						{ value: 'fraktur', label: m.bib_doc_script_fraktur() },
					]}
					value={script()}
					onChange={setScript}
				/>
				<p class="hint">{m.bib_doc_script_hint()}</p>
			</div>
			<Button class="self-start" disabled={busy()} onClick={() => fileInput.click()}>
				<Icon name="upload" size={16} />
				{m.bib_doc_upload()}
			</Button>
			<input
				ref={fileInput}
				type="file"
				accept="application/pdf,.pdf"
				class="sr-only"
				tabIndex={-1}
				aria-hidden="true"
				onChange={(e) => {
					const file = e.currentTarget.files?.[0]
					e.currentTarget.value = ''
					if (file) void upload(file)
				}}
			/>
			<p class="hint" role="status">
				{busy()
					? sent() < 1
						? m.bib_doc_uploading({ percent: Math.round(sent() * 100) })
						: m.bib_doc_checking()
					: m.bib_doc_file_hint({ max: MAX_PDF_BYTES / 1_000_000 })}
			</p>
		</div>
	)
}
