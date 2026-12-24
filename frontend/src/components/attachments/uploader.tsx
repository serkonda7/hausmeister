// Uploader for an item's attachments (the queue itself: upload-queue.tsx).
//
//   <AttachmentUploader itemId={id} level={level} />                       // kind picker
//   <AttachmentUploader itemId={id} level={level} kinds={["photo"]} />     // photos only
import { useQueryClient } from '@tanstack/solid-query'
import type { Level } from 'backend/src/authz/levels'
import type { SerializedAttachment } from 'backend/src/authz/serialize'
import { ATTACHMENT_KINDS, type AttachmentKind } from 'shared/src/attachments/rules'
import { Show } from 'solid-js'
import { canEditAttachments } from './format'
import { attachmentsQueryKey } from './queries'
import { uploadFile } from './upload-client'
import { UploadQueue } from './upload-queue'

export function AttachmentUploader(props: {
	itemId: string
	/** The caller's level on the item; renders nothing below `edit`. */
	level: Level
	/** Kinds to offer (default: all). The first is preselected unless `defaultKind`. */
	kinds?: readonly AttachmentKind[]
	defaultKind?: AttachmentKind
	onUploaded?: (a: SerializedAttachment) => void
	onBusyChange?: (busy: boolean) => void
	class?: string
}) {
	const qc = useQueryClient()
	return (
		<Show when={canEditAttachments(props.level)}>
			<UploadQueue
				kinds={props.kinds ?? ATTACHMENT_KINDS}
				defaultKind={props.defaultKind}
				onBusyChange={props.onBusyChange}
				class={props.class}
				upload={async (file, kind, onProgress) => {
					const r = await uploadFile(props.itemId, kind, file, onProgress)
					if (r.ok) {
						await qc.invalidateQueries({ queryKey: attachmentsQueryKey(props.itemId) })
						props.onUploaded?.(r.attachment)
					}
					return r
				}}
			/>
		</Show>
	)
}
