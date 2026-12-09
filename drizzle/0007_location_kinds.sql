-- Location kinds: shelf merges into furniture, drawer becomes compartment, area and missing kinds become other.
UPDATE `locations` SET `kind` = 'furniture' WHERE `kind` = 'shelf';--> statement-breakpoint
UPDATE `locations` SET `kind` = 'compartment' WHERE `kind` = 'drawer';--> statement-breakpoint
UPDATE `locations` SET `kind` = 'other' WHERE `kind` IS NULL OR `kind` NOT IN ('building', 'floor', 'room', 'furniture', 'compartment', 'box', 'other');
