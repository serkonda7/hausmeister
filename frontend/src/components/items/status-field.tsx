import {
	isGoneStatus,
	ITEM_STATUSES,
	type ItemStatus,
	statusFitsLoan,
} from 'shared/src/items/constants'
import type { ItemDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'
import { Combobox } from '~/components/ui/combobox'
import { statusLabel } from '~/lib/items/labels'

export function StatusField(props: {
	id: string
	detail: ItemDetail
	/** What the form started with, when newer than `detail`. */
	initial?: ItemStatus
	value: ItemStatus
	onChange: (status: ItemStatus) => void
}) {
	const initial = () => props.initial ?? props.detail.item.status
	const canManage = () => props.detail.permissions.canManage
	const allowed = (s: ItemStatus) =>
		s === initial() ||
		((canManage() || (!isGoneStatus(s) && !isGoneStatus(initial()))) &&
			(!props.detail.lent || statusFitsLoan(s, props.detail.type.tracking)))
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
			<Show when={props.detail.lent && props.detail.type.tracking === 'individual'}>
				<p class="hint">{m.item_status_lent_hint()}</p>
			</Show>
			<Show when={!canManage()}>
				<p class="hint">{m.item_status_manage_hint()}</p>
			</Show>
		</div>
	)
}
