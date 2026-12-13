-- Preserve the previous book defaults on types with an active ISBN field,
-- including types inheriting ISBN from a parent.
WITH RECURSIVE book_types(id) AS (
  SELECT t.id FROM item_types t, json_each(t.fields) f
  WHERE f.value ->> 'kind' = 'isbn' AND NOT coalesce(f.value ->> 'hidden', 0)
  UNION
  SELECT t.id FROM item_types t JOIN book_types b ON t.parent_id = b.id
)
UPDATE item_types SET fields = (
  SELECT json_group_array(json(CASE
    WHEN f.value ->> 'kind' = 'text'
      AND f.value ->> 'key' IN ('authors', 'author', 'publisher', 'language')
      AND NOT coalesce(f.value ->> 'hidden', 0)
    THEN json_insert(f.value, '$.suggestValues', json('true'))
    ELSE f.value END))
  FROM json_each(item_types.fields) f
) WHERE id IN (SELECT id FROM book_types);
