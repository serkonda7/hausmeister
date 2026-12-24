import { useQuery } from '@tanstack/solid-query'
import { createFileRoute } from '@tanstack/solid-router'
import type { SystemStatus } from 'backend/src/admin/status'
import { errorText } from 'shared/src/error-text'
import { formatDateTime, formatNumber } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { createUniqueId, For, type JSX, Show } from 'solid-js'
import { formatBytes } from '~/components/attachments/format'
import { PageHeader } from '~/components/ui/page-header'
import { QueryStatus } from '~/components/ui/query-status'
import { adminStatusQuery } from '~/lib/admin-queries'
import { guardSection } from '~/lib/admin-sections'

export const Route = createFileRoute('/_authed/admin/status')({
	beforeLoad: ({ context }) => guardSection(context.user.role, '/admin/status'),
	loader: ({ context }) => context.queryClient.ensureQueryData(adminStatusQuery()),
	head: () => ({ meta: [{ title: `${m.admin_nav_status()} · ${m.app_name()}` }] }),
	component: StatusPage,
})

function duration(seconds: number): string {
	const days = Math.floor(seconds / 86_400)
	const hours = Math.floor((seconds % 86_400) / 3600)
	const minutes = Math.floor((seconds % 3600) / 60)
	if (days) return m.status_uptime_days({ days, hours })
	if (hours) return m.status_uptime_hours({ hours, minutes })
	return m.status_uptime_minutes({ minutes })
}

const backupTime = (at: Date | null) => (at ? formatDateTime(at) : m.status_backup_none())

function StatusPage() {
	const status = useQuery(() => adminStatusQuery())
	return (
		<div class="stack gap-4">
			<PageHeader title={m.admin_nav_status()} />
			<QueryStatus
				pending={status.isPending}
				error={status.error ? errorText(status.error) : undefined}
			/>
			<Show when={status.data}>{(data) => <StatusSections status={data()} />}</Show>
		</div>
	)
}

function StatusSections(props: { status: SystemStatus }) {
	const s = () => props.status
	return (
		<div class="stack gap-4">
			<Section
				title={m.status_backups()}
				hint={m.status_backups_hint()}
				rows={[
					[m.status_database(), backupTime(s().backups.database)],
					[m.status_backup_uploads(), backupTime(s().backups.uploads)],
				]}
			/>
			<Section
				title={m.status_server()}
				rows={[
					[m.status_version(), s().version],
					[m.status_started(), formatDateTime(s().startedAt)],
					[m.status_uptime(), duration(s().uptimeSeconds)],
					[m.status_runtime(), `Bun ${s().bunVersion}`],
				]}
			/>
			<Section
				title={m.status_resources()}
				rows={[
					[m.status_memory(), formatBytes(s().memoryBytes)],
					[
						m.status_load(),
						s()
							.loadAverage.map((n) => formatNumber(n))
							.join(' · '),
					],
					[
						m.status_disk(),
						m.status_disk_free({
							free: formatBytes(s().disk.freeBytes),
							total: formatBytes(s().disk.totalBytes),
						}),
					],
				]}
			/>
			<Section
				title={m.status_database()}
				rows={[
					[m.status_database_size(), formatBytes(s().database.sizeBytes)],
					[m.status_version(), `SQLite ${s().database.sqliteVersion}`],
				]}
			/>
		</div>
	)
}

function Section(props: { title: string; hint?: string; rows: [string, JSX.Element][] }) {
	const id = createUniqueId()
	return (
		<section class="page-section" aria-labelledby={id}>
			<h2 id={id} class="section-title">
				{props.title}
			</h2>
			<dl class="facts">
				<For each={props.rows}>
					{([label, value]) => (
						<>
							<dt class="muted">{label}</dt>
							<dd>{value}</dd>
						</>
					)}
				</For>
			</dl>
			<Show when={props.hint}>{(hint) => <p class="hint">{hint()}</p>}</Show>
		</section>
	)
}
