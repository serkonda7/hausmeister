import { isBuiltinTypeIcon, isTypeIcon } from 'shared/src/item-types/icons'
import { Show } from 'solid-js'
import { Icon } from '~/components/ui/icons'

type IconValue = string | null | undefined

export function TypeIcon(props: { name: IconValue; size?: number; class?: string }) {
	const builtin = () => {
		const name = props.name
		if (!isTypeIcon(name)) return 'box'
		return isBuiltinTypeIcon(name) ? name : undefined
	}
	return (
		<Show
			when={builtin()}
			keyed
			fallback={
				<svg
					aria-hidden="true"
					class={props.class ? `icon ${props.class}` : 'icon'}
					width={props.size ?? 20}
					height={props.size ?? 20}
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<use href={`/api/v1/type-icons/${props.name}#icon`} />
				</svg>
			}
		>
			{(name) => <Icon name={name} size={props.size} class={props.class} />}
		</Show>
	)
}

export function typeIconOf(name: IconValue) {
	return (props: { size?: number }) => <TypeIcon name={name} size={props.size} />
}
