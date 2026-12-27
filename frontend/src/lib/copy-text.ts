import { showToast } from '~/components/ui/toast'

/**
 * Copies to the clipboard and says so. False when that is not possible (no
 * clipboard without HTTPS): the caller then lets the user select the text.
 */
export async function copyText(
	text: string,
	message: { copied: string; failed?: string },
): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text)
	} catch {
		if (message.failed) showToast({ title: message.failed, variant: 'error' })
		return false
	}
	showToast({ title: message.copied, variant: 'success' })
	return true
}
