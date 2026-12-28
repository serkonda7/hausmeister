// Runs a site (or map pin) write, then reloads what shows it. A version conflict
// (someone else wrote in between) also reloads, with a message saying so.
import { type QueryClient, useQueryClient } from '@tanstack/solid-query'
import { parseItemsError } from 'shared/src/items/errors'
import { m } from 'shared/src/paraglide/messages'
import { createSignal } from 'solid-js'
import { showToast } from '~/components/ui/toast'
import { type ActionOptions, runAction } from '~/lib/run-action'
import { invalidateSites } from '~/lib/sites/queries'

export function useSiteWrite(invalidate: (qc: QueryClient) => Promise<unknown> = invalidateSites) {
	const qc = useQueryClient()
	const [busy, setBusy] = createSignal(false)
	const refresh = () => invalidate(qc)

	/** True when it worked: most procedures answer nothing worth reading. */
	async function write<T>(
		fn: () => Promise<T>,
		opts: Pick<ActionOptions<T>, 'onError'> & {
			success?: string
			done?: (r: T) => unknown
			/** After the message, e.g. to close a form that holds the old version. */
			onConflict?: () => void
		} = {},
	): Promise<boolean> {
		setBusy(true)
		try {
			let result: { value: T } | undefined
			await runAction(async () => (result = { value: await fn() }), {
				success: opts.success,
				onError: (err) => {
					if (parseItemsError(err).code !== 'VERSION_CONFLICT') return opts.onError?.(err)
					showToast({ title: m.site_error_version_conflict(), variant: 'error' })
					void refresh()
					opts.onConflict?.()
					return true
				},
			})
			if (!result) return false
			await opts.done?.(result.value)
			await refresh()
			return true
		} finally {
			setBusy(false)
		}
	}
	return { write, busy, qc }
}
