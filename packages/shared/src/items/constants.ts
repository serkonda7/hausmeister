// Enum values for items, locations and search, shared by client and server.
// Kept in sync with backend/src/db/schema.ts by hand.

export const ITEM_STATUSES = [
	'available',
	'in_use',
	'on_loan',
	'needs_repair',
	'lost',
	'outgrown',
	'archived',
	'given_away',
	'sold',
	'disposed',
] as const
export type ItemStatus = (typeof ITEM_STATUSES)[number]

/**
 * Statuses that mean "gone": hidden from default lists and search,
 * still reachable by explicit status filter, includeGone, short code and history.
 * `lost` and `outgrown` are NOT gone: a lost thing may turn up, an outgrown one
 * is waiting to be handed down.
 */
export const GONE_STATUSES = [
	'archived',
	'given_away',
	'sold',
	'disposed',
] as const satisfies readonly ItemStatus[]

/** Setting or leaving one of these needs `manage`; every other status change needs `use`. */
export const isGoneStatus = (s: ItemStatus) => (GONE_STATUSES as readonly string[]).includes(s)

/** While an individual item is out it is on loan, and at most broken or lost at the borrower's. */
const LENT_STATUSES: readonly ItemStatus[] = ['on_loan', 'needs_repair', 'lost']

/** Statuses an item may get while (some of) it is lent; the others need the return first. */
export const statusFitsLoan = (s: ItemStatus, tracking: 'individual' | 'stock') =>
	tracking === 'individual' ? LENT_STATUSES.includes(s) : !isGoneStatus(s)

/** Below the minimum, when one is set (same rule as the list's lowStock filter). */
export const isLowStock = (s: { quantity: number; minQuantity: number | null }) =>
	s.minQuantity !== null && s.quantity < s.minQuantity

export const OWNER_KINDS = ['household', 'user'] as const
export const VISIBILITIES = ['household', 'private'] as const
export const GRANT_LEVELS = ['view', 'use', 'edit', 'manage'] as const

export const LOCATION_KINDS = [
	'building',
	'floor',
	'room',
	'furniture',
	'compartment',
	'box',
	'other',
] as const
export type LocationKind = (typeof LOCATION_KINDS)[number]
export const DEFAULT_LOCATION_KIND: LocationKind = 'other'

/**
 * List sort orders. `relevance` needs a search text of >= 3 characters (falls
 * back to name_asc otherwise). Price sorts put rows whose price the caller may
 * not see (or that have none) last, as if they had no price.
 */
export const ITEM_SORTS = [
	'relevance',
	'name_asc',
	'name_desc',
	'updated_desc',
	'updated_asc',
	'created_desc',
	'created_asc',
	'price_asc',
	'price_desc',
] as const
export type ItemSort = (typeof ITEM_SORTS)[number]

export const SEARCH_PAGE_DEFAULT = 50
export const SEARCH_PAGE_MAX = 200
/** FTS5 trigram needs 3 characters; shorter queries use a name prefix match. */
export const SEARCH_MIN_FTS = 3

/** Item relations, "from <kind> to". */
export const ITEM_RELATION_KINDS = ['fits', 'accessory_of', 'part_of', 'replaces'] as const
export type ItemRelationKind = (typeof ITEM_RELATION_KINDS)[number]

/** Why a stock quantity changed. "edited" is a quantity change in the item form. */
export const STOCK_REASONS = ['used', 'restocked', 'counted', 'edited', 'other'] as const
export type StockReason = (typeof STOCK_REASONS)[number]
/** The reasons a person picks when adjusting stock (not "edited"). */
export const STOCK_ADJUST_REASONS = [
	'used',
	'restocked',
	'counted',
	'other',
] as const satisfies readonly StockReason[]

/** Portions a stock item can be split into, the shared one included. */
export const STOCK_PORTIONS_MAX = 20

export const TAG_NAME_MAX = 40
export const ITEM_TAGS_MAX = 30
/** Items one bulk move or tag change takes. */
export const BULK_ITEMS_MAX = 200
export const ITEM_NAME_MAX = 200

/** Image URL of a location photo (or its WebP thumbnail). */
export const locationPhotoUrl = (photoId: string, size?: 'thumb') =>
	`/files/locations/${encodeURIComponent(photoId)}${size ? `?size=${size}` : ''}`

/** POST multipart: `file`. */
export const locationPhotoUploadUrl = (locationId: string) =>
	`/api/v1/locations/${encodeURIComponent(locationId)}/photos`
