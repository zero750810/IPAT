-- 報名名單：報到、匯款狀態（0 = 否，1 = 是）
ALTER TABLE registrations ADD COLUMN checked_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE registrations ADD COLUMN paid INTEGER NOT NULL DEFAULT 0;
