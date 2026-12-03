// 後台個人帳號驗證（ZER-1683）：新站 PBKDF2、舊站 Firebase scrypt（成功後當場升級為 PBKDF2）。
import { hashPassword, verifyPassword } from './password'
import { FirebaseParamsError, readFirebaseParams, verifyFirebaseScrypt } from './firebase-scrypt'

export type AuthEnv = {
  DB: D1Database
  FIREBASE_SCRYPT_SIGNER_KEY?: string
  FIREBASE_SCRYPT_SALT_SEPARATOR?: string
  FIREBASE_SCRYPT_ROUNDS?: string
  FIREBASE_SCRYPT_MEM_COST?: string
}

type AdminRow = {
  email: string
  password_hash: string
  hash_type: 'pbkdf2' | 'firebase-scrypt'
  firebase_salt: string | null
}

export const normalizeLoginName = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '')

// 不存在的帳號也跑一次 PBKDF2（用任意密碼對固定雜湊），避免從回應時間猜出帳號是否存在
const DUMMY_HASH = 'pbkdf2-sha256$100000$AAECAwQFBgcICQoLDA0ODw==$raWdZ+1Nx2gPwiDl3ASn7+LjwIpmYUkh2EeYKSYq5A8='

export type AuthResult = { ok: true; loginName: string } | { ok: false; reason: 'invalid' | 'misconfigured' }

export async function authenticateAdmin(env: AuthEnv, rawName: unknown, password: unknown): Promise<AuthResult> {
  const loginName = normalizeLoginName(rawName)
  const pw = typeof password === 'string' ? password : ''
  const row = loginName
    ? await env.DB.prepare('SELECT email, password_hash, hash_type, firebase_salt FROM admins WHERE email = ?')
        .bind(loginName).first<AdminRow>()
    : null

  if (!row || !pw) {
    await verifyPassword(pw, DUMMY_HASH)
    return { ok: false, reason: 'invalid' }
  }

  let ok = false
  if (row.hash_type === 'pbkdf2') {
    try {
      ok = await verifyPassword(pw, row.password_hash)
    } catch {
      return { ok: false, reason: 'misconfigured' }
    }
  } else {
    try {
      ok = await verifyFirebaseScrypt(pw, row.password_hash, row.firebase_salt ?? '', readFirebaseParams(env))
    } catch (e) {
      if (e instanceof FirebaseParamsError) return { ok: false, reason: 'misconfigured' }
      return { ok: false, reason: 'invalid' } // 資料列的 base64 壞掉等：當作登入失敗
    }
  }
  if (!ok) return { ok: false, reason: 'invalid' }

  const now = new Date().toISOString()
  if (row.hash_type === 'firebase-scrypt') {
    // 升級：只在仍是舊雜湊時覆寫，避免與同時的登入互相蓋
    await env.DB.prepare(
      `UPDATE admins SET password_hash = ?, hash_type = 'pbkdf2', firebase_salt = NULL, last_login_at = ?
       WHERE email = ? AND hash_type = 'firebase-scrypt'`
    ).bind(await hashPassword(pw), now, row.email).run()
  } else {
    await env.DB.prepare('UPDATE admins SET last_login_at = ? WHERE email = ?').bind(now, row.email).run()
  }
  return { ok: true, loginName: row.email }
}
