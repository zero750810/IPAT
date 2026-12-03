-- 報名狀態：accepted = 正取，waitlisted = 候補。既有資料都是正取。
ALTER TABLE registrations ADD COLUMN status TEXT NOT NULL DEFAULT 'accepted';
