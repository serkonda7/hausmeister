ALTER TABLE `loans` ADD `item_status` text;--> statement-breakpoint
-- Loans that are out now: the status from before is in the event of the handover.
UPDATE `loans` SET `item_status` = (
	SELECT CASE json_extract(e.`diff`, '$.status.from') WHEN 'lost' THEN 'available' ELSE json_extract(e.`diff`, '$.status.from') END FROM `events` e
	WHERE e.`item_id` = `loans`.`item_id` AND e.`action` = 'item.lent'
		AND json_extract(e.`diff`, '$.loanId') = `loans`.`id`
	ORDER BY e.`at` DESC LIMIT 1
) WHERE `status` = 'out';
