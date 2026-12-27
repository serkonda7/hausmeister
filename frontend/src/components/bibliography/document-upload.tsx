// Uploads the scanned PDF of a bibliography entry, which starts the text recognition.
import { SegmentedControl } from '@serkonda7/solid-components'
import { MAX_PDF_BYTES, type OcrScript } from 'shared/src/bibliography/document'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, onCleanup, onMount, Show } from 'solid-js'
import { uploadDocument } from '~/components/attachments/upload-client'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { showToast } from '~/components/ui/toast'

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

export function DocumentUpload(props: { entryId: string }) {
	const { write, busy } = useSiteWrite()
	const [script, setScript] = createSignal<OcrScript>('roman')
	/** The part already sent, 0 to 1. */
	const [sent, setSent] = createSignal(0)

	const upload = (file: File) =>
		write(async () => {
			setSent(0)
			if (!isPdf(file)) throw new Error('ATTACHMENTS_PDF_INVALID')
			const r = await uploadDocument(props.entryId, script(), file, setSent)
			if (!r.ok) throw r.error
		})

	// The whole window takes the file, so a near miss doesn't open the PDF instead.
	const [dragging, setDragging] = createSignal(false)
	const onDragOver = (e: DragEvent) => {
		if (!e.dataTransfer?.types.includes('Files')) return
		e.preventDefault()
		e.dataTransfer.dropEffect = busy() ? 'none' : 'copy'
		setDragging(!busy())
	}
	const onDragLeave = (e: DragEvent) => {
		// Null: the pointer left the window, not just one element.
		if (!e.relatedTarget) setDragging(false)
	}
	const onDrop = (e: DragEvent) => {
		setDragging(false)
		if (!e.dataTransfer?.types.includes('Files')) return
		e.preventDefault()
		if (busy()) return
		const [file, ...others] = e.dataTransfer.files
		if (others.length) showToast({ title: m.bib_doc_drop_single(), variant: 'error' })
		else if (file) void upload(file)
	}
	onMount(() => {
		window.addEventListener('dragover', onDragOver)
		window.addEventListener('dragleave', onDragLeave)
		window.addEventListener('drop', onDrop)
		onCleanup(() => {
			window.removeEventListener('dragover', onDragOver)
			window.removeEventListener('dragleave', onDragLeave)
			window.removeEventListener('drop', onDrop)
		})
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
			<Show when={dragging()}>
				<div class="page-drop" aria-hidden="true">
					<Icon name="upload" size={32} />
					{m.attachments_drop_now()}
				</div>
			</Show>
		</div>
	)
}
