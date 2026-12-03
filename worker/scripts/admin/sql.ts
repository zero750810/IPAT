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
  // Identity Toolkit 匯出用 memoryCost；firebase CLI 匯出用 memCost
  hashConfig?: { rounds?: number; memoryCost?: number; memCost?: number; mem_cost?: number }
  users?: Array<{ email?: string; passwordHash?: string; salt?: string; disabled?: boolean }>
}

// Identity Toolkit API 以網址版 base64（- _）回傳 passwordHash／salt；firebase CLI 為標準版。一律轉成標準版存。
const toStdBase64 = (v: string | undefined): string => (v ?? '').replace(/-/g, '+').replace(/_/g, '/')

// 回傳 SQL 與統計；已存在的列用 INSERT OR IGNORE 不覆寫。
export function importSql(data: FirebaseExport, nowIso: string): { sql: string; imported: number; skipped: number } {
  const lines: string[] = []
  let skipped = 0
  for (const u of data.users ?? []) {
    const name = normalizeLoginName(u.email)
    const hash = toStdBase64(u.passwordHash)
    const salt = toStdBase64(u.salt)
    if (!name || u.disabled || !hash || !salt || !BASE64.test(hash) || !BASE64.test(salt)) {
      skipped++
      continue
    }
    lines.push(
      `INSERT OR IGNORE INTO admins (email, password_hash, hash_type, firebase_salt, created_at) VALUES (${q(name)}, ${q(hash)}, 'firebase-scrypt', ${q(salt)}, ${q(nowIso)});`
    )
  }
  return { sql: lines.join('\n') + '\n', imported: lines.length, skipped }
}

// 帳號檔的雜湊參數須與 wrangler.toml 一致（參數以 wrangler.toml 為準，這裡只做一致性檢查）
export function hashConfigMatches(hc: FirebaseExport['hashConfig'], rounds: number, memCost: number): boolean {
  if (!hc) return true
  return hc.rounds === rounds && (hc.memoryCost ?? hc.memCost ?? hc.mem_cost) === memCost
}
