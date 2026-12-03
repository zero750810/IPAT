// 名額只計正取人數；候補不占名額。報名、課程列表、後台共用這一份 SQL。
export const acceptedCountSql = (courseAlias: string) =>
  `COALESCE((SELECT SUM(r.participants) FROM registrations r WHERE r.course_id = ${courseAlias}.id AND r.status = 'accepted'), 0)`
