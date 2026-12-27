// Uploading the scanned PDF of a bibliography entry, by button or by dropping it.
import type { OcrScript } from 'shared/src/bibliography/document'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, onCleanup, onMount } from 'solid-js'
import { uploadDocument } from '~/components/attachments/upload-client'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { showToast } from '~/components/ui/toast'
import { type LeaveText, useUnsavedChanges } from '~/components/unsaved-changes'

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

/** Leaving during the upload asks with `leaveText`, then cancels it. */
export function useDocumentUpload(entryId: string, leaveText: LeaveText) {
	const { write, busy } = useSiteWrite()
	/** The part already sent, 0 to 1. */
	const [sent, setSent] = createSignal(0)
	const left = new AbortController()
	onCleanup(() => left.abort())
	useUnsavedChanges(busy, () => leaveText)

	const upload = (file: File, script: OcrScript) =>
		write(
			async () => {
				setSent(0)
				if (!isPdf(file)) throw new Error('ATTACHMENTS_PDF_INVALID')
				const r = await uploadDocument(entryId, script, file, setSent, left.signal)
				if (!r.ok) throw r.error
			},
			{ onError: () => left.signal.aborted },
		)
	const progressText = () =>
		sent() < 1
			? m.bib_doc_uploading({ percent: Math.round(sent() * 100) })
			: m.bib_doc_checking()
	return { upload, busy, sent, progressText }
}

/**
 * Takes one file dropped where `targetAt` answers something. Listens on the whole
 * window, so a near miss doesn't open the PDF instead.
 */
export function useFileDrop<T extends string>(opts: {
	disabled: () => boolean
	targetAt: (e: DragEvent) => T | undefined
	onFile: (file: File, target: T) => void
}) {
	const [dragging, setDragging] = createSignal(false)
	const [over, setOver] = createSignal<string>()
	const stop = () => {
		setDragging(false)
		setOver(undefined)
	}
	const onDragOver = (e: DragEvent) => {
		if (!e.dataTransfer?.types.includes('Files')) return
		e.preventDefault()
		const target = opts.disabled() ? undefined : opts.targetAt(e)
		e.dataTransfer.dropEffect = target ? 'copy' : 'none'
		setDragging(!opts.disabled())
		setOver(() => target)
	}
	const onDragLeave = (e: DragEvent) => {
		// Null: the pointer left the window, not just one element.
		if (!e.relatedTarget) stop()
	}
	const onDrop = (e: DragEvent) => {
		const target = opts.targetAt(e)
		stop()
		if (!e.dataTransfer?.types.includes('Files')) return
		e.preventDefault()
		if (opts.disabled() || !target) return
		const [file, ...others] = e.dataTransfer.files
		if (others.length) showToast({ title: m.bib_doc_drop_single(), variant: 'error' })
		else if (file) opts.onFile(file, target)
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
	return { dragging, over }
}
