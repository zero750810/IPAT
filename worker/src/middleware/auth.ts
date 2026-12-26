import { Context, Next } from 'hono'
import type { Env } from '../index'

export async function authMiddleware(c: Context<Env>, next: Next) {
  const authHeader = c.req.header('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json({ error: '未授權' }, 401)
  }

  const token = authHeader.slice(7)
  try {
    const payload = await verifyToken(token, c.env.JWT_SECRET)
    if (payload.role !== 'admin') {
      return c.json({ error: '無後台存取權限' }, 403)
    }
    // 帳號已從管理員表刪除＝權限被撤銷
    const row = typeof payload.username === 'string'
      ? await c.env.DB.prepare('SELECT password_hash FROM admins WHERE email = ?').bind(payload.username).first<{ password_hash: string }>()
      : null
    if (!row) return c.json({ error: 'Token 無效或已過期' }, 401)
    // 密碼換過（自己改、指令重設、刪掉重建）＝以前發出的登入全部失效
    if (payload.pv !== await passwordVersion(row.password_hash, c.env.JWT_SECRET)) {
      return c.json({ error: 'Token 無效或已過期' }, 401)
    }
    c.set('user' as never, payload)
    await next()
  } catch {
    return c.json({ error: 'Token 無效或已過期' }, 401)
  }
}

// 目前密碼的指紋，放進 token；用 JWT_SECRET 算，看不出原本的雜湊
export async function passwordVersion(passwordHash: string, secret: string): Promise<string> {
  assertSecret(secret)
  return (await sign(`pv:${passwordHash}`, secret)).slice(0, 22)
}

// 發登入 token：讀「現在」的密碼雜湊（舊站帳號登入當下會換成新雜湊，要讀換過的）
export async function issueAdminToken(env: { DB: D1Database; JWT_SECRET: string }, loginName: string): Promise<string> {
  const row = await env.DB.prepare('SELECT password_hash FROM admins WHERE email = ?').bind(loginName).first<{ password_hash: string }>()
  if (!row) throw new Error('admin not found')
  return createToken({ username: loginName, role: 'admin', pv: await passwordVersion(row.password_hash, env.JWT_SECRET) }, env.JWT_SECRET)
}

export async function createToken(payload: Record<string, unknown>, secret: string): Promise<string> {
  assertSecret(secret)
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = btoa(JSON.stringify({ ...payload, exp: Date.now() + 24 * 60 * 60 * 1000 }))
  const signature = await sign(`${header}.${body}`, secret)
  return `${header}.${body}.${signature}`
}

async function verifyToken(token: string, secret: string): Promise<Record<string, unknown>> {
  assertSecret(secret)
  const parts = token.split('.')
  if (parts.length !== 3) throw new Error('Invalid token')

  const [header, body, signature] = parts
  const jwtHeader = JSON.parse(atob(header)) as { alg?: string; typ?: string }
  if (jwtHeader.alg !== 'HS256' || jwtHeader.typ !== 'JWT') throw new Error('Invalid algorithm')
  const expectedSig = await sign(`${header}.${body}`, secret)
  if (!timingSafeEqual(signature, expectedSig)) throw new Error('Invalid signature')

  const payload = JSON.parse(atob(body))
  if (!Number.isFinite(payload.exp) || payload.exp <= Date.now()) throw new Error('Token expired')

  return payload
}

function assertSecret(secret: string): void {
  if (!secret || secret === 'change-me-in-production' || secret.trim().length < 32) {
    throw new Error('JWT_SECRET is not configured securely')
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let difference = 0
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return difference === 0
}

async function sign(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data))
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}
