import { queryOptions } from '@tanstack/solid-query'
import type { ShareTarget } from 'shared/src/shares/types'
import { rpc } from '~/lib/rpc'

/** The public links of one item or site (needs `manage`). */
export const shareLinksQuery = (target: ShareTarget) =>
	queryOptions({
		queryKey: ['shares', target.kind, target.id],
		queryFn: () => rpc.shares.list(target),
	})

/** What a public link shows to an anonymous visitor; null when it doesn't work. */
export const sharedPageQuery = (token: string) =>
	queryOptions({
		queryKey: ['shared-page', token],
		queryFn: () => rpc.shares.open({ token }),
		retry: false,
	})
