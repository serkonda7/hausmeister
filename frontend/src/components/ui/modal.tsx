import { Modal as BaseModal, type ModalProps } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { onMount } from 'solid-js'

export type { ModalProps }

export function focusFirstField(body: HTMLElement) {
	const fields = body.querySelectorAll<HTMLElement>(
		'input:enabled:not([type="hidden"]), textarea:enabled',
	)
	for (const field of fields) {
		if (field.tabIndex < 0 || !field.checkVisibility()) continue
		field.focus()
		break
	}
}

function focusOnOpen(body: HTMLDivElement) {
	onMount(() => {
		if (!body.closest('dialog')?.querySelector('[autofocus]')) focusFirstField(body)
	})
}

export function Modal(props: ModalProps) {
	return (
		<BaseModal closeLabel={m.common_close()} {...props}>
			<div class="focus-scope" ref={focusOnOpen}>
				{props.children}
			</div>
		</BaseModal>
	)
}
