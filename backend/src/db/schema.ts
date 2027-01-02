// Drizzle schema. After editing, run `bun run db:generate`
// and commit the generated SQL in ./drizzle. Timestamps are integer milliseconds
// (Drizzle `timestamp_ms` -> Date); calendar dates (acquired_on) are 'YYYY-MM-DD' text.
// The FTS5 tables `items_fts` and `bibliography_pages_fts` live in hand-written migrations (see drizzle/), not here.
import { sql } from 'drizzle-orm'
import {
	type AnySQLiteColumn,
	blob,
	check,
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex,
} from 'drizzle-orm/sqlite-core'
import { OCR_SCRIPTS } from 'shared/src/bibliography/document'
import type { PageLine } from 'shared/src/bibliography/words'
import type { MapPinIcon } from 'shared/src/map-pins/constants'
import { ACCESS, TYPE_ACCESS } from 'shared/src/roles/rights'
import { SAVED_FILTER_TABLES, type SavedFilterValues } from 'shared/src/saved-filters'
import type { SiteEvent, SiteFact, SiteHazard, SiteSecurity } from 'shared/src/sites/constants'
import type { SiteShape } from 'shared/src/sites/shape'

export const OWNER_KINDS = ['household', 'user'] as const
export const VISIBILITIES = ['household', 'private'] as const
export const TRACKING_MODES = ['individual', 'stock'] as const
export const GRANT_LEVELS = ['view', 'use', 'edit', 'manage'] as const
export const ATTACHMENT_KINDS = ['photo', 'receipt', 'manual', 'other'] as const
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
/** requested → approved → out → returned; requested/approved can end declined or cancelled. */
export const LOAN_STATUSES = [
	'requested',
	'approved',
	'out',
	'returned',
	'declined',
	'cancelled',
] as const
/** pending → accepted | declined | cancelled; an admin may force a pending one (forced). */
export const TRANSFER_STATUSES = ['pending', 'accepted', 'declined', 'forced', 'cancelled'] as const
/** Item relations, read "from <kind> to": the bag fits the vacuum, the battery is an accessory of the drill, the bit is part of the set, the new kettle replaces the old one. */
export const ITEM_RELATION_KINDS = ['fits', 'accessory_of', 'part_of', 'replaces'] as const
/** Why a stock quantity changed (stock_moves.reason). */
export const STOCK_REASONS = ['used', 'restocked', 'counted', 'edited', 'other'] as const

/** Historic sites on the map. Same lists as packages/shared/src/sites/constants.ts. */
export const SITE_CATEGORIES = [
	'industry',
	'railway',
	'mining',
	'military',
	'castle',
	'building',
	'mill',
	'religious',
	'monument',
	'other',
] as const
export const SITE_CONDITIONS = ['intact', 'altered', 'decayed', 'ruin', 'remains', 'gone'] as const
export const SITE_ACCESS = ['free', 'grounds', 'permission', 'guided', 'closed'] as const
export const SITE_PART_ACCESS = ['free', 'permission', 'guided', 'closed'] as const
export const SITE_USAGE = ['in_use', 'partly_used', 'vacant'] as const
export const SITE_HERITAGE = ['building', 'ground'] as const
export const PHOTO_COMPARE = ['then', 'now'] as const

const id = () =>
	text('id')
		.primaryKey()
		.$defaultFn(() => Bun.randomUUIDv7())
const createdAt = () =>
	integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date())
const updatedAt = () =>
	integer('updated_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date())
		.$onUpdateFn(() => new Date())
const inList = (col: string, values: readonly string[]) =>
	sql.raw(`${col} IN (${values.map((v) => `'${v}'`).join(',')})`)

// --- Server -----------------------------------------------------------------
/** One row per server start. deploy/restore-test.sh compares its count. */
export const boots = sqliteTable('boots', {
	id: integer('id').primaryKey(),
	at: text('at').notNull(),
})

// --- Identity ---------------------------------------------------------------
/**
 * Roles: the rights of the users who have them (shared/src/roles/rights.ts says what each means).
 * `admin` is fixed (its rights come from code); `member` and `guest` only start out existing.
 */
export const roles = sqliteTable(
	'roles',
	{
		id: id(),
		name: text('name').notNull().unique(),
		description: text('description'),
		items: text('items_access', { enum: [...ACCESS] }).notNull(),
		map: text('map_access', { enum: [...ACCESS] }).notNull(),
		types: text('types_access', { enum: [...TYPE_ACCESS] }).notNull(),
		lending: integer('may_lend', { mode: 'boolean' }).notNull(),
		tags: integer('may_manage_tags', { mode: 'boolean' }).notNull(),
		links: integer('may_share_links', { mode: 'boolean' }).notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	() => [
		check('roles_items_access', inList('items_access', ACCESS)),
		check('roles_map_access', inList('map_access', ACCESS)),
		check('roles_types_access', inList('types_access', TYPE_ACCESS)),
	],
)

/**
 * Users. Shared with Better Auth (model "user", plural "users"):
 *  - Better Auth's required `email` is mapped to `auth_email`, an internal,
 *    synthetic unique value (`<id>@users.invalid`). The real, optional address
 *    is `email` (nullable, unique), which Better Auth never touches.
 *  - Better Auth's `name` is mapped to `display_name`.
 *  - `username` / `display_username` come from the username plugin.
 */
export const users = sqliteTable(
	'users',
	{
		id: id(),
		username: text('username').notNull().unique(),
		displayUsername: text('display_username'),
		displayName: text('display_name').notNull(),
		authEmail: text('auth_email').notNull().unique(),
		email: text('email').unique(),
		emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
		image: text('image'),
		/** The role's id. */
		role: text('role')
			.notNull()
			.references(() => roles.id),
		locale: text('locale').notNull().default('de-DE'),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		disabledAt: integer('disabled_at', { mode: 'timestamp_ms' }),
	},
	(t) => [index('users_role_idx').on(t.role)],
)

/** Filters a user saved for one of the app's tables. */
export const savedFilters = sqliteTable(
	'saved_filters',
	{
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		table: text('table_key', { enum: SAVED_FILTER_TABLES }).notNull(),
		name: text('name').notNull(),
		values: text('filter_values', { mode: 'json' }).$type<SavedFilterValues>().notNull(),
	},
	(t) => [primaryKey({ columns: [t.userId, t.table, t.name] })],
)

// Better Auth owns sessions, accounts (password hash), verifications and passkeys.
export const sessions = sqliteTable(
	'sessions',
	{
		id: id(),
		token: text('token').notNull().unique(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(t) => [index('sessions_user_idx').on(t.userId)],
)

export const accounts = sqliteTable(
	'accounts',
	{
		id: id(),
		accountId: text('account_id').notNull(),
		providerId: text('provider_id').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
		refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
		scope: text('scope'),
		password: text('password'),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(t) => [
		index('accounts_user_idx').on(t.userId),
		uniqueIndex('accounts_provider_subject').on(t.providerId, t.accountId),
		uniqueIndex('accounts_google_user')
			.on(t.userId)
			.where(sql`${t.providerId} = 'google'`),
	],
)

export const verifications = sqliteTable(
	'verifications',
	{
		id: id(),
		identifier: text('identifier').notNull(),
		value: text('value').notNull(),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(t) => [index('verifications_identifier_idx').on(t.identifier)],
)

export const passkeys = sqliteTable(
	'passkeys',
	{
		id: id(),
		name: text('name'),
		publicKey: text('public_key').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		credentialID: text('credential_id').notNull(),
		counter: integer('counter').notNull(),
		deviceType: text('device_type').notNull(),
		backedUp: integer('backed_up', { mode: 'boolean' }).notNull(),
		transports: text('transports'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }),
		aaguid: text('aaguid'),
	},
	(t) => [
		index('passkeys_user_idx').on(t.userId),
		index('passkeys_credential_idx').on(t.credentialID),
	],
)

/** Personal access tokens: how AI clients sign in to the MCP server. */
export const accessTokens = sqliteTable(
	'access_tokens',
	{
		id: id(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		/** SHA-256 of the token; the token itself is shown once and never stored. */
		tokenHash: text('token_hash').notNull().unique(),
		write: integer('write', { mode: 'boolean' }).notNull(),
		createdAt: createdAt(),
		lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }),
	},
	(t) => [index('access_tokens_user_idx').on(t.userId)],
)

export const invites = sqliteTable('invites', {
	id: id(),
	/** The role's id; null once the role of a used or expired invite is deleted. */
	role: text('role').references(() => roles.id, { onDelete: 'set null' }),
	/** SHA-256 of the invite token; the token itself is only in the link. */
	tokenHash: text('token_hash').notNull().unique(),
	expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
	createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
	createdAt: createdAt(),
	acceptedAt: integer('accepted_at', { mode: 'timestamp_ms' }),
	acceptedBy: text('accepted_by').references(() => users.id, { onDelete: 'set null' }),
})

// --- Catalog ----------------------------------------------------------------
// Tabler icons are downloaded once on selection; only validated path coordinates are retained.
// Uploaded icons have a re-encoded WebP `image` instead and no paths.
export const typeIcons = sqliteTable('type_icons', {
	name: text('name').primaryKey(),
	paths: text('paths', { mode: 'json' }).$type<string[]>().notNull(),
	image: blob('image', { mode: 'buffer' }),
})

export const itemTypes = sqliteTable(
	'item_types',
	{
		id: id(),
		parentId: text('parent_id').references((): AnySQLiteColumn => itemTypes.id, {
			onDelete: 'restrict',
		}),
		name: text('name').notNull(),
		icon: text('icon'),
		tracking: text('tracking', { enum: TRACKING_MODES }).notNull().default('individual'),
		/** Field definitions; shape is owned by the item-type module. */
		fields: text('fields', { mode: 'json' })
			.$type<unknown[]>()
			.notNull()
			.default(sql`'[]'`),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		archivedAt: integer('archived_at', { mode: 'timestamp_ms' }),
	},
	(t) => [
		index('item_types_parent_idx').on(t.parentId),
		check('item_types_tracking', inList('tracking', TRACKING_MODES)),
	],
)

/**
 * Built-in item types (item-types/templates.ts) and the type each became on this instance.
 * `base` is the template as last applied, the common ancestor for merging template updates with admin edits.
 * A row whose type was deleted keeps `type_id` NULL, so the template never comes back.
 */
export const builtinTypes = sqliteTable('builtin_types', {
	key: text('key').primaryKey(),
	typeId: text('type_id').references(() => itemTypes.id, { onDelete: 'set null' }),
	base: text('base', { mode: 'json' }).$type<unknown>().notNull(),
	updatedAt: updatedAt(),
})

// Template field changes that sync holds back, per template key (a new template can be held before it has a builtin_types row).
// `proposed` is the template's field definition, null for a field the template dropped. Admins are notified when an entry appears or changes.
export const builtinTypeConflicts = sqliteTable('builtin_type_conflicts', {
	key: text('key').primaryKey(),
	fields: text('fields', { mode: 'json' })
		.$type<{ key: string; label: string; proposed: unknown }[]>()
		.notNull(),
})

export const locations = sqliteTable(
	'locations',
	{
		id: id(),
		parentId: text('parent_id').references((): AnySQLiteColumn => locations.id, {
			onDelete: 'restrict',
		}),
		name: text('name').notNull(),
		kind: text('kind'),
		shortCode: text('short_code').unique(),
		notes: text('notes'),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(t) => [index('locations_parent_idx').on(t.parentId)],
)

/** Photos of a location. Same blob store as `attachments` (attachments/gc.ts). The first is the cover. */
export const locationPhotos = sqliteTable(
	'location_photos',
	{
		id: id(),
		locationId: text('location_id')
			.notNull()
			.references(() => locations.id, { onDelete: 'cascade' }),
		sha256: text('sha256').notNull(),
		mime: text('mime').notNull(),
		bytes: integer('bytes').notNull(),
		originalName: text('original_name'),
		sort: integer('sort').notNull().default(0),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
	},
	(t) => [
		index('location_photos_location_idx').on(t.locationId, t.sort),
		index('location_photos_sha_idx').on(t.sha256),
	],
)

export const items = sqliteTable(
	'items',
	{
		/** UUIDv7 (Bun.randomUUIDv7()). */
		id: id(),
		typeId: text('type_id')
			.notNull()
			.references(() => itemTypes.id, { onDelete: 'restrict' }),
		name: text('name').notNull(),
		/** normalizeSearchText(name): sort key and short-query prefix match; kept by the items module. */
		nameSort: text('name_sort'),
		description: text('description'),
		ownerKind: text('owner_kind', { enum: OWNER_KINDS }).notNull().default('household'),
		/** users.id for personal items; NULL for household. */
		ownerId: text('owner_id'),
		visibility: text('visibility', { enum: VISIBILITIES }).notNull().default('household'),
		locationId: text('location_id').references(() => locations.id, { onDelete: 'set null' }),
		containerItemId: text('container_item_id').references((): AnySQLiteColumn => items.id, {
			onDelete: 'set null',
		}),
		quantity: real('quantity').notNull().default(1),
		unit: text('unit'),
		minQuantity: real('min_quantity'),
		status: text('status', { enum: ITEM_STATUSES }).notNull().default('available'),
		condition: text('condition'),
		acquiredFrom: text('acquired_from'),
		/** 'YYYY-MM-DD' */
		acquiredOn: text('acquired_on'),
		priceCents: integer('price_cents'),
		shortCode: text('short_code').unique(),
		attributes: text('attributes', { mode: 'json' })
			.$type<Record<string, unknown>>()
			.notNull()
			.default(sql`'{}'`),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		/** Optimistic locking: every edit sends the version it read. */
		version: integer('version').notNull().default(1),
	},
	(t) => [
		index('items_owner_idx').on(t.ownerKind, t.ownerId),
		index('items_type_idx').on(t.typeId),
		index('items_location_idx').on(t.locationId),
		index('items_container_idx').on(t.containerItemId),
		index('items_name_sort_idx').on(t.nameSort, t.id),
		index('items_updated_idx').on(t.updatedAt, t.id),
		index('items_status_idx').on(t.status),
		check('items_owner_kind', inList('owner_kind', OWNER_KINDS)),
		check('items_visibility', inList('visibility', VISIBILITIES)),
		check('items_status', inList('status', ITEM_STATUSES)),
		check(
			'items_owner_id',
			sql`(owner_kind = 'household' AND owner_id IS NULL) OR (owner_kind <> 'household' AND owner_id IS NOT NULL)`,
		),
	],
)

export const itemGrants = sqliteTable(
	'item_grants',
	{
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		principalId: text('principal_id').notNull(),
		level: text('level', { enum: GRANT_LEVELS }).notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.itemId, t.principalId] }),
		index('item_grants_principal_idx').on(t.principalId),
		check('item_grants_level', inList('level', GRANT_LEVELS)),
	],
)

/**
 * Relations between two items, directed: `from_item_id` <kind> `to_item_id`.
 * Both sides are deleted with either item; the events of both items keep the history.
 */
export const itemRelations = sqliteTable(
	'item_relations',
	{
		fromItemId: text('from_item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		toItemId: text('to_item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		kind: text('kind', { enum: ITEM_RELATION_KINDS }).notNull(),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
	},
	(t) => [
		primaryKey({ columns: [t.fromItemId, t.toItemId, t.kind] }),
		index('item_relations_to_idx').on(t.toItemId, t.kind),
		check('item_relations_kind', inList('kind', ITEM_RELATION_KINDS)),
		check('item_relations_not_self', sql`from_item_id <> to_item_id`),
	],
)

export const tags = sqliteTable('tags', {
	id: id(),
	name: text('name').notNull().unique(),
	color: text('color'),
})

export const itemTags = sqliteTable(
	'item_tags',
	{
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		tagId: text('tag_id')
			.notNull()
			.references(() => tags.id, { onDelete: 'cascade' }),
	},
	(t) => [primaryKey({ columns: [t.itemId, t.tagId] }), index('item_tags_tag_idx').on(t.tagId)],
)

export const attachments = sqliteTable(
	'attachments',
	{
		id: id(),
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		kind: text('kind', { enum: ATTACHMENT_KINDS }).notNull(),
		/** Content address; file lives at UPLOAD_DIR/ab/cd/<sha256>. */
		sha256: text('sha256').notNull(),
		mime: text('mime').notNull(),
		bytes: integer('bytes').notNull(),
		originalName: text('original_name'),
		sort: integer('sort').notNull().default(0),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
	},
	(t) => [
		index('attachments_item_idx').on(t.itemId, t.sort),
		index('attachments_sha_idx').on(t.sha256),
		check('attachments_kind', inList('kind', ATTACHMENT_KINDS)),
	],
)

// --- Activity ---------------------------------------------------------------
/** Event log. No FK on item_id/actor_id on purpose: history outlives deletions. */
export const events = sqliteTable(
	'events',
	{
		id: id(),
		itemId: text('item_id'),
		actorId: text('actor_id'),
		action: text('action').notNull(),
		diff: text('diff', { mode: 'json' }).$type<unknown>(),
		at: integer('at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [index('events_item_idx').on(t.itemId, t.at), index('events_at_idx').on(t.at)],
)

/** External borrowers without an account: neighbours, friends. */
export const contacts = sqliteTable('contacts', {
	id: id(),
	name: text('name').notNull(),
	email: text('email'),
	phone: text('phone'),
	notes: text('notes'),
	createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
	createdAt: createdAt(),
	updatedAt: updatedAt(),
})

/**
 * Loans.
 * The borrower is a user or a contact (exactly one is set when the loan is made; a deleted contact leaves both NULL on closed loans).
 * `lent_by` handed the item out (direct check-out or hand-over after approval).
 * `due_on` is a calendar date ('YYYY-MM-DD', Europe/Berlin); overdue is computed (status = 'out' AND due_on < today), never stored.
 */
export const loans = sqliteTable(
	'loans',
	{
		id: id(),
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		quantity: real('quantity').notNull().default(1),
		borrowerUserId: text('borrower_user_id').references(() => users.id, {
			onDelete: 'set null',
		}),
		borrowerContactId: text('borrower_contact_id').references(() => contacts.id, {
			onDelete: 'set null',
		}),
		status: text('status', { enum: LOAN_STATUSES }).notNull(),
		/** The item's status before it went out; the return restores it. Null: `available`. */
		itemStatus: text('item_status', { enum: ITEM_STATUSES }),
		note: text('note'),
		requestedBy: text('requested_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
		decidedBy: text('decided_by').references(() => users.id, { onDelete: 'set null' }),
		decidedAt: integer('decided_at', { mode: 'timestamp_ms' }),
		lentBy: text('lent_by').references(() => users.id, { onDelete: 'set null' }),
		outAt: integer('out_at', { mode: 'timestamp_ms' }),
		dueOn: text('due_on'),
		returnedAt: integer('returned_at', { mode: 'timestamp_ms' }),
		returnedBy: text('returned_by').references(() => users.id, { onDelete: 'set null' }),
		updatedAt: updatedAt(),
	},
	(t) => [
		index('loans_item_idx').on(t.itemId, t.status),
		index('loans_due_idx').on(t.status, t.dueOn),
		index('loans_borrower_idx').on(t.borrowerUserId, t.status),
		index('loans_contact_idx').on(t.borrowerContactId),
		check('loans_status', inList('status', LOAN_STATUSES)),
	],
)

/**
 * Ownership transfers: someone with `manage` offers the item to a user, the new owner accepts.
 * `from_*` is the owner when it was offered; accepting fails if the owner changed meanwhile.
 * At most one pending transfer per item.
 */
export const transfers = sqliteTable(
	'transfers',
	{
		id: id(),
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		fromOwnerKind: text('from_owner_kind', { enum: OWNER_KINDS }).notNull(),
		fromOwnerId: text('from_owner_id'),
		toOwnerId: text('to_owner_id').notNull(),
		status: text('status', { enum: TRANSFER_STATUSES }).notNull().default('pending'),
		note: text('note'),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
		resolvedBy: text('resolved_by').references(() => users.id, { onDelete: 'set null' }),
		resolvedAt: integer('resolved_at', { mode: 'timestamp_ms' }),
	},
	(t) => [
		uniqueIndex('transfers_pending_idx')
			.on(t.itemId)
			.where(sql`status = 'pending'`),
		index('transfers_to_idx').on(t.toOwnerId, t.status),
		check('transfers_status', inList('status', TRANSFER_STATUSES)),
		check('transfers_from_kind', inList('from_owner_kind', OWNER_KINDS)),
	],
)

/**
 * A split stock item's portions, one per person and at most one shared one (user_id NULL); no rows = not split.
 * While split, items.quantity is their sum and items.min_quantity is NULL (stock/service.ts).
 * Users are disabled, never deleted: `restrict` keeps the sum right.
 */
export const itemStocks = sqliteTable(
	'item_stocks',
	{
		id: id(),
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		userId: text('user_id').references(() => users.id, { onDelete: 'restrict' }),
		quantity: real('quantity').notNull(),
		minQuantity: real('min_quantity'),
	},
	(t) => [
		uniqueIndex('item_stocks_user_idx').on(t.itemId, t.userId),
		uniqueIndex('item_stocks_shared_idx')
			.on(t.itemId)
			.where(sql`user_id IS NULL`),
	],
)

/**
 * Stock changes of an item (`stock` tracking): one row per adjustment or quantity edit, with the quantity it left.
 * Events carry the same change for the history; this table is the stock ledger.
 */
export const stockMoves = sqliteTable(
	'stock_moves',
	{
		id: id(),
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		delta: real('delta').notNull(),
		quantityAfter: real('quantity_after').notNull(),
		/** Whose portion of a split item changed; NULL for the shared one and unsplit items. */
		portionUserId: text('portion_user_id').references(() => users.id, { onDelete: 'set null' }),
		reason: text('reason', { enum: STOCK_REASONS }).notNull(),
		note: text('note'),
		userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
		at: integer('at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [
		index('stock_moves_item_idx').on(t.itemId, t.at),
		check('stock_moves_reason', inList('reason', STOCK_REASONS)),
	],
)

/**
 * A user's in-app inbox (low stock, loan requests and answers, transfers).
 * No FK on item_id, like events: a notice may outlive its item.
 * The payload holds display data (names at the time); item names are read live and only when the user can still see the item.
 */
export const notifications = sqliteTable(
	'notifications',
	{
		id: id(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		kind: text('kind').notNull(),
		itemId: text('item_id'),
		payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
		readAt: integer('read_at', { mode: 'timestamp_ms' }),
		createdAt: createdAt(),
	},
	(t) => [
		index('notifications_user_idx').on(t.userId, t.createdAt),
		index('notifications_item_idx').on(t.itemId, t.kind),
	],
)

export const jobs = sqliteTable(
	'jobs',
	{
		id: id(),
		kind: text('kind').notNull(),
		payload: text('payload', { mode: 'json' })
			.$type<unknown>()
			.notNull()
			.default(sql`'{}'`),
		runAt: integer('run_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date()),
		attempts: integer('attempts').notNull().default(0),
		lockedUntil: integer('locked_until', { mode: 'timestamp_ms' }),
		doneAt: integer('done_at', { mode: 'timestamp_ms' }),
		lastError: text('last_error'),
	},
	(t) => [index('jobs_due_idx').on(t.doneAt, t.runAt)],
)

// --- Row types --------------------------------------------------------------
export type User = typeof users.$inferSelect
export type Account = typeof accounts.$inferSelect
export type Passkey = typeof passkeys.$inferSelect
export type Invite = typeof invites.$inferSelect
export type Location = typeof locations.$inferSelect
export type LocationPhoto = typeof locationPhotos.$inferSelect
export type Item = typeof items.$inferSelect
export type NewItem = typeof items.$inferInsert
export type ItemGrant = typeof itemGrants.$inferSelect
export type ItemRelationKind = (typeof ITEM_RELATION_KINDS)[number]
export type Tag = typeof tags.$inferSelect
export type Attachment = typeof attachments.$inferSelect
export type Event = typeof events.$inferSelect
export type Loan = typeof loans.$inferSelect
export type LoanStatus = (typeof LOAN_STATUSES)[number]
export type Transfer = typeof transfers.$inferSelect
export type Notification = typeof notifications.$inferSelect
export type Job = typeof jobs.$inferSelect
export type ItemStatus = (typeof ITEM_STATUSES)[number]
export type GrantLevel = (typeof GRANT_LEVELS)[number]

export const maintenanceTasks = sqliteTable(
	'maintenance_tasks',
	{
		id: id(),
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		title: text('title').notNull(),
		dueOn: text('due_on').notNull(),
		/** 0: a one-off task without interval (`unit` then means nothing); it stops once completed. */
		every: integer('every').notNull(),
		unit: text('unit', { enum: ['days', 'months'] }).notNull(),
		assigneeId: text('assignee_id').references(() => users.id, { onDelete: 'set null' }),
		stopped: integer('stopped', { mode: 'boolean' }).notNull().default(false),
		version: integer('version').notNull().default(1),
	},
	(t) => [
		index('maintenance_item_idx').on(t.itemId, t.stopped, t.dueOn),
		index('maintenance_due_idx').on(t.stopped, t.dueOn),
	],
)

export const maintenanceHistory = sqliteTable(
	'maintenance_history',
	{
		id: id(),
		taskId: text('task_id')
			.notNull()
			.references(() => maintenanceTasks.id, { onDelete: 'cascade' }),
		title: text('title').notNull(),
		dueOn: text('due_on').notNull(),
		completedOn: text('completed_on').notNull(),
		completedBy: text('completed_by').references(() => users.id, { onDelete: 'set null' }),
		costCents: integer('cost_cents'),
		note: text('note'),
		createdAt: createdAt(),
		version: integer('version').notNull().default(1),
	},
	(t) => [
		index('maintenance_history_task_idx').on(t.taskId, t.completedOn),
		index('maintenance_history_done_idx').on(t.completedOn, t.createdAt, t.id),
	],
)

export const maintenanceDocuments = sqliteTable(
	'maintenance_documents',
	{
		historyId: text('history_id')
			.notNull()
			.references(() => maintenanceHistory.id, { onDelete: 'cascade' }),
		attachmentId: text('attachment_id')
			.notNull()
			.references(() => attachments.id, { onDelete: 'cascade' }),
	},
	(t) => [primaryKey({ columns: [t.historyId, t.attachmentId] })],
)

// --- Historic sites -----------------------------------------------------------
// Places outside the home (map, wiki article). Unrelated to
// `locations`, which is the storage tree. Access rules: authz/sites.ts.
export const sites = sqliteTable(
	'sites',
	{
		id: id(),
		name: text('name').notNull(),
		/** Other names, e.g. cover or former ones; free text separated by commas. */
		aliases: text('aliases'),
		category: text('category', { enum: SITE_CATEGORIES }).notNull(),
		/** WGS 84 degrees. */
		lat: real('lat').notNull(),
		lng: real('lng').notNull(),
		condition: text('condition', { enum: SITE_CONDITIONS }),
		access: text('access', { enum: SITE_ACCESS }),
		accessNote: text('access_note'),
		heritage: text('heritage', { enum: SITE_HERITAGE }),
		usage: text('usage', { enum: SITE_USAGE }),
		/** Empty: unknown, as for `security`. */
		hazards: text('hazards', { mode: 'json' }).$type<SiteHazard[]>().notNull().default([]),
		hazardNote: text('hazard_note'),
		security: text('security', { mode: 'json' }).$type<SiteSecurity[]>().notNull().default([]),
		/** ISO date: when access, usage, hazards and security were last checked. */
		checkedOn: text('checked_on'),
		/** Free text, since datings are often vague ("um 1450", "15. Jh."). */
		built: text('built'),
		usedUntil: text('used_until'),
		/** Building data as free label/value rows, in the order shown. */
		facts: text('facts', { mode: 'json' }).$type<SiteFact[]>().notNull().default([]),
		/** Usage history as date/text rows, in the order shown; the texts cite sources as the article does. */
		timeline: text('timeline', { mode: 'json' }).$type<SiteEvent[]>().notNull().default([]),
		summary: text('summary'),
		/** Small Markdown subset; `[^3]` cites the source with number 3. */
		article: text('article').notNull().default(''),
		/** Taken over from elsewhere, e.g. a map file, and not checked by anyone yet. */
		unconfirmed: integer('unconfirmed', { mode: 'boolean' }).notNull().default(false),
		visibility: text('visibility', { enum: VISIBILITIES }).notNull().default('household'),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		/** Optimistic locking, as on items. */
		version: integer('version').notNull().default(1),
	},
	(t) => [
		index('sites_created_by_idx').on(t.createdBy),
		check('sites_category', inList('category', SITE_CATEGORIES)),
		check('sites_condition', inList('condition', SITE_CONDITIONS)),
		check('sites_access', inList('access', SITE_ACCESS)),
		check('sites_heritage', inList('heritage', SITE_HERITAGE)),
		check('sites_usage', inList('usage', SITE_USAGE)),
		check('sites_visibility', inList('visibility', VISIBILITIES)),
		check('sites_position', sql`lat between -90 and 90 and lng between -180 and 180`),
	],
)

/** The article after each change to it, the current text included. */
export const siteRevisions = sqliteTable(
	'site_revisions',
	{
		id: id(),
		siteId: text('site_id')
			.notNull()
			.references(() => sites.id, { onDelete: 'cascade' }),
		/** sites.version this text was saved as. */
		version: integer('version').notNull(),
		article: text('article').notNull(),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
	},
	(t) => [uniqueIndex('site_revisions_site_idx').on(t.siteId, t.version)],
)

/**
 * Works and web pages the sites cite, shared by all of them. Who sees and edits
 * an entry: authz/bibliography.ts.
 */
export const bibliography = sqliteTable(
	'bibliography',
	{
		id: id(),
		title: text('title').notNull(),
		subtitle: text('subtitle'),
		author: text('author'),
		publisher: text('publisher'),
		/** Free text ("um 1900", "1987, 2. Aufl."). */
		year: text('year'),
		url: text('url'),
		/** The copy in the inventory. The entry keeps its own title, so it outlives the item. */
		itemId: text('item_id').references(() => items.id, { onDelete: 'set null' }),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		/** Optimistic locking, as on items. */
		version: integer('version').notNull().default(1),
	},
	(t) => [
		index('bibliography_item_idx').on(t.itemId),
		index('bibliography_url_idx').on(t.url),
		index('bibliography_created_by_idx').on(t.createdBy),
	],
)

/** The scanned copy of an entry, read into Markdown page by page (bibliography/documents.ts). */
export const bibliographyDocuments = sqliteTable(
	'bibliography_documents',
	{
		id: id(),
		entryId: text('entry_id')
			.notNull()
			.references(() => bibliography.id, { onDelete: 'cascade' }),
		/** The PDF in the blob store. Null once someone deleted it. */
		sha256: text('sha256'),
		/** The PDF's checksum. Stays when the PDF is deleted, and never keeps a file: attachments/gc.ts ignores it. */
		pdfSha256: text('pdf_sha256'),
		originalName: text('original_name'),
		script: text('script', { enum: OCR_SCRIPTS }).notNull(),
		pageCount: integer('page_count').notNull(),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
	},
	(t) => [
		uniqueIndex('bibliography_documents_entry_idx').on(t.entryId),
		index('bibliography_documents_sha_idx').on(t.sha256),
		check('bibliography_documents_script', inList('script', OCR_SCRIPTS)),
	],
)

/** The pages read so far, without gaps. */
export const bibliographyPages = sqliteTable(
	'bibliography_pages',
	{
		id: id(),
		documentId: text('document_id')
			.notNull()
			.references(() => bibliographyDocuments.id, { onDelete: 'cascade' }),
		/** Counted from 1 in the PDF; the printed page number may differ. */
		number: integer('number').notNull(),
		/** The picture of the page (WebP) in the blob store. */
		sha256: text('sha256').notNull(),
		width: integer('width').notNull(),
		height: integer('height').notNull(),
		markdown: text('markdown').notNull(),
		/**
		 * Where each recognized word is on the scan. Always the first reading: corrections only
		 * change `markdown` (bibliography/words.ts brings the two together). Null on pages read
		 * before positions were kept.
		 */
		words: text('words', { mode: 'json' }).$type<PageLine[]>(),
		createdAt: createdAt(),
		/** Optimistic locking, as on items. */
		version: integer('version').notNull().default(1),
	},
	(t) => [
		uniqueIndex('bibliography_pages_number_idx').on(t.documentId, t.number),
		index('bibliography_pages_sha_idx').on(t.sha256),
	],
)

/** The pictures found on a page (bibliography/layout.ts). Its Markdown refers to them by name. */
export const bibliographyFigures = sqliteTable(
	'bibliography_figures',
	{
		id: id(),
		pageId: text('page_id')
			.notNull()
			.references(() => bibliographyPages.id, { onDelete: 'cascade' }),
		/** Unique within the document, e.g. "seite-012-1.webp". */
		name: text('name').notNull(),
		/** WebP in the blob store. */
		sha256: text('sha256').notNull(),
		createdAt: createdAt(),
	},
	(t) => [
		uniqueIndex('bibliography_figures_name_idx').on(t.pageId, t.name),
		index('bibliography_figures_sha_idx').on(t.sha256),
	],
)

/** A site's numbered citations. Each cites an entry; those from before the bibliography have their own text and url. */
export const siteSources = sqliteTable(
	'site_sources',
	{
		id: id(),
		siteId: text('site_id')
			.notNull()
			.references(() => sites.id, { onDelete: 'cascade' }),
		/** Cited as `[^number]`; never reused within a site, so old citations stay right. */
		number: integer('number').notNull(),
		/** No cascade: a cited entry cannot be deleted. */
		entryId: text('entry_id').references(() => bibliography.id),
		/** Where in the work, e.g. "S. 12–14". */
		pages: text('pages'),
		text: text('text'),
		url: text('url'),
		createdAt: createdAt(),
	},
	(t) => [
		uniqueIndex('site_sources_number_idx').on(t.siteId, t.number),
		index('site_sources_entry_idx').on(t.entryId),
		check('site_sources_content', sql`(entry_id is null) <> (text is null)`),
	],
)

/** Parts of a site with their own position, numbered in the order they were added. */
export const siteParts = sqliteTable(
	'site_parts',
	{
		id: id(),
		siteId: text('site_id')
			.notNull()
			.references(() => sites.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		note: text('note'),
		/** WGS 84 degrees. */
		lat: real('lat').notNull(),
		lng: real('lng').notNull(),
		/** A drawn line or area; the position is then where its number stands. */
		shape: text('shape', { mode: 'json' }).$type<SiteShape>(),
		/** Null: as the site. */
		access: text('access', { enum: SITE_PART_ACCESS }),
		hazards: text('hazards', { mode: 'json' }).$type<SiteHazard[]>().notNull().default([]),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
	},
	(t) => [
		index('site_parts_site_idx').on(t.siteId),
		check('site_parts_position', sql`lat between -90 and 90 and lng between -180 and 180`),
		check('site_parts_access', inList('access', SITE_PART_ACCESS)),
	],
)

/** Photos share the content-addressed blob store with `attachments` (attachments/gc.ts counts both). */
export const sitePhotos = sqliteTable(
	'site_photos',
	{
		id: id(),
		siteId: text('site_id')
			.notNull()
			.references(() => sites.id, { onDelete: 'cascade' }),
		sha256: text('sha256').notNull(),
		mime: text('mime').notNull(),
		bytes: integer('bytes').notNull(),
		originalName: text('original_name'),
		caption: text('caption'),
		/** Photographer or archive. */
		credit: text('credit'),
		/** Free text: "um 1910", "Oktober 2026". */
		dated: text('dated'),
		/** The pair of the then/now comparison. */
		compare: text('compare', { enum: PHOTO_COMPARE }),
		/** Free text; the grid shows the photos of a group together. */
		group: text('group_name'),
		/** The first photo is the cover. */
		sort: integer('sort').notNull().default(0),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
	},
	(t) => [
		index('site_photos_site_idx').on(t.siteId, t.sort),
		index('site_photos_sha_idx').on(t.sha256),
		uniqueIndex('site_photos_compare_idx')
			.on(t.siteId, t.compare)
			.where(sql`compare is not null`),
		check('site_photos_compare', inList('compare', PHOTO_COMPARE)),
	],
)

/** Inventory items that belong to a site ("this brick comes from there"). */
export const siteItems = sqliteTable(
	'site_items',
	{
		siteId: text('site_id')
			.notNull()
			.references(() => sites.id, { onDelete: 'cascade' }),
		itemId: text('item_id')
			.notNull()
			.references(() => items.id, { onDelete: 'cascade' }),
		createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
	},
	(t) => [
		primaryKey({ columns: [t.siteId, t.itemId] }),
		index('site_items_item_idx').on(t.itemId),
	],
)

// --- Pins of the family on the map ---------------------------------------------
/** "Zuhause", "Oma & Opa". Unrelated to `sites`. Access rules: authz/map-pins.ts. */
export const mapPins = sqliteTable(
	'map_pins',
	{
		id: id(),
		name: text('name').notNull(),
		/** The inputs check it; no constraint, so that new icons need no migration. */
		icon: text('icon').$type<MapPinIcon>().notNull(),
		/** WGS 84 degrees. */
		lat: real('lat').notNull(),
		lng: real('lng').notNull(),
		locationId: text('location_id').references(() => locations.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		/** Optimistic locking, as on items. */
		version: integer('version').notNull().default(1),
	},
	(t) => [
		index('map_pins_location_idx').on(t.locationId),
		check('map_pins_position', sql`lat between -90 and 90 and lng between -180 and 180`),
	],
)

// --- Public links -------------------------------------------------------------
/**
 * A link that shows one item or site to anyone who has it, until it expires.
 * It works only while its creator may still share the target (authz/shares.ts).
 */
export const shareLinks = sqliteTable(
	'share_links',
	{
		id: id(),
		/** SHA-256 of the token; the token itself is only in the link. */
		tokenHash: text('token_hash').notNull().unique(),
		itemId: text('item_id').references(() => items.id, { onDelete: 'cascade' }),
		siteId: text('site_id').references(() => sites.id, { onDelete: 'cascade' }),
		/** Items: also show condition and attributes. */
		showDetails: integer('show_details', { mode: 'boolean' }).notNull().default(false),
		passwordHash: text('password_hash'),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		createdBy: text('created_by')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		createdAt: createdAt(),
	},
	(t) => [
		index('share_links_item_idx').on(t.itemId),
		index('share_links_site_idx').on(t.siteId),
		check('share_links_target', sql`(item_id is null) <> (site_id is null)`),
	],
)

export type BibliographyDocument = typeof bibliographyDocuments.$inferSelect
export type BibliographyEntry = typeof bibliography.$inferSelect
export type MapPin = typeof mapPins.$inferSelect
export type ShareLink = typeof shareLinks.$inferSelect
export type Site = typeof sites.$inferSelect
export type SitePhoto = typeof sitePhotos.$inferSelect
