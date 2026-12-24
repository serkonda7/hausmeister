import { Link } from '@tanstack/solid-router'
import type { LinkedItem } from 'shared/src/items/types'
import { Show } from 'solid-js'
import { TypeIcon } from '~/components/item-types/type-icon'

/** The item a loan or transfer is about; a link only when the caller may see it. */
export function ItemTitleLink(props: { item: LinkedItem }) {
	return (
		<p class="medium">
			<TypeIcon name={props.item.typeIcon} class="icon-inline" />
			<Show when={props.item.visible} fallback={<span>{props.item.name}</span>}>
				<Link to="/items/$itemId" params={{ itemId: props.item.id }} class="hover-link">
					{props.item.name}
				</Link>
			</Show>
		</p>
	)
}
