-- Remove ratings without an author: bare scores and entries whose userId is null.
-- Rating keys include those inherited from parent types. The new version makes
-- open item forms reload, so they cannot write an old score back.
WITH RECURSIVE rating(type_id, key) AS (
  SELECT t.id, f.value ->> 'key' FROM item_types t, json_each(t.fields) f
  WHERE f.value ->> 'kind' = 'rating'
  UNION
  SELECT t.id, r.key FROM item_types t JOIN rating r ON t.parent_id = r.type_id
), unassigned(item_id, key) AS (
  SELECT i.id, a.key
  FROM items i JOIN rating r ON r.type_id = i.type_id, json_each(i.attributes) a
  WHERE a.key = r.key AND (
    a.type IN ('integer', 'real')
    OR (a.type = 'array' AND EXISTS (
      SELECT 1 FROM json_each(i.attributes, a.fullkey) e
      WHERE e.type = 'object' AND json_type(i.attributes, e.fullkey || '.userId') = 'null'
    ))
  )
)
UPDATE items SET version = version + 1, attributes = (
  SELECT json_group_object(kept.key, json(kept.value)) FROM (
    SELECT a.key, CASE
      WHEN a.key NOT IN (SELECT key FROM unassigned WHERE item_id = items.id)
        THEN items.attributes -> a.fullkey
      WHEN a.type = 'array' THEN (
        SELECT nullif(json_group_array(json(items.attributes -> e.fullkey)), '[]')
        FROM json_each(items.attributes, a.fullkey) e
        WHERE json_type(items.attributes, e.fullkey || '.userId') IS NOT 'null'
      )
    END AS value
    FROM json_each(items.attributes) a
  ) kept WHERE kept.value IS NOT NULL
) WHERE id IN (SELECT item_id FROM unassigned);
--> statement-breakpoint
-- Startup rebuilds the index without the deleted scores.
DELETE FROM items_fts;
