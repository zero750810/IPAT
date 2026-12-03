import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hono } from 'hono'
import { adminRoutes } from '../src/routes/admin'
import { createToken } from '../src/middleware/auth'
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
      const make = (args: unknown[]) => ({
        bind: (...next: unknown[]) => make(next),
        first: async () => (raw.prepare(sql).get(...(args as never[])) as unknown) ?? null,
        all: async () => ({ results: raw.prepare(sql).all(...(args as never[])) }),
        run: async () => {
          const r = raw.prepare(sql).run(...(args as never[]))
          return { meta: { changes: Number(r.changes) } }
        },
      })
      return make([])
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

export async function adminHeaders(extra: Record<string, string> = {}) {
  const token = await createToken({ username, role: 'admin' }, jwtSecret)
  return { Authorization: `Bearer ${token}`, ...extra }
}
