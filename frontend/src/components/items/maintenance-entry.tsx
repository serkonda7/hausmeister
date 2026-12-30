// One entry of the maintenance history, on the item and on the maintenance page.
import { DropdownMenu } from '@serkonda7/solid-components'
import { fileUrl } from 'shared/src/attachments/rules'
import { formatCents, formatIsoDay } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { For, type JSX, Show } from 'solid-js'
import { buttonVariants } from '~/components/ui/button'
import { Icon, iconOf } from '~/components/ui/icons'
import type { MaintenanceEntry } from './maintenance-dialog'

export function MaintenanceHistoryEntry(props: {
	entry: MaintenanceEntry & { dueOn: string; actor: string | null }
	/** Above the entry, e.g. a link to its item. */
	heading?: JSX.Element
	onEdit: () => void
	onDelete: () => void
}) {
	return (
		<div class="stack gap-1">
			<div class="row maintenance-head">
				<div class="stack grow gap-1">
					{props.heading}
					<div class="cluster">
						<strong class="break">
							{formatIsoDay(props.entry.completedOn)} · {props.entry.title}
						</strong>
						<Show when={props.entry.costCents !== null}>
							{formatCents(props.entry.costCents ?? 0)}
						</Show>
					</div>
					<p class="hint">
						{props.entry.actor ?? m.history_unknown_actor()}
						<Show when={props.entry.dueOn !== props.entry.completedOn}>
							{' '}
							· {m.maintenance_due()} {formatIsoDay(props.entry.dueOn)}
						</Show>
					</p>
				</div>
				<DropdownMenu
					class={buttonVariants({ variant: 'ghost', size: 'icon' })}
					ariaLabel={m.maintenance_entry_actions({
						title: props.entry.title,
						date: formatIsoDay(props.entry.completedOn),
					})}
					title={m.item_actions()}
					items={[
						{
							label: m.maintenance_entry_edit(),
							icon: iconOf('pencil'),
							onSelect: () => props.onEdit(),
						},
						{
							label: m.maintenance_entry_delete(),
							icon: iconOf('trash'),
							danger: true,
							onSelect: () => props.onDelete(),
						},
					]}
				>
					<Icon name="dots-vertical" size={16} />
				</DropdownMenu>
			</div>
			<Show when={props.entry.note}>
				<p class="break">{props.entry.note}</p>
			</Show>
			<For each={props.entry.documents}>
				{(d) => (
					<a
						class="link break"
						href={fileUrl(d.id)}
						target="_blank"
						rel="noopener noreferrer"
					>
						{d.name}
					</a>
				)}
			</For>
		</div>
	)
}
