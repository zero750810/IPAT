// 密碼一換，之前發出的登入全部失效
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hashPassword } from '../src/lib/password'
import { adminApp, createDb, username } from './helpers'

async function setup() {
  const { db, raw } = createDb()
  const setHash = (hash: string) => raw.prepare('UPDATE admins SET password_hash = ? WHERE email = ?').run(hash, username)
  setHash(await hashPassword('old-password-1'))
  const app = adminApp({ DB: db })
  const post = (path: string, body: unknown, token?: string) => app.request(`/api/admin${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  const login = async (password: string) => ((await (await post('/login', { username, password })).json()) as { token: string }).token
  const canRead = async (token: string) => (await app.request('/api/admin/registrations', { headers: { Authorization: `Bearer ${token}` } })).status
  return { raw, setHash, post, login, canRead }
}

test('自己改密碼：其他裝置要重新登入，改密碼的這台拿到新登入', async () => {
  const s = await setup()
  const other = await s.login('old-password-1')
  const mine = await s.login('old-password-1')
  assert.equal(await s.canRead(other), 200)
  const res = await s.post('/password', { current_password: 'old-password-1', new_password: 'brand-new-pass-2' }, mine)
  assert.equal(res.status, 200)
  assert.equal(await s.canRead(other), 401)
  const { token } = (await res.json()) as { token: string }
  assert.equal(await s.canRead(token), 200)
})

test('用指令重設密碼（直接改資料庫）：舊登入一樣失效', async () => {
  const s = await setup()
  const old = await s.login('old-password-1')
  s.setHash(await hashPassword('reset-by-script-3'))
  assert.equal(await s.canRead(old), 401)
  assert.equal(await s.canRead(await s.login('reset-by-script-3')), 200)
})
