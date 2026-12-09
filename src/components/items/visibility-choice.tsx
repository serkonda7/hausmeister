// Household / private choice with a plain-language explanation.
// Household-owned items cannot be private (HOUSEHOLD_PRIVATE).
import { SegmentedControl } from '@serkonda7/solid-components'
import { Show } from 'solid-js'
import { m } from '~/paraglide/messages'

export function VisibilityChoice(props: {
	name: string
	value: 'household' | 'private'
	onChange: (v: 'household' | 'private') => void
	householdOwned: boolean
	disabled?: boolean
}) {
	return (
		<div class="grid content-start gap-2">
			<span id={`${props.name}-label`} class="text-sm font-medium">
				{m.item_field_visibility()}
			</span>
			<SegmentedControl
				name={props.name}
				labelledBy={`${props.name}-label`}
				class="justify-self-start"
				options={[
					{ value: 'household', label: m.item_visibility_household_short() },
					{
						value: 'private',
						label: m.item_visibility_private_short(),
						disabled: props.householdOwned,
					},
				]}
				value={props.value}
				disabled={props.disabled}
				onChange={props.onChange}
			/>
			<p class="text-sm text-muted-foreground">
				{props.value === 'private'
					? m.items_visibility_private()
					: m.items_visibility_household()}
			</p>
			<Show when={props.householdOwned}>
				<p class="text-sm text-muted-foreground">{m.item_visibility_household_hint()}</p>
			</Show>
		</div>
	)
}
