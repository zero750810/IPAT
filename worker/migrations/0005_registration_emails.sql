-- 報名確認信、開課前提醒信的寄出時間（ISO 字串）。NULL = 還沒寄；用來防重複寄。
ALTER TABLE registrations ADD COLUMN confirmation_sent_at TEXT;
ALTER TABLE registrations ADD COLUMN reminder_sent_at TEXT;
