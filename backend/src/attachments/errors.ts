import type { AttachmentErrorCode } from 'shared/src/attachments/rules'
import { HttpError } from '../http/errors'

/** A rejected upload or attachment change (the UI maps the code to German). */
export class AttachmentError extends HttpError {
	constructor(status: 400 | 403 | 404 | 413 | 415 | 422 | 503, code: AttachmentErrorCode) {
		super(status, code)
		this.name = 'AttachmentError'
	}
}
