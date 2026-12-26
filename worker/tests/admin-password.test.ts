// 登入限次與變更密碼（ZER-1694）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hashPassword } from '../src/lib/password'
import { adminApp, adminHeaders, createDb, username } from './helpers'

async function setup(limiter?: RateLimit) {
  const { db, raw } = createDb()
  const hash = await hashPassword('old-password-1')
  raw.prepare('UPDATE admins SET password_hash = ? WHERE email = ?').run(hash, username)
  const app = adminApp({ DB: db, LOGIN_LIMITER: limiter })
  const login = (password: string) => app.request('/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7' },
    body: JSON.stringify({ username, password }),
  })
  const change = async (body: unknown, auth = true) => app.request('/api/admin/password', {
    method: 'POST',
    headers: auth ? await adminHeaders({ 'Content-Type': 'application/json' }, hash) : { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { login, change }
}

// 假的 LOGIN_LIMITER：同一個 key 前 5 次通過，之後擋下
function fakeLimiter() {
  const counts = new Map<string, number>()
  return { limit: async ({ key }: { key: string }) => {
    const n = (counts.get(key) ?? 0) + 1
    counts.set(key, n)
    return { success: n <= 5 }
  } } as unknown as RateLimit
}

test('同一個 IP 第 6 次登入回 429，前 5 次照常驗證', async () => {
  const s = await setup(fakeLimiter())
  for (let i = 0; i < 5; i++) assert.equal((await s.login('wrong-password')).status, 401)
  const res = await s.login('old-password-1')
  assert.equal(res.status, 429)
  assert.deepEqual(await res.json(), { error: '嘗試太多次，請一分鐘後再試' })
})

test('改密碼後新密碼可登入、舊密碼不行', async () => {
  const s = await setup()
  assert.equal((await s.login('old-password-1')).status, 200)
  const res = await s.change({ current_password: 'old-password-1', new_password: 'brand-new-pass-2' })
  assert.equal(res.status, 200)
  assert.equal((await s.login('brand-new-pass-2')).status, 200)
  assert.equal((await s.login('old-password-1')).status, 401)
})

test('舊密碼錯回 400，密碼不變', async () => {
  const s = await setup()
  const res = await s.change({ current_password: 'not-the-password', new_password: 'brand-new-pass-2' })
  assert.equal(res.status, 400)
  assert.equal((await s.login('old-password-1')).status, 200)
  assert.equal((await s.login('brand-new-pass-2')).status, 401)
})

test('新密碼太短回 400；沒登入回 401', async () => {
  const s = await setup()
  assert.equal((await s.change({ current_password: 'old-password-1', new_password: 'short' })).status, 400)
  assert.equal((await s.change({ current_password: 'old-password-1' })).status, 400)
  assert.equal((await s.change({ current_password: 'old-password-1', new_password: 'brand-new-pass-2' }, false)).status, 401)
})
