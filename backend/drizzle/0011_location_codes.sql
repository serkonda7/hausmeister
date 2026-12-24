-- Rebuild location labels from their paths on open. Item labels stay valid.
UPDATE locations SET short_code = NULL;
