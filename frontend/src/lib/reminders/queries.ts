// The key lives under ["items", …], so every item write (useItemWrite) refreshes it too.
import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

export const upcomingDatesQuery = () =>
	queryOptions({
		queryKey: ['items', 'upcoming-dates'],
		queryFn: () => rpc.reminders.upcoming(),
	})
