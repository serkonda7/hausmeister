// Procedures for items. Logic, permission checks and events live in ./service.ts; these add auth and input validation.
// Errors: ItemsError codes (packages/shared/src/items/errors.ts; itemsErrorText for German).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import {
	changeItemTypeInput,
	changeOwnerInput,
	createItemInput,
	idSchema,
	itemRefInput,
	moveItemInput,
	principalInput,
	reassignItemsInput,
	setGrantInput,
	setItemStatusInput,
	setVisibilityInput,
	updateItemInput,
} from 'shared/src/items/inputs'
import { ok, procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { listPrincipals } from './principals'
import {
	changeItemOwner,
	changeItemType,
	createItem,
	deleteItem,
	fieldSuggestions,
	getItem,
	listItemGrants,
	moveItem,
	reassignUserItems,
	removeItemGrant,
	resolveShortCode,
	setItemGrant,
	setItemStatus,
	setItemVisibility,
	updateItem,
} from './service'

export const itemsRpc = {
	fieldSuggestions: procedure({ input: type({ typeId: idSchema }) }, ({ ctx, data }) =>
		fieldSuggestions(itemsDb(), ctx, data.typeId),
	),

	/** Admin/member. Returns { id, shortCode, version }. */
	create: procedure({ input: createItemInput }, ({ ctx, data }) =>
		createItem(itemsDb(), ctx, data),
	),

	/** ItemDetail (view). */
	get: procedure({ input: type({ id: idSchema }) }, ({ ctx, data }) =>
		getItem(itemsDb(), ctx, data.id),
	),

	/** Short code (QR label, typed) -> { kind: "item" | "location", id }. */
	resolveShortCode: procedure({ input: type({ code: '1 <= string <= 20' }) }, ({ ctx, data }) =>
		resolveShortCode(itemsDb(), ctx, data.code),
	),

	/** Patch at edit. Returns { version }. */
	update: procedure({ input: updateItemInput }, ({ ctx, data }) =>
		updateItem(itemsDb(), ctx, data),
	),

	/** Location / container at use. Returns { version }. */
	move: procedure({ input: moveItemInput }, ({ ctx, data }) => moveItem(itemsDb(), ctx, data)),

	/** Status at use (gone statuses: manage). Returns { version }. */
	setStatus: procedure({ input: setItemStatusInput }, ({ ctx, data }) =>
		setItemStatus(itemsDb(), ctx, data),
	),

	/** Edit. { status: "preview", plan, attributes } without confirm; { status: "saved", version } with. */
	changeType: procedure({ input: changeItemTypeInput }, ({ ctx, data }) =>
		changeItemType(itemsDb(), ctx, data),
	),

	/** Manage. Returns { version, visibility }. */
	changeOwner: procedure({ input: changeOwnerInput }, ({ ctx, data }) =>
		changeItemOwner(itemsDb(), ctx, data),
	),

	/** Manage. Returns { version }. */
	setVisibility: procedure({ input: setVisibilityInput }, ({ ctx, data }) =>
		setItemVisibility(itemsDb(), ctx, data),
	),

	/** Manage. GrantRow[]. */
	listGrants: procedure({ input: type({ itemId: idSchema }) }, ({ ctx, data }) =>
		listItemGrants(itemsDb(), ctx, data.itemId),
	),

	/** Manage. Adds or changes a grant; returns the item's GrantRow[]. */
	setGrant: procedure({ input: setGrantInput }, ({ ctx, data }) =>
		setItemGrant(itemsDb(), ctx, data),
	),

	/** Manage. Returns the item's GrantRow[]. */
	removeGrant: procedure({ input: principalInput }, ({ ctx, data }) =>
		removeItemGrant(itemsDb(), ctx, data),
	),

	/** Manage. */
	delete: procedure({ input: itemRefInput }, ({ ctx, data }) => {
		deleteItem(itemsDb(), ctx, data)
		return ok
	}),

	/** Admin: all items of a user to the household or another user. Returns { count }. */
	reassignUserItems: procedure({ roles: ['admin'], input: reassignItemsInput }, ({ ctx, data }) =>
		reassignUserItems(itemsDb(), ctx, data),
	),

	/** Admin/member: owner and grantee candidates for the item pickers. */
	principals: procedure({ roles: ['admin', 'member'] }, ({ ctx }) =>
		listPrincipals(itemsDb(), ctx),
	),
}
