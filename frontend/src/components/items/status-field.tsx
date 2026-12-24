import { isGoneStatus, ITEM_STATUSES, type ItemStatus } from 'shared/src/items/constants'
import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'
import { Combobox } from '~/components/ui/combobox'
import { statusLabel } from '~/lib/items/labels'

export function StatusField(props: {
	id: string
	initial: ItemStatus
	canManage: boolean
	value: ItemStatus
	onChange: (status: ItemStatus) => void
}) {
	const allowed = (s: ItemStatus) =>
		s === props.initial || props.canManage || (!isGoneStatus(s) && !isGoneStatus(props.initial))
	return (
		<div class="stack">
			<label for={props.id} class="label-text">
				{m.item_field_status()}
			</label>
			<Combobox
				id={props.id}
				value={props.value}
				options={ITEM_STATUSES.filter(allowed).map((s) => ({
					value: s,
					label: statusLabel(s),
					detail: isGoneStatus(s) ? m.item_status_gone_hint() : '',
				}))}
				onChange={(s) => s && props.onChange(s as ItemStatus)}
			/>
			<Show when={!props.canManage}>
				<p class="hint">{m.item_status_manage_hint()}</p>
			</Show>
		</div>
	)
}
