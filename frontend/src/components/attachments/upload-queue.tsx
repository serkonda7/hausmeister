// Picking and uploading files: "Foto aufnehmen" opens the rear camera, "Dateien
// auswählen" picks several files, desktop adds drag and drop. One request per file
// (two at a time), with progress, a German error per file, and retry.
// Used by the item attachments (uploader.tsx) and the site photos.
import { SegmentedControl } from '@serkonda7/solid-components'
import { ACCEPT_ATTR, type AttachmentKind } from 'shared/src/attachments/rules'
import { goToLogin, isSignedOutError } from 'shared/src/error-text'
import { m } from 'shared/src/paraglide/messages'
import {
	createEffect,
	createSignal,
	createUniqueId,
	For,
	type JSX,
	onCleanup,
	Show,
} from 'solid-js'
import { createStore, produce } from 'solid-js/store'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { uploadLeaveText, useUnsavedChanges } from '~/components/unsaved-changes'
import { cn } from '~/lib/cn'
import { actionErrorText } from '~/lib/run-action'
import { formatBytes, KIND_LABEL } from './format'
import type { UploadFailure } from './upload-client'

type Status = 'waiting' | 'preparing' | 'uploading' | 'processing' | 'done' | 'error'
type Entry = {
	id: number
	file: File
	kind: AttachmentKind
	status: Status
	progress: number
	error?: string
}

const PARALLEL = 2
let nextId = 1

export function UploadQueue(props: {
	/** Kinds to offer. The first is preselected unless `defaultKind`. */
	kinds: readonly AttachmentKind[]
	defaultKind?: AttachmentKind
	/** Uploads one file and refreshes what shows it. */
	upload: (
		file: File,
		kind: AttachmentKind,
		onProgress: (sentFraction: number) => void,
	) => Promise<{ ok: true } | UploadFailure>
	onBusyChange?: (busy: boolean) => void
	class?: string
}) {
	const kinds = () => props.kinds
	const idBase = createUniqueId()
	const [kind, setKind] = createSignal<AttachmentKind>(props.defaultKind ?? kinds()[0] ?? 'photo')
	const [entries, setEntries] = createStore<Entry[]>([])
	createEffect(() =>
		props.onBusyChange?.(entries.some((e) => e.status !== 'done' && e.status !== 'error')),
	)
	const [dragging, setDragging] = createSignal(false)
	let active = 0
	let signedOut = false
	// Leaving drops the files still waiting.
	let disposed = false
	onCleanup(() => (disposed = true))
	// Failed files count too: they can be retried until they are removed from the list.
	useUnsavedChanges(() => entries.some((e) => e.status !== 'done'), uploadLeaveText)

	const update = (id: number, patch: Partial<Entry>) => setEntries((e) => e.id === id, patch)

	function add(files: FileList | File[] | null) {
		if (!files) return
		const k = kind()
		const list = [...files].map<Entry>((file) => ({
			id: nextId++,
			file,
			kind: k,
			status: 'waiting',
			progress: 0,
		}))
		setEntries(produce((e) => e.push(...list)))
		pump()
	}

	function pump() {
		while (!disposed && active < PARALLEL) {
			const next = entries.find((e) => e.status === 'waiting')
			if (!next) return
			active++
			update(next.id, { status: 'preparing' })
			const id = next.id
			void run(id)
				.catch(() =>
					update(id, { status: 'error', error: actionErrorText(new Error('SERVER')) }),
				)
				.finally(() => {
					active--
					pump()
				})
		}
	}

	async function run(id: number) {
		const entry = entries.find((e) => e.id === id)
		if (!entry) return
		const r = await props.upload(entry.file, entry.kind, (p) =>
			update(
				id,
				p >= 1
					? { status: 'processing', progress: 1 }
					: { status: 'uploading', progress: p },
			),
		)
		if (r.ok) {
			update(id, { status: 'done', progress: 1 })
			setTimeout(() => setEntries((e) => e.filter((x) => x.id !== id)), 2500)
			return
		}
		const error = actionErrorText(r.error)
		update(id, { status: 'error', error })
		if (!isSignedOutError(r.error) || disposed) return
		// The files stay retryable if the user declines to leave; ask only once.
		setEntries((e) => e.status === 'waiting', { status: 'error', error })
		if (signedOut) return
		signedOut = true
		goToLogin()
	}

	function retry(id: number) {
		signedOut = false
		update(id, { status: 'waiting', progress: 0, error: undefined })
		pump()
	}

	const dismiss = (id: number) => setEntries((e) => e.filter((x) => x.id !== id))

	const onDrop: JSX.EventHandler<HTMLDivElement, DragEvent> = (e) => {
		e.preventDefault()
		setDragging(false)
		add(e.dataTransfer?.files ?? null)
	}

	const statusText = (e: Entry) => {
		switch (e.status) {
			case 'waiting':
				return m.attachments_status_waiting()
			case 'preparing':
				return m.attachments_status_preparing()
			case 'uploading':
				return m.attachments_status_uploading({ percent: Math.round(e.progress * 100) })
			case 'processing':
				return m.attachments_status_processing()
			case 'done':
				return m.attachments_status_done()
			default:
				return e.error ?? ''
		}
	}

	let cameraInput!: HTMLInputElement
	let fileInput!: HTMLInputElement

	return (
		<div class={cn('stack gap-3', props.class)} data-testid="attachment-uploader">
			<Show when={kinds().length > 1}>
				<div class="stack gap-1">
					<span id={`${idBase}-kind`} class="label-text">
						{m.attachments_upload_as()}
					</span>
					<SegmentedControl
						labelledBy={`${idBase}-kind`}
						layout="grid"
						options={kinds().map((k) => ({ value: k, label: KIND_LABEL[k]() }))}
						value={kind()}
						onChange={setKind}
					/>
				</div>
			</Show>
			{/* Drop target only; the buttons inside are the accessible way in. */}
			<div
				class={cn('dropzone', dragging() && 'dropzone-active')}
				onDragEnter={(e) => {
					e.preventDefault()
					setDragging(true)
				}}
				onDragOver={(e) => e.preventDefault()}
				onDragLeave={(e) => {
					if (e.currentTarget === e.target) setDragging(false)
				}}
				onDrop={onDrop}
			>
				<div class="cluster dropzone-buttons">
					<Show when={kind() !== 'manual'}>
						<Button type="button" onClick={() => cameraInput.click()}>
							{m.attachments_take_photo()}
						</Button>
					</Show>
					<Button type="button" variant="outline" onClick={() => fileInput.click()}>
						{m.attachments_pick_files()}
					</Button>
				</div>
				<p class="hint wide-only">
					{dragging() ? m.attachments_drop_now() : m.attachments_drop_hint()}
				</p>
				<p class="fine-print">
					{kinds().every((k) => k === 'photo')
						? m.attachments_limits_hint_photo()
						: m.attachments_limits_hint()}
				</p>
				<input
					ref={cameraInput}
					type="file"
					accept="image/*"
					capture="environment"
					class="sr-only"
					tabIndex={-1}
					aria-hidden="true"
					data-testid="attachment-camera-input"
					onChange={(e) => {
						add(e.currentTarget.files)
						e.currentTarget.value = ''
					}}
				/>
				<input
					ref={fileInput}
					type="file"
					multiple
					accept={ACCEPT_ATTR[kind()]}
					class="sr-only"
					tabIndex={-1}
					aria-hidden="true"
					data-testid="attachment-file-input"
					onChange={(e) => {
						add(e.currentTarget.files)
						e.currentTarget.value = ''
					}}
				/>
			</div>
			<Show when={entries.length > 0}>
				<ul class="stack" aria-label={m.attachments_queue_label()} aria-live="polite">
					<For each={entries}>
						{(e) => (
							<li class="file-entry gap-1" data-status={e.status}>
								<div class="split">
									<span class="truncate medium">
										{e.file.name || m.attachments_unnamed()}
									</span>
									<span class="no-shrink fine-print">
										{KIND_LABEL[e.kind]()} · {formatBytes(e.file.size)}
									</span>
								</div>
								<Show
									when={e.status !== 'error'}
									fallback={
										<div class="split">
											<span class="danger" role="alert">
												{e.error}
											</span>
											<span class="row">
												<Button
													size="sm"
													variant="outline"
													onClick={() => retry(e.id)}
												>
													{m.attachments_retry()}
												</Button>
												<Button
													size="sm"
													variant="ghost"
													aria-label={m.attachments_dismiss()}
													onClick={() => dismiss(e.id)}
												>
													<Icon name="x" size={16} />
												</Button>
											</span>
										</div>
									}
								>
									<div
										class="progress"
										role="progressbar"
										aria-valuemin={0}
										aria-valuemax={100}
										aria-valuenow={Math.round(e.progress * 100)}
									>
										<div
											class="progress-bar"
											style={{
												width: `${Math.round(e.progress * 100)}%`,
											}}
										/>
									</div>
									<span class="fine-print">{statusText(e)}</span>
								</Show>
							</li>
						)}
					</For>
				</ul>
			</Show>
		</div>
	)
}
