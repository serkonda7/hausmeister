// Procedures for the caller's own inbox. Logic: ./service.ts.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { listNotifications, markNotificationsRead, markReadInput, unreadCount } from './service'

export const notificationsRpc = {
	/** NotificationPage (newest first). */
	list: procedure({ input: type({ 'cursor?': 'string <= 200' }) }, ({ ctx, data }) =>
		listNotifications(itemsDb(), ctx, data),
	),

	/** { unread } for the header badge. */
	unread: procedure({}, ({ ctx }) => ({ unread: unreadCount(itemsDb(), ctx) })),

	/** Marks `ids` (or all) as read. Returns { unread }. */
	markRead: procedure({ input: markReadInput }, ({ ctx, data }) =>
		markNotificationsRead(itemsDb(), ctx, data),
	),
}
