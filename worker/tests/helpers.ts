import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hono } from 'hono'
import { adminRoutes } from '../src/routes/admin'
import { createToken, passwordVersion } from '../src/middleware/auth'
import type { Env } from '../src/index'

export const username = 'local-test-admin'
export const jwtSecret = 'local-only-jwt-key-0123456789-abcdef'

// 用真正的 SQLite 跑 migrations，測試吃的是實際資料表結構
export function createDb(): { db: D1Database; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:')
  const dir = join(import.meta.dirname, '..', 'migrations')
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    raw.exec(readFileSync(join(dir, file), 'utf8'))
  }
  // 預設有一個後台帳號（登入名 = username），token 驗證才查得到；密碼雜湊是佔位，不能登入
  raw.exec(`INSERT INTO admins (email, password_hash, hash_type, created_at)
    VALUES ('${username}', 'pbkdf2-sha256$placeholder', 'pbkdf2', '2026-01-01T00:00:00.000Z')`)
  const db = {
    prepare(sql: string) {
      const make = (args: unknown[]): any => ({
        bind: (...next: unknown[]) => make(next),
        runSync: () => {
          const r = raw.prepare(sql).run(...(args as never[]))
          return { meta: { changes: Number(r.changes) } }
        },
        first: async () => (raw.prepare(sql).get(...(args as never[])) as unknown) ?? null,
        all: async () => ({ results: raw.prepare(sql).all(...(args as never[])) }),
        run: async () => {
          const r = raw.prepare(sql).run(...(args as never[]))
          return { meta: { changes: Number(r.changes) } }
        },
      })
      return make([])
    },
    // D1 batch 是單一交易：全部成功或全部還原
    async batch(stmts: Array<{ runSync: () => { meta: { changes: number } } }>) {
      raw.exec('BEGIN')
      try {
        const out = stmts.map((s) => s.runSync())
        raw.exec('COMMIT')
        return out
      } catch (e) {
        raw.exec('ROLLBACK')
        throw e
      }
    },
  }
  return { db: db as unknown as D1Database, raw }
}

export function createBucket() {
  const store = new Map<string, { body: Uint8Array; contentType?: string }>()
  const bucket = {
    async put(key: string, value: ReadableStream, opts?: { httpMetadata?: { contentType?: string } }) {
      const body = new Uint8Array(await new Response(value).arrayBuffer())
      store.set(key, { body, contentType: opts?.httpMetadata?.contentType })
    },
  }
  return { bucket: bucket as unknown as R2Bucket, store }
}

export function adminApp(bindings: Partial<Env['Bindings']>) {
  const app = new Hono<Env>()
  app.route('/api/admin', adminRoutes)
  const env = { JWT_SECRET: jwtSecret, ...bindings } as Env['Bindings']
  return {
    request: (path: string, init?: RequestInit) => app.request(path, init, env),
  }
}

// 測試帳號預設的佔位雜湊；測試若換過密碼，把新的雜湊傳進來
export const placeholderHash = 'pbkdf2-sha256$placeholder'
export async function adminHeaders(extra: Record<string, string> = {}, passwordHash = placeholderHash) {
  const token = await createToken({ username, role: 'admin', pv: await passwordVersion(passwordHash, jwtSecret) }, jwtSecret)
  return { Authorization: `Bearer ${token}`, ...extra }
}

// 假的 EMAIL binding：記錄寄出內容；fail 設為 true 時模擬寄信服務設錯
export type SentMail = {
  from: { email: string; name: string }; to: string; replyTo: string; subject: string; text: string; html: string
}
export function createMailer() {
  const sent: SentMail[] = []
  const state = { fail: false }
  const EMAIL = {
    async send(m: SentMail) {
      if (state.fail) throw Object.assign(new Error('sender domain not available'), { code: 'E_SENDER_DOMAIN_NOT_AVAILABLE' })
      sent.push(m)
      return { messageId: `m${sent.length}` }
    },
  } as unknown as SendEmail
  return { EMAIL, sent, state }
}

// 公開報名前面有 Turnstile 真人驗證關卡（ZER-1688）。測試不連 Cloudflare：
// 換掉全域 fetch，攔下 siteverify，回傳指定結果；其他網址照常。
export const turnstileEnv = { TURNSTILE_SECRET: 'test-turnstile-secret', TURNSTILE_HOSTNAMES: 'ipat.test' }
export const turnstileHeader = { 'X-Turnstile-Token': 'test-token' }
export const siteverifyPass = { success: true, hostname: 'ipat.test', action: 'register' }

export function stubSiteverify(reply: Record<string, unknown> | (() => Response | Promise<Response>) = siteverifyPass) {
  const real = globalThis.fetch
  const calls: URLSearchParams[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!url.startsWith('https://challenges.cloudflare.com/turnstile/v0/siteverify')) return real(input, init)
    calls.push(new URLSearchParams(String(init?.body ?? '')))
    return typeof reply === 'function' ? reply() : Response.json(reply)
  }) as typeof fetch
  return { calls, restore: () => { globalThis.fetch = real } }
}
