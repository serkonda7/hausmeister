DROP INDEX `items_barcode_idx`;
--> statement-breakpoint
ALTER TABLE `items` DROP COLUMN `barcode`;
--> statement-breakpoint
-- Remove retired barcode attributes, including values inherited from parent types.
WITH RECURSIVE retired(type_id, key) AS (
  SELECT t.id, f.value ->> 'key' FROM item_types t, json_each(t.fields) f
  WHERE f.value ->> 'kind' = 'barcode'
  UNION
  SELECT t.id, r.key FROM item_types t JOIN retired r ON t.parent_id = r.type_id
)
UPDATE items SET attributes = (
  SELECT json_group_object(a.key, json(items.attributes -> a.fullkey))
  FROM json_each(items.attributes) a
  WHERE a.key NOT IN (SELECT key FROM retired WHERE type_id = items.type_id)
) WHERE type_id IN (SELECT type_id FROM retired);
--> statement-breakpoint
UPDATE item_types SET fields = (
  SELECT json_group_array(json(f.value)) FROM json_each(item_types.fields) f
  WHERE f.value ->> 'kind' <> 'barcode'
) WHERE EXISTS (SELECT 1 FROM json_each(fields) f WHERE f.value ->> 'kind' = 'barcode');
--> statement-breakpoint
-- Startup rebuilds the index without the deleted codes.
DELETE FROM items_fts;
