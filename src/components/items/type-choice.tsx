// Type choice for quick add: one segment per active type (depth first, so
// subtypes follow their parent), phone-friendly and keyboard operable.
import { SegmentedControl } from '@serkonda7/solid-components'
import { createMemo } from 'solid-js'
import { typeIconGlyph } from '~/lib/item-types/icons'
import { flattenTree, type TreeNode } from '~/lib/item-types/tree'
import { m } from '~/paraglide/messages'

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
		<div class="grid gap-2">
			<span id={`${props.name}-label`} class="text-sm font-medium">
				{m.item_field_type()}
				<span aria-hidden="true" class="text-destructive">
					{' '}
					*
				</span>
				<span class="sr-only"> ({m.field_required_mark()})</span>
			</span>
			<SegmentedControl
				name={props.name}
				labelledBy={`${props.name}-label`}
				layout="grid"
				class="[--segmented-control-min-width:9rem]"
				options={flat().map((t) => ({
					value: t.id,
					label: `${typeIconGlyph(t.icon)} ${t.name}`,
				}))}
				value={props.value ?? undefined}
				disabled={props.disabled}
				onChange={props.onChange}
			/>
			<p id={`${props.name}-error`} class="text-sm font-medium text-destructive empty:hidden">
				{props.error ?? ''}
			</p>
		</div>
	)
}
