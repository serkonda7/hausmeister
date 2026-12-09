// Everything attachment-related for an item page in one block: photos with
// the uploader, receipts (only shown from `edit`), manuals, other files.
//
//   <ItemAttachments itemId={item.id} level={item.level} />
import { useQuery } from '@tanstack/solid-query'
import type { Level } from 'backend/src/authz/levels'
import type { AttachmentKind } from 'shared/src/attachments/rules'
import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'
import { AttachmentFileList } from './file-list'
import { canEditAttachments } from './format'
import { PhotoGallery } from './gallery'
import { attachmentsQuery } from './queries'
import { AttachmentUploader } from './uploader'

export function ItemAttachments(props: { itemId: string; level: Level }) {
	const q = useQuery(() => attachmentsQuery(props.itemId))
	const has = (kind: AttachmentKind) => (q.data?.attachments ?? []).some((a) => a.kind === kind)
	const editable = () => canEditAttachments(props.level)
	return (
		<div class="stack gap-6">
			<section class="stack">
				<h2 class="section-title">{m.attachments_photos()}</h2>
				<PhotoGallery itemId={props.itemId} level={props.level} />
			</section>
			<Show when={editable()}>
				<section class="stack">
					<h2 class="section-title">{m.attachments_receipts()}</h2>
					<p class="fine-print">{m.attachments_receipts_hint()}</p>
					<AttachmentFileList itemId={props.itemId} level={props.level} kind="receipt" />
				</section>
			</Show>
			<Show when={editable() || has('manual')}>
				<section class="stack">
					<h2 class="section-title">{m.attachments_manuals()}</h2>
					<AttachmentFileList itemId={props.itemId} level={props.level} kind="manual" />
				</section>
			</Show>
			<Show when={has('other')}>
				<section class="stack">
					<h2 class="section-title">{m.attachments_others()}</h2>
					<AttachmentFileList itemId={props.itemId} level={props.level} kind="other" />
				</section>
			</Show>
			<AttachmentUploader itemId={props.itemId} level={props.level} />
		</div>
	)
}
