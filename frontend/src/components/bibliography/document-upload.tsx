// Uploads the scanned PDF of a bibliography entry, which starts the text recognition.
import { SegmentedControl } from '@serkonda7/solid-components'
import { MAX_PDF_BYTES, type OcrScript } from 'shared/src/bibliography/document'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { useDocumentUpload, useFileDrop } from './use-document-upload'

export function DocumentUpload(props: { entryId: string }) {
	const { upload, busy, progressText } = useDocumentUpload(props.entryId, {
		label: m.bib_doc_leave(),
		question: m.bib_doc_leave_question(),
	})
	const [script, setScript] = createSignal<OcrScript>('roman')
	const { dragging } = useFileDrop({
		disabled: busy,
		targetAt: () => 'page',
		onFile: (file) => void upload(file, script()),
	})

	let fileInput!: HTMLInputElement

	return (
		<div class="stack gap-3 inline-fields">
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
			</div>
			<Button class="self-start" disabled={busy()} onClick={() => fileInput.click()}>
				<Icon name="upload" size={16} />
				{m.bib_doc_upload()}
			</Button>
			<p class="hint wide-only">{m.bib_doc_drop_hint()}</p>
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
					if (file) void upload(file, script())
				}}
			/>
			<p class="hint" role="status">
				{busy() ? progressText() : m.bib_doc_file_hint({ max: MAX_PDF_BYTES / 1_000_000 })}
			</p>
			<Show when={dragging()}>
				<div class="page-drop" aria-hidden="true">
					<Icon name="upload" size={32} />
					{m.attachments_drop_now()}
				</div>
			</Show>
		</div>
	)
}
