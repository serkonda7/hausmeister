// One entry of the maintenance history, on the item and on the maintenance page.
import { fileUrl } from 'shared/src/attachments/rules'
import { formatCents, formatIsoDay } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { For, type JSX, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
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
			<div class="cluster gap-2">
				<Button variant="ghost" size="sm" onClick={props.onEdit}>
					{m.maintenance_entry_edit()}
				</Button>
				<Button variant="ghost" size="sm" onClick={props.onDelete}>
					{m.maintenance_entry_delete()}
				</Button>
			</div>
		</div>
	)
}
