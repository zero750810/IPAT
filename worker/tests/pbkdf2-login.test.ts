import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminApp, username } from './helpers'
import { hashPassword, verifyPassword, MalformedHashError } from '../src/lib/password'

// 獨立樣本：用 python hashlib.pbkdf2_hmac('sha256', 密碼, bytes(range(16)), 100000, 32) 另外算出
const password = 'sample-password-for-tests'
const sampleHash = 'pbkdf2-sha256$100000$AAECAwQFBgcICQoLDA0ODw==$raWdZ+1Nx2gPwiDl3ASn7+LjwIpmYUkh2EeYKSYq5A8='

function login(bindings: Record<string, string>, body: Record<string, string>) {
  return adminApp(bindings).request('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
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

test('login succeeds with the right password and returns a token', async () => {
  const res = await login({ ADMIN_PASSWORD_HASH: sampleHash }, { username, password })
  assert.equal(res.status, 200)
  const json = (await res.json()) as { token?: string }
  assert.ok(json.token && json.token.split('.').length === 3)
})

test('login rejects a wrong password and a wrong username with 401', async () => {
  assert.equal((await login({ ADMIN_PASSWORD_HASH: sampleHash }, { username, password: 'nope' })).status, 401)
  assert.equal((await login({ ADMIN_PASSWORD_HASH: sampleHash }, { username: 'other', password })).status, 401)
})

test('login reports 503 for missing, legacy SHA-256 or corrupted hash settings', async () => {
  const legacy = '0123456789abcdef'.repeat(4) // 舊格式：64 字元 SHA-256 十六進位
  const bad = [
    {},
    { ADMIN_PASSWORD_HASH: legacy },
    { ADMIN_PASSWORD_HASH: 'pbkdf2-sha256$100000$@@@$@@@' },
    { ADMIN_PASSWORD_HASH: 'pbkdf2-sha256$5$AAECAwQFBgcICQoLDA0ODw==$raWdZ+1Nx2gPwiDl3ASn7+LjwIpmYUkh2EeYKSYq5A8=' },
    { ADMIN_PASSWORD_HASH: 'pbkdf2-sha256$999999999$AAECAwQFBgcICQoLDA0ODw==$raWdZ+1Nx2gPwiDl3ASn7+LjwIpmYUkh2EeYKSYq5A8=' },
  ]
  for (const bindings of bad) {
    assert.equal((await login(bindings, { username, password })).status, 503)
  }
  await assert.rejects(verifyPassword(password, legacy), MalformedHashError)
})
