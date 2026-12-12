-- Preserve the IDs needed by the deferred v1.2 upgrade before dropping keys.
-- Fresh databases and databases where that upgrade already ran need no marker.
INSERT INTO `events` (`id`, `action`, `diff`, `at`)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-8' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
       'item_type.legacy_upgrade_targets', json_group_object(`key`, `id`), unixepoch() * 1000
FROM `item_types`
WHERE `key` IN ('electronics', 'spare_part')
  AND NOT EXISTS (SELECT 1 FROM `events` WHERE `action` = 'item_type.templates_upgraded_v1_2')
HAVING count(*) > 0;--> statement-breakpoint
DROP INDEX `item_types_key_unique`;--> statement-breakpoint
ALTER TABLE `item_types` DROP COLUMN `key`;
