ALTER TABLE `connections` ADD `machine` text;--> statement-breakpoint
UPDATE `connections` SET `machine` = (
  SELECT json_object('host', json_extract(`tasks`.`input`, '$.host'), 'id', json_extract(`made`.`result`, '$'))
  FROM `tasks`
  JOIN `task_steps` AS `made` ON `made`.`task_id` = `tasks`.`id` AND `made`.`id` = 'number'
  JOIN `task_steps` AS `app` ON `app`.`task_id` = `tasks`.`id` AND `app`.`id` = 'agent'
  WHERE `tasks`.`kind` = 'host.place' AND `tasks`.`state` = 'done'
    AND json_extract(`app`.`result`, '$') = `connections`.`id`
  ORDER BY `tasks`.`created_at` DESC LIMIT 1
);
