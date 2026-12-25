// German text for attachment error codes; actionErrorText (~/lib/run-action.ts) falls back to the other mappings.
import type { AttachmentErrorCode } from 'shared/src/attachments/rules'
import { MAX_PDF_BYTES, MAX_PDF_PAGES } from 'shared/src/bibliography/document'
import { errorCode } from 'shared/src/error-text'
import { m } from 'shared/src/paraglide/messages'

const TEXT: Record<AttachmentErrorCode | 'NETWORK' | 'SERVER', () => string> = {
	ATTACHMENTS_TOO_LARGE: m.attachments_error_too_large,
	ATTACHMENTS_EMPTY: m.attachments_error_empty,
	ATTACHMENTS_TYPE_REJECTED: m.attachments_error_type,
	ATTACHMENTS_HEIC_UNSUPPORTED: m.attachments_error_heic,
	ATTACHMENTS_IMAGE_TOO_LARGE: m.attachments_error_image_too_large,
	ATTACHMENTS_IMAGE_INVALID: m.attachments_error_image_invalid,
	ATTACHMENTS_KIND_MISMATCH: m.attachments_error_kind_mismatch,
	ATTACHMENTS_BAD_REQUEST: m.attachments_error_bad_request,
	ATTACHMENTS_ORDER_INVALID: m.attachments_error_order,
	ATTACHMENTS_NOT_PHOTO: m.attachments_error_not_photo,
	ATTACHMENTS_NOT_FOUND: m.attachments_error_not_found,
	ATTACHMENTS_FORBIDDEN: m.attachments_error_forbidden,
	ATTACHMENTS_PDF_TOO_LARGE: () => m.bib_doc_error_too_large({ max: MAX_PDF_BYTES / 1_000_000 }),
	ATTACHMENTS_PDF_INVALID: m.bib_doc_error_invalid,
	ATTACHMENTS_PDF_PAGES: () => m.bib_doc_error_pages({ max: MAX_PDF_PAGES }),
	ATTACHMENTS_OCR_UNAVAILABLE: m.bib_doc_error_unavailable,
	NETWORK: m.attachments_error_network,
	SERVER: m.attachments_error_server,
}

/** German text when the error carries an attachment or upload code. */
export function attachmentErrorText(err: unknown): string | undefined {
	return TEXT[errorCode(err) as keyof typeof TEXT]?.()
}
