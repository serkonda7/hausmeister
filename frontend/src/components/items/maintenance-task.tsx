// An open task's due date and interval, and whether it can be completed; shared by the item and the maintenance page.
import { formatIsoDay, isoDayInBerlin } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { addDays, maintenanceNoticeDays } from 'shared/src/reminders'
import { Button } from '~/components/ui/button'
import { Pill } from '~/components/ui/pill'
import type { MaintenanceTask } from './maintenance-dialog'

export function DuePill(props: { task: MaintenanceTask }) {
	const overdue = () => props.task.dueOn < isoDayInBerlin()
	const soon = () =>
		props.task.dueOn <=
		addDays(isoDayInBerlin(), maintenanceNoticeDays(props.task.every, props.task.unit))
	return (
		<Pill variant={soon() ? 'accent' : 'neutral'} tone={overdue() ? 'destructive' : undefined}>
			{overdue() ? m.maintenance_overdue() : m.maintenance_due()}{' '}
			{formatIsoDay(props.task.dueOn)}
		</Pill>
	)
}

export function intervalText(t: Pick<MaintenanceTask, 'every' | 'unit'>) {
	if (t.every === 0) return m.maintenance_once()
	if (t.every === 1) return t.unit === 'months' ? m.maintenance_monthly() : m.maintenance_daily()
	return m.maintenance_interval({
		count: t.every,
		unit: t.unit === 'months' ? m.maintenance_months() : m.maintenance_days(),
	})
}

/** Complete and postpone. */
export function TaskActions(props: {
	task: MaintenanceTask
	onAction: (action: 'complete' | 'postpone') => void
}) {
	return (
		<>
			<Button
				variant="secondary"
				disabled={props.task.lastCompletedOn === isoDayInBerlin()}
				onClick={() => props.onAction('complete')}
			>
				{m.maintenance_complete()}
			</Button>
			<Button variant="outline" onClick={() => props.onAction('postpone')}>
				{m.maintenance_postpone()}
			</Button>
		</>
	)
}
