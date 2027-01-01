// Items: search, read, write, stock, relations and history.
import { type } from 'arktype'
import { activeFields } from 'shared/src/item-types/fields'
import {
	adjustStockInput,
	bulkTagInput,
	createItemInput,
	historyInput,
	idSchema,
	moveItemInput,
	searchItemsInput,
	setItemStatusInput,
	updateItemInput,
} from 'shared/src/items/inputs'
import { relationInput } from 'shared/src/relations/types'
import { getItemHistory } from '../../history/service'
import {
	bulkTagItems,
	createItem,
	getItem,
	moveItem,
	setItemStatus,
	updateItem,
} from '../../items/service'
import { addItemRelation, listItemRelations } from '../../relations/service'
import { lookupCode } from '../../scan/service'
import { searchItems } from '../../search/query'
import { itemsDb } from '../../search/ready'
import { adjustStock } from '../../stock/service'
import { type Tool, tool } from '../tool'
import { listRow } from './project'

// A model's context is smaller than a browser's list.
const SEARCH_LIMIT = 25
const HISTORY_LIMIT = 25

const itemId = type({ itemId: idSchema })

const fieldHints = {
	priceCents: 'Integer euro cents (1999 = 19,99 €); null = none.',
	acquiredOn: 'YYYY-MM-DD; null = unknown.',
	name: 'Max 200 characters.',
	description: 'Max 5000 characters; null or "" = none.',
	unit: 'E.g. "Stück", "m"; max 20 characters.',
	minQuantity: 'Below this the item counts as low stock; null = no minimum.',
	condition: 'Free text, max 200 characters.',
	acquiredFrom: 'Shop or person, max 200 characters.',
	locationId: 'From list_locations; null = no location.',
	containerItemId:
		'Id of an item this one lies in (its location follows the container); null = none.',
} as const

const attributesHint =
	'Values by field key; keys and value formats come from get_item_type (fields).'

export const itemTools: Tool[] = [
	tool({
		name: 'search_items',
		title: 'Gegenstände suchen',
		description:
			"Searches the household inventory by text and filters; returns rows with ids, versions, place, owner, quantity and the caller's level, plus total and nextCursor. Gone items (archived, given away, sold, disposed) are hidden unless includeGone or statuses say otherwise. Call get_item for all attributes.",
		input: searchItemsInput.merge({ 'limit?': '1 <= number.integer <= 50' }),
		hints: {
			q: 'Free text over name, description, tags and attributes; max 200 characters.',
			typeId: 'From list_item_types; includes subtypes.',
			owners: 'Any of these; ownerId from list_people, only for ownerKind "user".',
			locationId: 'From list_locations.',
			locationScope: '"subtree" (default) includes sub-locations and containers.',
			tagIds: 'From list_tags; an item must carry all of them.',
			attributes:
				'Needs typeId. Keys from get_item_type; values for choices and text, min/max for numbers and dates.',
			priceMin: 'Euro cents.',
			priceMax: 'Euro cents.',
			cursor: 'nextCursor of the previous page, with the same filters and sort.',
			limit: `Default ${SEARCH_LIMIT}.`,
		},
		handler: ({ ctx, data }) => {
			const page = searchItems(itemsDb(), ctx, {
				...data,
				limit: data.limit ?? SEARCH_LIMIT,
			})
			return { ...page, items: page.items.map(listRow) }
		},
	}),
	tool({
		name: 'get_item',
		title: 'Gegenstand ansehen',
		description:
			'One item with all attributes, its type fields, tags, place, attachments and what the caller may do (permissions). item.version is needed for writes. Ids come from search_items.',
		input: type({ id: idSchema }),
		handler: ({ ctx, data }) => {
			const detail = getItem(itemsDb(), ctx, data.id)
			const { icon: _, effectiveFields, ...itemType } = detail.type
			return {
				...detail,
				type: { ...itemType, fields: activeFields(effectiveFields) },
				attachments: detail.attachments.map(
					({ id, kind, originalName, mime, bytes, createdAt }) => ({
						id,
						kind,
						originalName,
						mime,
						bytes,
						createdAt,
					}),
				),
			}
		},
	}),
	tool({
		name: 'lookup_code',
		title: 'Code nachschlagen',
		description:
			'Resolves a scanned or typed code: an item or location short code (QR label, returns kind and id) or an ISBN (returns matching items). Does not search by name; use search_items for that.',
		input: type({ code: '1 <= string <= 300' }),
		handler: ({ ctx, data }) => {
			const found = lookupCode(itemsDb(), ctx, data.code)
			return found.kind === 'matches' ? { ...found, items: found.items.map(listRow) } : found
		},
	}),
	tool({
		name: 'get_item_history',
		title: 'Verlauf ansehen',
		description:
			'What happened to an item, newest first: actor, action and changes, with a names map for the ids in them. Pass nextCursor back for older entries.',
		input: historyInput.merge({ 'limit?': '1 <= number.integer <= 50' }),
		hints: { itemId: 'From search_items.', limit: `Default ${HISTORY_LIMIT}.` },
		handler: ({ ctx, data }) =>
			getItemHistory(itemsDb(), ctx, { ...data, limit: data.limit ?? HISTORY_LIMIT }),
	}),
	tool({
		name: 'get_item_relations',
		title: 'Beziehungen ansehen',
		description:
			'Items related to one item (fits, accessory_of, part_of, replaces). direction "out" means the given item is the subject ("this fits other"), "in" the reverse.',
		input: itemId,
		hints: { itemId: 'From search_items.' },
		handler: ({ ctx, data }) => listItemRelations(itemsDb(), ctx, data.itemId),
	}),
	tool({
		name: 'create_item',
		title: 'Gegenstand anlegen',
		description:
			'Creates an item and returns its id, shortCode and version. Take typeId from list_item_types and check get_item_type first for required attributes. Search first to avoid duplicates.',
		input: createItemInput,
		hints: {
			...fieldHints,
			typeId: 'From list_item_types.',
			owner: 'Default: the caller. ownerId from list_people, only for ownerKind "user".',
			visibility: 'Default "household"; "private" needs a user as owner.',
			quantity: 'Default 1.',
			status: 'Default "available".',
			attributes: attributesHint,
			tags: 'Tag names; unknown ones are created. Max 30, each max 40 characters.',
		},
		write: true,
		handler: ({ ctx, data }) => createItem(itemsDb(), ctx, data),
	}),
	tool({
		name: 'update_item',
		title: 'Gegenstand ändern',
		description:
			'Changes the given properties of an item and returns the new version; omitted properties stay. But `attributes` and `tags` replace the whole set, so any omitted key or tag is cleared: call get_item first and send all of them. `version` must be the one from your last read, else VERSION_CONFLICT (read again).',
		input: updateItemInput,
		hints: {
			...fieldHints,
			id: 'From search_items.',
			version: 'item.version from the last read or write.',
			attributes: `Replaces ALL attributes. ${attributesHint}`,
			tags: 'Replaces ALL tags (tag names; unknown ones are created).',
			status: '"archived", "given_away", "sold" and "disposed" hide the item from normal searches and need manage rights.',
		},
		write: true,
		handler: ({ ctx, data }) => updateItem(itemsDb(), ctx, data),
	}),
	tool({
		name: 'move_item',
		title: 'Gegenstand umräumen',
		description:
			'Puts an item into a location or into a container item and returns the new version. Give locationId or containerItemId; a locationId (or null) also takes it out of its container.',
		input: moveItemInput,
		hints: {
			id: 'From search_items.',
			version: 'From the last read.',
			locationId: fieldHints.locationId,
			containerItemId: fieldHints.containerItemId,
		},
		write: true,
		handler: ({ ctx, data }) => moveItem(itemsDb(), ctx, data),
	}),
	tool({
		name: 'set_item_status',
		title: 'Status setzen',
		description:
			'Sets the status of an item and returns the new version. "archived", "given_away", "sold" and "disposed" mean gone: the item disappears from normal searches, and setting or leaving them needs manage rights. Use checkout_item and return_loan for lending instead of "on_loan".',
		input: setItemStatusInput,
		hints: { id: 'From search_items.', version: 'From the last read.' },
		write: true,
		handler: ({ ctx, data }) => setItemStatus(itemsDb(), ctx, data),
	}),
	tool({
		name: 'tag_items',
		title: 'Schlagwörter ändern',
		description:
			'Adds and removes tags on up to 200 items at once, all or nothing; their other tags stay. Returns how many items changed.',
		input: bulkTagInput,
		hints: {
			items: 'Id and current version of each item, from search_items.',
			add: 'Tag names to add (unknown ones are created); [] for none.',
			remove: 'Tag names to remove; [] for none.',
		},
		write: true,
		handler: ({ ctx, data }) => bulkTagItems(itemsDb(), ctx, data),
	}),
	tool({
		name: 'adjust_stock',
		title: 'Bestand ändern',
		description:
			'Changes the quantity of an item: used up, restocked or counted. Give exactly one of delta (change, e.g. -1) or quantity (counted total). Returns quantity, version and lowStock; no version is needed.',
		input: adjustStockInput,
		hints: {
			id: 'From search_items.',
			delta: 'Relative change; negative = used.',
			quantity: 'New absolute count.',
			portion:
				'Only for split stock (portions in get_item): the userId whose part changes, null = shared. Default: your own, else the shared one.',
			note: 'Max 200 characters.',
		},
		write: true,
		handler: ({ ctx, data }) => adjustStock(itemsDb(), ctx, data),
	}),
	tool({
		name: 'add_item_relation',
		title: 'Gegenstände verknüpfen',
		description:
			'Records "fromItem <kind> toItem", e.g. a vacuum bag "fits" a vacuum cleaner. Needs edit rights on one of both. Fails with RELATION_EXISTS if already there.',
		input: relationInput,
		hints: {
			fromItemId: 'The subject (the accessory, part or new item). From search_items.',
			toItemId: 'The object. From search_items.',
		},
		write: true,
		handler: ({ ctx, data }) => addItemRelation(itemsDb(), ctx, data),
	}),
]
