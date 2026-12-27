import { DataTable, type DataTableColumn } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute } from '@tanstack/solid-router'
import type { SystemStatus } from 'backend/src/admin/status'
import type { EndpointTiming } from 'backend/src/http/request-timing'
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
	beforeLoad: ({ context }) => guardSection(context.user, '/admin/status'),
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

const ms = (value: number) => m.status_milliseconds({ value: formatNumber(value, 1) })

const ENDPOINT_COLUMNS: DataTableColumn<EndpointTiming>[] = [
	{
		key: 'endpoint',
		label: m.status_endpoint(),
		getValue: (e) => <code class="break">{e.endpoint}</code>,
	},
	{
		key: 'count',
		label: m.status_requests(),
		class: 'status-number',
		getValue: (e) => formatNumber(e.count),
	},
	{
		key: 'averageMs',
		label: m.status_average(),
		class: 'status-number',
		getValue: (e) => ms(e.averageMs),
	},
	{
		key: 'maxMs',
		label: m.status_maximum(),
		class: 'status-number',
		getValue: (e) => ms(e.maxMs),
	},
]

function StatusPage() {
	const status = useQuery(() => adminStatusQuery())
	return (
		<div class="stack gap-4">
			<PageHeader title={m.admin_nav_status()}>
				<p class="hint">{m.status_daily_hint()}</p>
			</PageHeader>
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
	const endpointsId = createUniqueId()
	return (
		<div class="stack gap-4">
			<Panel title={m.status_backups()} hint={m.status_backups_hint()}>
				<dl class="status-backups">
					<div>
						<dt class="hint">{m.status_database()}</dt>
						<dd>{backupTime(s().backups.database)}</dd>
					</div>
					<div>
						<dt class="hint">{m.status_uploads()}</dt>
						<dd>{backupTime(s().backups.uploads)}</dd>
					</div>
				</dl>
			</Panel>
			<div class="status-panels">
				<Panel title={m.status_server()}>
					<Facts
						rows={[
							[m.status_version(), s().version],
							[m.status_started(), formatDateTime(s().startedAt)],
							[m.status_uptime(), duration(s().uptimeSeconds)],
							[
								m.status_runtime(),
								`Bun ${s().bunVersion} · SQLite ${s().database.sqliteVersion}`,
							],
						]}
					/>
				</Panel>
				<Panel title={m.status_resources()}>
					<Facts
						rows={[
							[
								m.status_disk(),
								m.status_disk_free({
									free: formatBytes(s().disk.freeBytes),
									total: formatBytes(s().disk.totalBytes),
								}),
							],
							[m.status_database(), formatBytes(s().database.sizeBytes)],
							[
								m.status_uploads_scans(),
								`${formatBytes(s().uploads.totalBytes)} / ${formatBytes(s().uploads.documentBytes)}`,
							],
							[m.status_memory(), formatBytes(s().memoryBytes)],
							[
								m.status_load(),
								m.status_load_value({
									load: s()
										.loadAverage.map((n) => formatNumber(n))
										.join(' · '),
									cores: s().cpuCores,
								}),
							],
						]}
					/>
				</Panel>
			</div>
			<section class="stack gap-2" aria-labelledby={endpointsId}>
				<div>
					<h2 id={endpointsId} class="section-title">
						{m.status_endpoints()}
					</h2>
					<p class="hint">{m.status_endpoints_hint()}</p>
				</div>
				<DataTable
					class="admin-table endpoint-table"
					rows={() => s().slowestEndpoints}
					columns={ENDPOINT_COLUMNS}
					getRowId={(e) => e.endpoint}
				/>
			</section>
		</div>
	)
}

function Panel(props: { title: string; hint?: string; children: JSX.Element }) {
	const id = createUniqueId()
	return (
		<section class="panel status-panel" aria-labelledby={id}>
			<h2 id={id} class="section-title">
				{props.title}
			</h2>
			{props.children}
			<Show when={props.hint}>{(hint) => <p class="hint">{hint()}</p>}</Show>
		</section>
	)
}

function Facts(props: { rows: [string, string][] }) {
	return (
		<dl class="status-facts numeric">
			<For each={props.rows}>
				{([label, value]) => (
					<div>
						<dt class="muted">{label}</dt>
						<dd>{value}</dd>
					</div>
				)}
			</For>
		</dl>
	)
}
