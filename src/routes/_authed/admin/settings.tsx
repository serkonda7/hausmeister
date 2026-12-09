import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute } from '@tanstack/solid-router'
import { createSignal } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { settingsQuery } from '~/lib/admin-queries'
import { guardSection } from '~/lib/admin-sections'
import { runAction } from '~/lib/run-action'
import { m } from '~/paraglide/messages'
import { updateSettingsFn } from '~/server/settings/functions'

export const Route = createFileRoute('/_authed/admin/settings')({
	beforeLoad: ({ context }) => guardSection(context.user.role, '/admin/settings'),
	loader: ({ context }) => context.queryClient.ensureQueryData(settingsQuery()),
	head: () => ({ meta: [{ title: `${m.admin_nav_settings()} · ${m.app_name()}` }] }),
	component: SettingsPage,
})

// Kept in sync with CURRENCIES in src/server/settings/service.ts. The server
// validates the submitted value; this list only drives the options.
const CURRENCIES = ['EUR', 'CHF', 'USD', 'GBP'] as const

function SettingsPage() {
	const qc = useQueryClient()
	const settings = useQuery(() => settingsQuery())
	const [picked, setCurrency] = createSignal<string>()
	const currency = () => picked() ?? settings.data?.currency ?? 'EUR'

	async function onSave(e: SubmitEvent) {
		e.preventDefault()
		const data = new FormData(e.currentTarget as HTMLFormElement)
		const result = await runAction(
			() =>
				updateSettingsFn({
					data: {
						householdName: String(data.get('householdName') ?? ''),
						currency: String(data.get('currency') ?? ''),
					},
				}),
			{ success: m.admin_settings_saved() },
		)
		if (result) await qc.invalidateQueries({ queryKey: ['admin', 'settings'] })
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>{m.admin_nav_settings()}</h2>
				</CardTitle>
				<CardDescription>{m.admin_settings_intro()}</CardDescription>
			</CardHeader>
			<CardContent>
				<form class="grid max-w-md gap-4" onSubmit={onSave}>
					<div class="grid gap-2">
						<Label for="settings-name">{m.admin_settings_household_name()}</Label>
						<Input
							id="settings-name"
							name="householdName"
							maxLength={80}
							required
							value={settings.data?.householdName ?? ''}
						/>
					</div>
					<div class="grid gap-2">
						<span id="settings-currency" class="text-sm font-medium">
							{m.admin_settings_currency()}
						</span>
						<SegmentedControl
							name="currency"
							labelledBy="settings-currency"
							class="justify-self-start"
							options={CURRENCIES.map((code) => ({ value: code, label: code }))}
							value={currency()}
							onChange={setCurrency}
						/>
					</div>
					<div>
						<Button type="submit">{m.common_save()}</Button>
					</div>
				</form>
			</CardContent>
		</Card>
	)
}
