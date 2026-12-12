-- Fold group grants and group ownership into direct user grants. Keep the
-- strongest grant when several groups or an existing user grant apply.
WITH former_access(item_id, user_id, level) AS (
	SELECT g.item_id, m.user_id,
		CASE g.level WHEN 'view' THEN 1 WHEN 'use' THEN 2 WHEN 'edit' THEN 3 ELSE 4 END
	FROM item_grants g
	JOIN group_members m ON m.group_id = g.principal_id
	WHERE g.principal_kind = 'group'
	UNION ALL
	SELECT i.id, m.user_id, 4
	FROM items i
	JOIN group_members m ON m.group_id = i.owner_id
	WHERE i.owner_kind = 'group'
),
user_access AS (
	SELECT a.item_id, a.user_id,
		MIN(MAX(a.level), CASE u.role WHEN 'guest' THEN 2 ELSE 4 END) AS level
	FROM former_access a
	JOIN users u ON u.id = a.user_id
	GROUP BY a.item_id, a.user_id
)
INSERT INTO item_grants (item_id, principal_kind, principal_id, level)
SELECT item_id, 'user', user_id,
	CASE level WHEN 1 THEN 'view' WHEN 2 THEN 'use' WHEN 3 THEN 'edit' ELSE 'manage' END
FROM user_access
WHERE true
ON CONFLICT (item_id, principal_kind, principal_id) DO UPDATE SET level = excluded.level
WHERE instr('view use edit manage', excluded.level) > instr('view use edit manage', item_grants.level);
--> statement-breakpoint
DELETE FROM item_grants WHERE principal_kind = 'group';
--> statement-breakpoint
-- Preserve historical group names in event diffs before removing the directory.
UPDATE events
SET diff = json_set(diff, '$.principalName', (
	SELECT name FROM groups WHERE id = json_extract(events.diff, '$.principalId')
))
WHERE json_extract(diff, '$.principalKind') = 'group' AND item_id IS NOT NULL;
--> statement-breakpoint
UPDATE events
SET diff = json_set(diff, '$.ownerName', json_object(
	'from', (SELECT name FROM groups WHERE id = json_extract(events.diff, '$.ownerId.from')
		AND json_extract(events.diff, '$.ownerKind.from') = 'group'),
	'to', (SELECT name FROM groups WHERE id = json_extract(events.diff, '$.ownerId.to')
		AND json_extract(events.diff, '$.ownerKind.to') = 'group')
))
WHERE item_id IS NOT NULL AND (
	json_extract(diff, '$.ownerKind.from') = 'group' OR json_extract(diff, '$.ownerKind.to') = 'group'
);
--> statement-breakpoint
-- Cancel offers based on a retired participant or a group-owned item. Keep the
-- original participants and notes on the closed transfer record.
INSERT INTO events (id, item_id, action, diff, at)
SELECT lower(hex(randomblob(16))), t.item_id, 'item.transfer_cancelled', json_object(
	'transferId', t.id,
	'ownerKind', json_object('from', t.from_owner_kind, 'to', t.to_owner_kind),
	'ownerId', json_object('from', t.from_owner_id, 'to', t.to_owner_id),
	'ownerName', json_object('from', source.name, 'to', target.name)
), CAST(unixepoch('subsec') * 1000 AS INTEGER)
FROM transfers t
JOIN items i ON i.id = t.item_id
LEFT JOIN groups source ON source.id = t.from_owner_id AND t.from_owner_kind = 'group'
LEFT JOIN groups target ON target.id = t.to_owner_id AND t.to_owner_kind = 'group'
WHERE t.status = 'pending'
	AND (t.from_owner_kind = 'group' OR t.to_owner_kind = 'group' OR i.owner_kind = 'group');
--> statement-breakpoint
UPDATE transfers
SET status = 'cancelled', resolved_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
WHERE status = 'pending' AND (from_owner_kind = 'group' OR to_owner_kind = 'group'
	OR item_id IN (SELECT id FROM items WHERE owner_kind = 'group'));
--> statement-breakpoint
-- Admins already have manage access. Assign the oldest active admin and
-- preserve visibility so ownership changes cannot expose private items.
CREATE TEMP TABLE group_item_owner (id TEXT NOT NULL);
--> statement-breakpoint
INSERT INTO group_item_owner (id)
SELECT (SELECT id FROM users WHERE role = 'admin' AND disabled_at IS NULL ORDER BY created_at, id LIMIT 1)
WHERE EXISTS (SELECT 1 FROM items WHERE owner_kind = 'group');
--> statement-breakpoint
INSERT INTO events (id, item_id, action, diff, at)
SELECT lower(hex(randomblob(16))), i.id, 'item.owner_changed', json_object(
	'ownerKind', json_object('from', 'group', 'to', 'user'),
	'ownerId', json_object('from', i.owner_id, 'to', o.id),
	'ownerName', json_object('from', g.name)
), CAST(unixepoch('subsec') * 1000 AS INTEGER)
FROM items i CROSS JOIN group_item_owner o
LEFT JOIN groups g ON g.id = i.owner_id
WHERE i.owner_kind = 'group';
--> statement-breakpoint
-- Leave name_sort and the full-text documents intact. Ownership is outside the search index.
UPDATE items
SET owner_kind = 'user', owner_id = (SELECT id FROM group_item_owner),
	version = version + 1, updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
WHERE owner_kind = 'group';
--> statement-breakpoint
DROP TABLE group_item_owner;
--> statement-breakpoint
DROP TABLE `group_members`;--> statement-breakpoint
DROP TABLE `groups`;--> statement-breakpoint
CREATE TABLE `__new_item_grants` (
	`item_id` text NOT NULL,
	`principal_kind` text NOT NULL,
	`principal_id` text NOT NULL,
	`level` text NOT NULL,
	PRIMARY KEY(`item_id`, `principal_kind`, `principal_id`),
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "item_grants_principal_kind" CHECK(principal_kind IN ('user')),
	CONSTRAINT "item_grants_level" CHECK(level IN ('view','use','edit','manage'))
);
--> statement-breakpoint
INSERT INTO `__new_item_grants`("item_id", "principal_kind", "principal_id", "level") SELECT "item_id", "principal_kind", "principal_id", "level" FROM `item_grants`;--> statement-breakpoint
DROP TABLE `item_grants`;--> statement-breakpoint
ALTER TABLE `__new_item_grants` RENAME TO `item_grants`;--> statement-breakpoint
CREATE INDEX `item_grants_principal_idx` ON `item_grants` (`principal_kind`,`principal_id`);--> statement-breakpoint
CREATE TABLE `__new_items` (
	`id` text PRIMARY KEY NOT NULL,
	`type_id` text NOT NULL,
	`name` text NOT NULL,
	`name_sort` text,
	`description` text,
	`owner_kind` text DEFAULT 'household' NOT NULL,
	`owner_id` text,
	`visibility` text DEFAULT 'household' NOT NULL,
	`location_id` text,
	`container_item_id` text,
	`quantity` real DEFAULT 1 NOT NULL,
	`unit` text,
	`min_quantity` real,
	`status` text DEFAULT 'available' NOT NULL,
	`condition` text,
	`acquired_on` text,
	`price_cents` integer,
	`barcode` text,
	`short_code` text,
	`attributes` text DEFAULT '{}' NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`type_id`) REFERENCES `item_types`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`container_item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "items_owner_kind" CHECK(owner_kind IN ('household','user')),
	CONSTRAINT "items_visibility" CHECK(visibility IN ('household','private')),
	CONSTRAINT "items_status" CHECK(status IN ('available','in_use','on_loan','needs_repair','lost','outgrown','archived','given_away','sold','disposed')),
	CONSTRAINT "items_owner_id" CHECK((owner_kind = 'household' AND owner_id IS NULL) OR (owner_kind <> 'household' AND owner_id IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO `__new_items`("id", "type_id", "name", "name_sort", "description", "owner_kind", "owner_id", "visibility", "location_id", "container_item_id", "quantity", "unit", "min_quantity", "status", "condition", "acquired_on", "price_cents", "barcode", "short_code", "attributes", "created_by", "created_at", "updated_at", "version") SELECT "id", "type_id", "name", "name_sort", "description", "owner_kind", "owner_id", "visibility", "location_id", "container_item_id", "quantity", "unit", "min_quantity", "status", "condition", "acquired_on", "price_cents", "barcode", "short_code", "attributes", "created_by", "created_at", "updated_at", "version" FROM `items`;--> statement-breakpoint
DROP TABLE `items`;--> statement-breakpoint
ALTER TABLE `__new_items` RENAME TO `items`;--> statement-breakpoint
CREATE UNIQUE INDEX `items_short_code_unique` ON `items` (`short_code`);--> statement-breakpoint
CREATE INDEX `items_owner_idx` ON `items` (`owner_kind`,`owner_id`);--> statement-breakpoint
CREATE INDEX `items_type_idx` ON `items` (`type_id`);--> statement-breakpoint
CREATE INDEX `items_location_idx` ON `items` (`location_id`);--> statement-breakpoint
CREATE INDEX `items_container_idx` ON `items` (`container_item_id`);--> statement-breakpoint
CREATE INDEX `items_barcode_idx` ON `items` (`barcode`);--> statement-breakpoint
CREATE INDEX `items_name_sort_idx` ON `items` (`name_sort`,`id`);--> statement-breakpoint
CREATE INDEX `items_updated_idx` ON `items` (`updated_at`,`id`);--> statement-breakpoint
CREATE INDEX `items_status_idx` ON `items` (`status`);--> statement-breakpoint
CREATE TABLE `__new_transfers` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`from_owner_kind` text NOT NULL,
	`from_owner_id` text,
	`to_owner_kind` text NOT NULL,
	`to_owner_id` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`note` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	`resolved_by` text,
	`resolved_at` integer,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`resolved_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "transfers_pending_owner_kinds" CHECK(status <> 'pending' OR (from_owner_kind <> 'group' AND to_owner_kind = 'user')),
	CONSTRAINT "transfers_status" CHECK(status IN ('pending','accepted','declined','forced','cancelled')),
	CONSTRAINT "transfers_to_kind" CHECK(to_owner_kind IN ('user','group')),
	CONSTRAINT "transfers_from_kind" CHECK(from_owner_kind IN ('household','user','group'))
);
--> statement-breakpoint
INSERT INTO `__new_transfers`("id", "item_id", "from_owner_kind", "from_owner_id", "to_owner_kind", "to_owner_id", "status", "note", "created_by", "created_at", "resolved_by", "resolved_at") SELECT "id", "item_id", "from_owner_kind", "from_owner_id", "to_owner_kind", "to_owner_id", "status", "note", "created_by", "created_at", "resolved_by", "resolved_at" FROM `transfers`;--> statement-breakpoint
DROP TABLE `transfers`;--> statement-breakpoint
ALTER TABLE `__new_transfers` RENAME TO `transfers`;--> statement-breakpoint
CREATE UNIQUE INDEX `transfers_pending_idx` ON `transfers` (`item_id`) WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX `transfers_to_idx` ON `transfers` (`to_owner_kind`,`to_owner_id`,`status`);
--> statement-breakpoint
-- Fail inside the migration transaction if rebuilding tables broke a reference.
CREATE TEMP TABLE group_migration_integrity (violations INTEGER CHECK (violations = 0));
--> statement-breakpoint
INSERT INTO group_migration_integrity SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE group_migration_integrity;
