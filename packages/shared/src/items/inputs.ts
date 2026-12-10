// Input schemas for the item, location, tag, search and history
// procedures. Shared: the procedures validate with them, the services
// parse again (they can be called from elsewhere), and forms may reuse them.
import '../arktype.config'
import { type } from 'arktype'
import { isValidIsoDate } from '../iso-date'
import {
	GRANT_LEVELS,
	ITEM_NAME_MAX,
	ITEM_SORTS,
	ITEM_STATUSES,
	LOCATION_KINDS,
	OWNER_KINDS,
	PRINCIPAL_KINDS,
	SEARCH_PAGE_MAX,
	STOCK_ADJUST_REASONS,
	TAG_NAME_MAX,
	VISIBILITIES,
} from './constants'

export const idSchema = type('1 <= string <= 64')
const version = type('number.safe & number.integer >= 1')

/** Optional text ends with `.pipe(nullIfEmpty).or('null')` at a `key?`: "" becomes null. */
const nullIfEmpty = type('string').pipe((v) => (v === '' ? null : v))

const isoDate = type('string').narrow(
	(s, ctx) => isValidIsoDate(s) || ctx.reject({ message: 'invalid date' }),
)

/** A JSON object (not an array). */
const record = type('Record<string, unknown>').narrow(
	(o, ctx) => !Array.isArray(o) || ctx.mustBe('an object'),
)

export const ownerInput = type({
	ownerKind: type.enumerated(...OWNER_KINDS),
	/** users.id / groups.id; omit or null for the household. */
	'ownerId?': idSchema.or('null'),
})
export type OwnerInputData = typeof ownerInput.infer

export const tagNameSchema = type('string.trim').to(`1 <= string <= ${TAG_NAME_MAX}`)
export const tagColorSchema = type(/^#[0-9a-fA-F]{6}$/)
	.pipe((s) => s.toLowerCase())
	.or('null')

const itemFields = {
	name: type('string.trim').to(`1 <= string <= ${ITEM_NAME_MAX}`),
	description: type('string.trim').to('string <= 5000').pipe(nullIfEmpty).or('null'),
	quantity: type('0 <= number <= 1000000000'),
	unit: type('string.trim').to('string <= 20').pipe(nullIfEmpty).or('null'),
	minQuantity: type('0 <= number <= 1000000000 | null'),
	condition: type('string.trim').to('string <= 200').pipe(nullIfEmpty).or('null'),
	acquiredOn: isoDate.or('null'),
	/** Integer cents (euro), >= 0. */
	priceCents: type('0 <= number.integer <= 1000000000000 | null'),
	barcode: type('string.trim').to('string <= 64').pipe(nullIfEmpty).or('null'),
	/**
	 * The complete set of active attribute values (stored shape, see
	 * packages/shared/src/item-types/fields.ts). Active keys left out are cleared; legacy
	 * values are kept by the server.
	 */
	attributes: record,
	/** Tag names; unknown names create the tag. Replaces the item's tag set. */
	tags: tagNameSchema.array().atMostLength(30),
}

export const createItemInput = type({
	typeId: idSchema,
	name: itemFields.name,
	'description?': itemFields.description,
	/** Default: the household. */
	'owner?': ownerInput,
	/** Default: household. A household-owned item cannot be private (HOUSEHOLD_PRIVATE). */
	'visibility?': type.enumerated(...VISIBILITIES),
	'locationId?': idSchema.or('null'),
	/** Inside a container item; its location then follows the container. */
	'containerItemId?': idSchema.or('null'),
	'quantity?': itemFields.quantity,
	'unit?': itemFields.unit,
	'minQuantity?': itemFields.minQuantity,
	'status?': type.enumerated(...ITEM_STATUSES),
	'condition?': itemFields.condition,
	'acquiredOn?': itemFields.acquiredOn,
	'priceCents?': itemFields.priceCents,
	'barcode?': itemFields.barcode,
	'attributes?': itemFields.attributes,
	'tags?': itemFields.tags,
})
export type CreateItemInput = typeof createItemInput.inferIn

/** A patch: only the fields present are changed. Needs `edit`. */
export const updateItemInput = type({
	id: idSchema,
	version,
	'name?': itemFields.name,
	'description?': itemFields.description,
	'quantity?': itemFields.quantity,
	'unit?': itemFields.unit,
	'minQuantity?': itemFields.minQuantity,
	'condition?': itemFields.condition,
	'acquiredOn?': itemFields.acquiredOn,
	'priceCents?': itemFields.priceCents,
	'barcode?': itemFields.barcode,
	'attributes?': itemFields.attributes,
	'tags?': itemFields.tags,
})
export type UpdateItemInput = typeof updateItemInput.inferIn

export const itemRefInput = type({ id: idSchema, version })
export type ItemRefInput = typeof itemRefInput.infer

/**
 * Needs `use`. `containerItemId` (non-null) puts the item into a container (its
 * location follows the container); otherwise `locationId` (null = no location)
 * places it and takes it out of any container.
 */
export const moveItemInput = type({
	id: idSchema,
	version,
	'locationId?': idSchema.or('null'),
	'containerItemId?': idSchema.or('null'),
}).narrow(
	(v, ctx) =>
		v.locationId !== undefined ||
		v.containerItemId !== undefined ||
		ctx.reject({ message: 'locationId or containerItemId required' }),
)
export type MoveItemInput = typeof moveItemInput.infer

export const setItemStatusInput = type({
	id: idSchema,
	version,
	status: type.enumerated(...ITEM_STATUSES),
})
export type SetItemStatusInput = typeof setItemStatusInput.infer

/**
 * Needs `edit`. Without `confirm` nothing is written and the preview comes
 * back; with `confirm: true` the plan is applied. `attributes` (optional) fills
 * values of the new type, e.g. its required fields (plan.missingRequired).
 */
export const changeItemTypeInput = type({
	id: idSchema,
	version,
	typeId: idSchema,
	'confirm?': 'boolean',
	'attributes?': record,
})
export type ChangeItemTypeInput = typeof changeItemTypeInput.infer

export const changeOwnerInput = type({ id: idSchema, version, owner: ownerInput })
export type ChangeOwnerInput = typeof changeOwnerInput.infer

export const setVisibilityInput = type({
	id: idSchema,
	version,
	visibility: type.enumerated(...VISIBILITIES),
})
export type SetVisibilityInput = typeof setVisibilityInput.infer

export const principalInput = type({
	itemId: idSchema,
	principalKind: type.enumerated(...PRINCIPAL_KINDS),
	principalId: idSchema,
})
export const setGrantInput = principalInput.merge({ level: type.enumerated(...GRANT_LEVELS) })
export type SetGrantInput = typeof setGrantInput.infer
export type RemoveGrantInput = typeof principalInput.infer

/** Admin: every item owned by `fromUserId` goes to the household or another user. */
export const reassignItemsInput = type({
	fromUserId: idSchema,
	to: type({ ownerKind: "'household'" }).or({ ownerKind: "'user'", ownerId: idSchema }),
})
export type ReassignItemsInput = typeof reassignItemsInput.infer

/**
 * Needs `use`.
 * Either `delta` (e.g. -1 used, +10 restocked) or `quantity` (a count: the new total).
 * Stock changes add up, so no version is needed.
 */
export const adjustStockInput = type({
	id: idSchema,
	'delta?': '-1000000000 <= number <= 1000000000',
	'quantity?': itemFields.quantity,
	reason: type.enumerated(...STOCK_ADJUST_REASONS),
	'note?': type('string.trim').to('string <= 200').pipe(nullIfEmpty).or('null'),
}).narrow(
	(v, ctx) =>
		(v.delta === undefined) !== (v.quantity === undefined) ||
		ctx.reject({ message: 'delta or quantity required' }),
)
export type AdjustStockInput = typeof adjustStockInput.inferIn

export const tagAttachInput = type({ itemId: idSchema, version, name: tagNameSchema })
export const tagDetachInput = type({ itemId: idSchema, version, tagId: idSchema })

// --- Locations ------------------------------------------------------------------
const locationName = type('string.trim').to('1 <= string <= 80')
export const createLocationInput = type({
	name: locationName,
	'parentId?': idSchema.or('null'),
	'kind?': type.enumerated(...LOCATION_KINDS),
	'notes?': type('string.trim').to('string <= 2000').pipe(nullIfEmpty).or('null'),
})
export type CreateLocationInput = typeof createLocationInput.inferIn
export const updateLocationInput = type({
	id: idSchema,
	'name?': locationName,
	'kind?': type.enumerated(...LOCATION_KINDS),
	'notes?': type('string.trim').to('string <= 2000').pipe(nullIfEmpty).or('null'),
})
export type UpdateLocationInput = typeof updateLocationInput.inferIn
export const moveLocationInput = type({ id: idSchema, parentId: idSchema.or('null') })

// --- Tags (admin) ----------------------------------------------------------------
export const renameTagInput = type({ id: idSchema, name: tagNameSchema })
export const recolorTagInput = type({ id: idSchema, color: tagColorSchema })
export const mergeTagsInput = type({ sourceId: idSchema, targetId: idSchema })

// --- Search ----------------------------------------------------------------------
/**
 * One attribute filter (needs `typeId`). Interpreted by the field's kind:
 *  select, text, url, isbn, barcode, color, user, item: value IN `values`
 *    (multiple-valued fields and multiselect: contains any of `values`;
 *     text compares case-insensitively)
 *  boolean: `values: [true]` or `[false]`
 *  integer, decimal, measure (its value), date: `min` / `max` (inclusive) and/or `values`
 *  size: its value IN `values` (e.g. ["128"])
 */
export const attributeFilterInput = type({
	key: /^[a-z][a-z0-9_]{0,47}$/,
	'values?': '(string <= 200 | number | boolean)[] <= 50',
	'min?': isoDate.or('number'),
	'max?': isoDate.or('number'),
})
export type AttributeFilter = typeof attributeFilterInput.infer

export const searchFiltersInput = type({
	/** Search text: FTS (>= 3 chars per word) over name, description, tags, attributes. */
	'q?': 'string <= 200',
	/** Type including its subtypes. */
	'typeId?': idSchema,
	/** Any of these owners. */
	'owners?': ownerInput.array().atMostLength(50),
	/** Owned by me directly or through one of my groups. */
	'mine?': 'boolean',
	'locationId?': idSchema,
	/** subtree (default): the location and all sub-locations, items in containers included.
	 *  direct: items placed directly in the location, not inside a container. */
	'locationScope?': "'subtree' | 'direct'",
	/** Items directly inside this container item. */
	'containerId?': idSchema,
	/** Items with neither a location nor a container ("not put away yet"); wins over locationId. */
	'unplaced?': 'boolean',
	/** Any of these statuses. Given explicitly, gone statuses are included. */
	'statuses?': type
		.enumerated(...ITEM_STATUSES)
		.array()
		.atMostLength(ITEM_STATUSES.length),
	/** Without `statuses`: also show gone items (archived, given away, sold, disposed). */
	'includeGone?': 'boolean',
	/** Items carrying ALL of these tags. */
	'tagIds?': idSchema.array().atMostLength(20),
	'attributes?': attributeFilterInput.array().atMostLength(20),
	/** Price range in cents (inclusive); only matches items whose price the caller may see. */
	'priceMin?': 'number.safe & number.integer >= 0',
	'priceMax?': 'number.safe & number.integer >= 0',
	/** Only items whose quantity is below their min_quantity. */
	'lowStock?': 'boolean',
	/** Only items whose warranty ends within the next WARRANTY_NOTICE_DAYS days, today included (packages/shared/src/warranty.ts). */
	'warrantyEnding?': 'boolean',
})
export type SearchFilters = typeof searchFiltersInput.infer

export const searchItemsInput = searchFiltersInput.merge({
	'sort?': type.enumerated(...ITEM_SORTS),
	/** `nextCursor` of the previous page (same filters and sort). */
	'cursor?': 'string <= 2000',
	'limit?': `1 <= number.integer <= ${SEARCH_PAGE_MAX}`,
})
export type SearchItemsInput = typeof searchItemsInput.infer

export const pickItemsInput = type({
	q: 'string <= 200',
	/** Leave this item out (e.g. the item being edited). */
	'excludeId?': idSchema,
})

export const historyInput = type({
	itemId: idSchema,
	'cursor?': 'string <= 500',
	'limit?': '1 <= number.integer <= 200',
})
