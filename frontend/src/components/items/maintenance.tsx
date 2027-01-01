import { DropdownMenu } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import type { Level } from 'backend/src/authz'
import { formatCents } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, Show } from 'solid-js'
import { unwrap } from 'solid-js/store'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon, iconOf } from '~/components/ui/icons'
import { maintenanceQuery } from '~/lib/maintenance/queries'
import { steadyData } from '~/lib/steady-data'
import { type MaintenanceAction, MaintenanceDialog } from './maintenance-dialog'
import { MaintenanceHistoryEntry } from './maintenance-entry'
import { DuePill, intervalText, TaskActions } from './maintenance-task'

export function Maintenance(props: { itemId: string; level: Level }) {
	const q = useQuery(() => maintenanceQuery(props.itemId))
	const data = steadyData(q)
	const [dialog, open] = createSignal<MaintenanceAction>()
	return (
		<section class="page-section">
			<div class="cluster">
				<h2 class="section-title push-left">{m.maintenance_title()}</h2>
				<div class="cluster gap-2">
					<Button
						variant="outline"
						disabled={!data()}
						onClick={() => open({ action: 'record' })}
					>
						{m.maintenance_record()}
					</Button>
					<Button
						variant="outline"
						disabled={!data()}
						onClick={() => open({ action: 'create' })}
					>
						{m.maintenance_add()}
					</Button>
				</div>
			</div>
			<Show when={q.isError}>
				<p class="error-text">{m.error_generic()}</p>
			</Show>
			<Show when={data()}>
				{(d) => (
					<>
						<For
							each={d().tasks}
							fallback={<p class="hint">{m.maintenance_empty()}</p>}
						>
							{(t) => {
								const task = () => ({
									...unwrap(t),
									// The history comes newest first.
									lastCompletedOn:
										d().history.find((h) => h.taskId === t.id)?.completedOn ??
										null,
								})
								return (
									<div class="stack gap-2">
										<div class="row maintenance-head">
											<div class="stack grow gap-1">
												<div class="cluster">
													<strong class="break">{t.title}</strong>
													<DuePill task={task()} />
												</div>
												<p class="hint">
													{intervalText(t)} ·{' '}
													{d().editors.find((e) => e.id === t.assigneeId)
														?.name ?? m.maintenance_none()}
												</p>
											</div>
											<DropdownMenu
												class={buttonVariants({
													variant: 'ghost',
													size: 'icon',
												})}
												ariaLabel={m.maintenance_actions({
													title: t.title,
												})}
												title={m.item_actions()}
												items={[
													{
														label: m.maintenance_edit(),
														icon: iconOf('pencil'),
														onSelect: () =>
															open({ action: 'edit', task: task() }),
													},
													{
														label: t.every
															? m.maintenance_stop()
															: m.maintenance_discard(),
														icon: iconOf('x'),
														danger: true,
														onSelect: () =>
															open({ action: 'stop', task: task() }),
													},
												]}
											>
												<Icon name="dots-vertical" size={16} />
											</DropdownMenu>
										</div>
										<div class="cluster gap-2">
											<TaskActions
												task={task()}
												onAction={(action) =>
													open({ action, task: task() })
												}
											/>
										</div>
									</div>
								)
							}}
						</For>
						<Show when={d().history.length}>
							<p>{m.maintenance_total({ amount: formatCents(d().totalCents) })}</p>
							<details>
								<summary>
									{m.maintenance_history()} ({d().history.length})
								</summary>
								<div class="stack gap-3">
									<For each={d().history}>
										{(h) => (
											<MaintenanceHistoryEntry
												entry={h}
												onEdit={() =>
													open({
														action: 'editEntry',
														entry: { ...unwrap(h) },
													})
												}
												onDelete={() =>
													open({
														action: 'deleteEntry',
														entry: { ...unwrap(h) },
													})
												}
											/>
										)}
									</For>
								</div>
							</details>
						</Show>
						<Show when={dialog()} keyed>
							{(state) => (
								<MaintenanceDialog
									itemId={props.itemId}
									level={props.level}
									state={state}
									editors={d().editors}
									close={() => open(undefined)}
								/>
							)}
						</Show>
					</>
				)}
			</Show>
		</section>
	)
}
