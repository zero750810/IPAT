// 名額只計正取人數；候補不占名額。報名、課程列表、後台共用這一份 SQL。
export const acceptedCountSql = (courseAlias: string) =>
  `COALESCE((SELECT SUM(r.participants) FROM registrations r WHERE r.course_id = ${courseAlias}.id AND r.status = 'accepted'), 0)`

// 候補筆數：有人在候補時，新報名一律候補（ZER-1693），前台據此顯示額滿。
export const waitlistedCountSql = (courseAlias: string) =>
  `(SELECT COUNT(*) FROM registrations w WHERE w.course_id = ${courseAlias}.id AND w.status = 'waitlisted')`

// 候補第幾位：同課程候補者依報名先後（created_at、同秒再比 rowid）排序。
// 正取回 NULL。確認信、提醒信共用這一份。
export const waitlistPositionSql = (regAlias: string) =>
  `CASE WHEN ${regAlias}.status = 'waitlisted' THEN (
    SELECT COUNT(*) FROM registrations w
    WHERE w.course_id = ${regAlias}.course_id AND w.status = 'waitlisted'
      AND (w.created_at < ${regAlias}.created_at
        OR (w.created_at = ${regAlias}.created_at AND w.rowid <= ${regAlias}.rowid))
  ) ELSE NULL END`
