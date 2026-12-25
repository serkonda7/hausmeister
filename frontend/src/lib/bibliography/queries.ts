// TanStack Query options for the bibliography. Its key is below the sites', since
// both show each other: `invalidateSites` covers it after every write.
import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

/** All entries the user can see, by author and title. */
export const bibliographyQuery = () =>
	queryOptions({
		queryKey: ['sites', 'bibliography'],
		queryFn: () => rpc.bibliography.list(),
	})
