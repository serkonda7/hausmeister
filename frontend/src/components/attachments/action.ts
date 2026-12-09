import { goToLogin, isSignedOutError } from 'shared/src/error-text'
import { showToast } from '~/components/ui/toast'
import { attachmentErrorText } from './errors'

/** Like runAction (frontend/src/lib/run-action.ts), with the attachment error texts. */
export async function runAttachmentAction<T>(
	fn: () => Promise<T>,
	success?: string,
): Promise<T | undefined> {
	try {
		const r = await fn()
		if (success) showToast({ title: success, variant: 'success' })
		return r
	} catch (err) {
		if (isSignedOutError(err)) {
			goToLogin()
			return undefined
		}
		showToast({ title: attachmentErrorText(err), variant: 'error' })
		return undefined
	}
}
