import { Modal as BaseModal, type ModalProps } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'

export type { ModalProps }

/** `Modal` from solid-components with the German close label. */
export function Modal(props: ModalProps) {
	return <BaseModal closeLabel={m.common_close()} {...props} />
}
