CREATE TABLE `type_icons` (
	`name` text PRIMARY KEY NOT NULL,
	`paths` text NOT NULL
);
--> statement-breakpoint
UPDATE item_types SET icon = CASE icon
  WHEN 'power_tool' THEN 'plug'
  WHEN 'saw' THEN 'axe'
  WHEN 'screw' THEN 'nut'
  WHEN 'gear' THEN 'settings'
  WHEN 'broom' THEN 'brush'
  WHEN 'laptop' THEN 'device-laptop'
  WHEN 'phone' THEN 'device-mobile'
  WHEN 'tv' THEN 'device-tv'
  WHEN 'game' THEN 'device-gamepad-2'
  WHEN 'toy' THEN 'horse-toy'
  WHEN 'kitchen' THEN 'tools-kitchen-2'
  WHEN 'sport' THEN 'ball-football'
  WHEN 'document' THEN 'file-text'
  WHEN 'medicine' THEN 'pill'
  ELSE icon
END;
