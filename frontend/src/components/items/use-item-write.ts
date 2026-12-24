// Kept apart from item-actions.tsx so that loan, transfer and stock widgets
// (home page, lists) can write without pulling in the item forms and pickers.
import { useQueryClient } from '@tanstack/solid-query'
import { parseItemsError } from 'shared/src/items/errors'
import { createSignal } from 'solid-js'
import { type ActionOptions, runAction } from '~/lib/run-action'

/** Reloads everything that shows items, places or their counts. */
export function useRefreshItems() {
	const qc = useQueryClient()
	return () =>
		Promise.all([
			qc.invalidateQueries({ queryKey: ['items'] }),
			qc.invalidateQueries({ queryKey: ['locations'] }),
		])
}

/**
 * Runs an item or location write; reloads the items afterwards (and on a version
 * conflict). `inbox`: the write also answers something in the caller's inbox.
 */
export function useItemWrite(o: { inbox?: boolean } = {}) {
	const qc = useQueryClient()
	const refresh = useRefreshItems()
	const [busy, setBusy] = createSignal(false)
	async function write<T>(
		fn: () => Promise<T>,
		opts: ActionOptions<T> = {},
	): Promise<T | undefined> {
		setBusy(true)
		try {
			const r = await runAction(fn, {
				success: opts.success,
				onError: (err) => {
					if (parseItemsError(err).code === 'VERSION_CONFLICT') void refresh()
					return opts.onError?.(err)
				},
			})
			if (r === undefined) return
			if (o.inbox) void qc.invalidateQueries({ queryKey: ['notifications'] })
			await refresh()
			return r
		} finally {
			setBusy(false)
		}
	}
	return { write, busy }
}
