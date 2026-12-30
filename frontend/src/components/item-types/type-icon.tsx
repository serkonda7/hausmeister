import {
	isBuiltinTypeIcon,
	isTypeIcon,
	typeIconUrl,
	uploadedTypeIconKind,
} from 'shared/src/item-types/icons'
import { Match, Switch } from 'solid-js'
import { Icon } from '~/components/ui/icons'

type IconValue = string | null | undefined

export function TypeIcon(props: { name: IconValue; size?: number; class?: string }) {
	const name = () => (isTypeIcon(props.name) ? props.name : 'box')
	const builtin = () => {
		const n = name()
		return isBuiltinTypeIcon(n) ? n : undefined
	}
	const size = () => props.size ?? 20
	const className = () => (props.class ? `icon ${props.class}` : 'icon')
	return (
		<Switch
			fallback={
				<svg
					aria-hidden="true"
					class={className()}
					width={size()}
					height={size()}
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<use href={`${typeIconUrl(name())}#icon`} />
				</svg>
			}
		>
			<Match when={builtin()} keyed>
				{(n) => <Icon name={n} size={props.size} class={props.class} />}
			</Match>
			<Match when={uploadedTypeIconKind(name()) === 'color'}>
				<img
					alt=""
					class={className()}
					width={size()}
					height={size()}
					src={typeIconUrl(name())}
				/>
			</Match>
			{/* The image is only the shape; the colour is the text's. */}
			<Match when={uploadedTypeIconKind(name()) === 'mono'}>
				<svg
					aria-hidden="true"
					class={`${className()} type-icon-mono`}
					width={size()}
					height={size()}
					style={{ 'mask-image': `url("${typeIconUrl(name())}")` }}
				/>
			</Match>
		</Switch>
	)
}

export function typeIconOf(name: IconValue) {
	return (props: { size?: number }) => <TypeIcon name={name} size={props.size} />
}
