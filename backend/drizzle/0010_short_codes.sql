-- openDatabase fills these using the same generators as new records and
-- rebuilds the affected search documents before returning the database.
UPDATE items SET short_code = NULL, version = version + 1;
--> statement-breakpoint
UPDATE locations SET short_code = NULL;
