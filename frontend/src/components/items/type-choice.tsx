// Type choice for quick add: one segment per active type (depth first, so
// subtypes follow their parent), phone-friendly and keyboard operable.
import { SegmentedControl } from '@serkonda7/solid-components'
import { flattenTree, type TreeNode } from 'shared/src/item-types/tree'
import { m } from 'shared/src/paraglide/messages'
import { createMemo } from 'solid-js'
import { iconOf } from '~/components/ui/icons'
import { typeIconName } from '~/lib/item-types/icons'

type TypeLike = { id: string; parentId: string | null; name: string; icon: string | null }

export function TypeChoice(props: {
	name: string
	types: readonly TreeNode<TypeLike>[]
	value: string | null
	onChange: (id: string) => void
	error?: string
	disabled?: boolean
}) {
	const flat = createMemo(() => flattenTree(props.types))
	return (
		<div class="stack">
			<span id={`${props.name}-label`} class="label-text">
				{m.item_field_type()}
				<span aria-hidden="true" class="danger">
					{' '}
					*
				</span>
				<span class="sr-only"> ({m.field_required_mark()})</span>
			</span>
			<SegmentedControl
				name={props.name}
				labelledBy={`${props.name}-label`}
				layout="grid"
				class="type-choice"
				options={flat().map((t) => ({
					value: t.id,
					label: t.name,
					icon: iconOf(typeIconName(t.icon)),
				}))}
				value={props.value ?? undefined}
				disabled={props.disabled}
				onChange={props.onChange}
			/>
			<p id={`${props.name}-error`} class="error-text medium">
				{props.error ?? ''}
			</p>
		</div>
	)
}
