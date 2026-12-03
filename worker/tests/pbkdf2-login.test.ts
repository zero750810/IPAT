import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminApp, createDb, username } from './helpers'
import { hashPassword, verifyPassword, MalformedHashError } from '../src/lib/password'

// 獨立樣本：用 python hashlib.pbkdf2_hmac('sha256', 密碼, bytes(range(16)), 100000, 32) 另外算出
const password = 'sample-password-for-tests'
const sampleHash = 'pbkdf2-sha256$100000$AAECAwQFBgcICQoLDA0ODw==$raWdZ+1Nx2gPwiDl3ASn7+LjwIpmYUkh2EeYKSYq5A8='

function setup(hash = sampleHash) {
  const { db, raw } = createDb()
  raw.prepare('UPDATE admins SET password_hash = ?').run(hash)
  const app = adminApp({ DB: db })
  return {
    raw,
    login: (body: Record<string, string>) =>
      app.request('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }
}

test('verifyPassword accepts the independent sample and rejects a wrong password', async () => {
  assert.equal(await verifyPassword(password, sampleHash), true)
  assert.equal(await verifyPassword('wrong', sampleHash), false)
})

test('hashPassword output is salted, self-describing and verifiable', async () => {
  const a = await hashPassword(password)
  const b = await hashPassword(password)
  assert.match(a, /^pbkdf2-sha256\$100000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/)
  assert.notEqual(a, b)
  assert.equal(await verifyPassword(password, a), true)
})

test('login succeeds with the right password, returns a token and records last_login_at', async () => {
  const { login, raw } = setup()
  const res = await login({ username, password })
  assert.equal(res.status, 200)
  const json = (await res.json()) as { token?: string }
  assert.ok(json.token && json.token.split('.').length === 3)
  const row = raw.prepare('SELECT last_login_at FROM admins').get() as { last_login_at: string | null }
  assert.ok(row.last_login_at)
})

test('login name is case- and space-insensitive', async () => {
  const { login } = setup()
  assert.equal((await login({ username: `  ${username.toUpperCase()} `, password })).status, 200)
})

test('login rejects a wrong password and an unknown account with the same 401 body', async () => {
  const { login } = setup()
  const wrong = await login({ username, password: 'nope' })
  const unknown = await login({ username: 'other', password })
  assert.equal(wrong.status, 401)
  assert.equal(unknown.status, 401)
  assert.equal(await wrong.text(), await unknown.text())
  assert.equal((await login({ username, password: '' })).status, 401)
  assert.equal((await login({} as Record<string, string>)).status, 401)
})

test('login reports 503 for a legacy SHA-256 or corrupted stored hash', async () => {
  const legacy = '0123456789abcdef'.repeat(4) // 舊格式：64 字元 SHA-256 十六進位
  const bad = [
    legacy,
    'pbkdf2-sha256$100000$@@@$@@@',
    'pbkdf2-sha256$5$AAECAwQFBgcICQoLDA0ODw==$raWdZ+1Nx2gPwiDl3ASn7+LjwIpmYUkh2EeYKSYq5A8=',
    'pbkdf2-sha256$999999999$AAECAwQFBgcICQoLDA0ODw==$raWdZ+1Nx2gPwiDl3ASn7+LjwIpmYUkh2EeYKSYq5A8=',
  ]
  for (const hash of bad) {
    assert.equal((await setup(hash).login({ username, password })).status, 503)
  }
  await assert.rejects(verifyPassword(password, legacy), MalformedHashError)
})
