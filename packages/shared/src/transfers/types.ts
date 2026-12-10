// Inputs and shapes of ownership transfers.
import '../arktype.config'
import { type } from 'arktype'
import { idSchema } from '../items/inputs'
import type { OwnerRef } from '../items/types'

export const startTransferInput = type({
	itemId: idSchema,
	to: { ownerKind: "'user' | 'group'", ownerId: idSchema },
	'note?': type('string.trim')
		.to('string <= 500')
		.pipe((v) => (v === '' ? null : v))
		.or('null'),
})
export type StartTransferInput = typeof startTransferInput.inferIn
export const transferRefInput = type({ transferId: idSchema })

export type TransferActions = {
	accept: boolean
	decline: boolean
	cancel: boolean
	force: boolean
}

export type TransferRow = {
	id: string
	itemId: string
	from: OwnerRef
	to: OwnerRef
	note: string | null
	createdBy: { id: string; name: string } | null
	createdAt: Date
	/** The caller is (one of) the new owner(s). */
	toMe: boolean
	actions: TransferActions
}

export type TransferListRow = TransferRow & {
	item: { id: string; name: string; typeIcon: string | null; visible: boolean }
}

export type TransferOverview = {
	/** Pending offers to the caller or one of their groups. */
	incoming: TransferListRow[]
	/** Pending offers the caller made. */
	outgoing: TransferListRow[]
}
