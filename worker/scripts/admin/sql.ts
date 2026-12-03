// 管理員指令共用：把資料轉成 SQL 字串（set-password 與 import-firebase 用，測試直接呼叫）。
import { normalizeLoginName } from '../../src/lib/admin-auth'

const q = (v: string) => `'${v.replace(/'/g, "''")}'`
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

export function upsertPasswordSql(email: string, pbkdf2Hash: string, nowIso: string): string {
  const name = normalizeLoginName(email)
  if (!name) throw new Error('登入名不可為空')
  return `INSERT INTO admins (email, password_hash, hash_type, firebase_salt, created_at)
VALUES (${q(name)}, ${q(pbkdf2Hash)}, 'pbkdf2', NULL, ${q(nowIso)})
ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash, hash_type = 'pbkdf2', firebase_salt = NULL;
`
}

export type FirebaseExport = {
  hashConfig?: { rounds?: number; memCost?: number; mem_cost?: number }
  users?: Array<{ email?: string; passwordHash?: string; salt?: string; disabled?: boolean }>
}

// 回傳 SQL 與統計；已存在的列用 INSERT OR IGNORE 不覆寫。
export function importSql(data: FirebaseExport, nowIso: string): { sql: string; imported: number; skipped: number } {
  const lines: string[] = []
  let skipped = 0
  for (const u of data.users ?? []) {
    const name = normalizeLoginName(u.email)
    if (!name || u.disabled || !u.passwordHash || !u.salt || !BASE64.test(u.passwordHash) || !BASE64.test(u.salt)) {
      skipped++
      continue
    }
    lines.push(
      `INSERT OR IGNORE INTO admins (email, password_hash, hash_type, firebase_salt, created_at) VALUES (${q(name)}, ${q(u.passwordHash)}, 'firebase-scrypt', ${q(u.salt)}, ${q(nowIso)});`
    )
  }
  return { sql: lines.join('\n') + '\n', imported: lines.length, skipped }
}
