// Bundle with --alias:audit-auth=<source>/worker/src/middleware/auth.ts and
// --alias:audit-admin=<source>/worker/src/routes/admin.ts. Uses fake values only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { authMiddleware, createToken } from 'audit-auth'
import { adminRoutes } from 'audit-admin'
import type { Env } from '../src/index'

const key = 'local-audit-key-only-0123456789-abcdef'
const knownDefault = 'change-me-in-production'
const username = 'audit-admin'
const password = 'audit-password-only'

async function tokenWith(keyValue: string): Promise<string> {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = btoa(JSON.stringify({ username, role: 'admin', exp: Date.now() + 60_000 }))
  const imported = await crypto.subtle.importKey('raw', new TextEncoder().encode(keyValue),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const bytes = await crypto.subtle.sign('HMAC', imported, new TextEncoder().encode(`${header}.${body}`))
  const signature = btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${header}.${body}.${signature}`
}

function adminApp() {
  const app = new Hono<Env>()
  app.route('/api/admin', adminRoutes)
  return app
}

function env(secret: string | undefined, db?: unknown): Env['Bindings'] {
  return { JWT_SECRET: secret, ADMIN_USERNAME: username, ADMIN_PASSWORD_HASH: '', DB: db } as Env['Bindings']
}

test('dirty signing rejects missing, short and known default keys', async () => {
  for (const candidate of [undefined, '', 'short-test-key', knownDefault]) {
    await assert.rejects(createToken({ username, role: 'admin' }, candidate as string))
  }
})

test('dirty verification rejects a token signed with the known default', async () => {
  const app = new Hono<Env>()
  app.use('/private', authMiddleware)
  app.get('/private', (c) => c.text('ok'))
  const token = await tokenWith(knownDefault)
  const response = await app.request('/private', { headers: { Authorization: `Bearer ${token}` } }, env(knownDefault))
  assert.equal(response.status, 401)
})

test('dirty login returns 503 for valid fake credentials with missing, short or default keys', async () => {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password))
  const passwordHash = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  for (const candidate of [undefined, '', 'short-test-key', knownDefault]) {
    const response = await adminApp().request('/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }, { ...env(candidate), ADMIN_PASSWORD_HASH: passwordHash })
    assert.equal(response.status, 503)
  }
})

test('dirty signing accepts a whitespace-only 32-character key', async () => {
  const token = await createToken({ username, role: 'admin' }, ' '.repeat(32))
  assert.equal(token.split('.').length, 3)
})

test('a token with a different role cannot read registration data', async () => {
  let queried = false
  const db = { prepare() { queried = true; throw new Error('unexpected query') } }
  const token = await createToken({ username, role: 'viewer' }, key)
  const response = await adminApp().request('/api/admin/registrations', {
    headers: { Authorization: `Bearer ${token}` },
  }, env(key, db))
  assert.equal(response.status, 403)
  assert.equal(queried, false)
})

test('registration list is unbounded and returns every selected column', async () => {
  let sql = ''
  const db = { prepare(statement: string) {
    sql = statement
    return { all: async () => ({ results: [{ id: 'fake-id', name: 'Fake', email: 'fake@example.invalid', phone: '000' }] }) }
  } }
  const token = await createToken({ username, role: 'admin' }, key)
  const response = await adminApp().request('/api/admin/registrations', {
    headers: { Authorization: `Bearer ${token}` },
  }, env(key, db))
  assert.equal(response.status, 200)
  assert.match(sql, /SELECT r\.\*/)
  assert.doesNotMatch(sql, /\bLIMIT\b/i)
  assert.equal((await response.json())[0].email, 'fake@example.invalid')
})

test('registration deletion reports success even when no row changed', async () => {
  let boundId = ''
  let sql = ''
  const db = { prepare(statement: string) {
    sql = statement
    return { bind(id: string) { boundId = id; return { run: async () => ({ meta: { changes: 0 } }) } } }
  } }
  const token = await createToken({ username, role: 'admin' }, key)
  const response = await adminApp().request('/api/admin/registrations/nonexistent', {
    method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
  }, env(key, db))
  assert.equal(response.status, 200)
  assert.equal(boundId, 'nonexistent')
  assert.match(sql, /^DELETE FROM registrations WHERE id = \?$/)
})

test('registration update has no management route', async () => {
  const token = await createToken({ username, role: 'admin' }, key)
  const response = await adminApp().request('/api/admin/registrations/fake-id', {
    method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Changed' }),
  }, env(key))
  assert.equal(response.status, 404)
})

test('registration delete database failure returns a server error', async () => {
  const db = { prepare() { return { bind() { return { run: async () => { throw new Error('simulated DB failure') } } } } } }
  const token = await createToken({ username, role: 'admin' }, key)
  const response = await adminApp().request('/api/admin/registrations/fake-id', {
    method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
  }, env(key, db))
  assert.equal(response.status, 500)
})

test('registration read database failure is not returned as auth success', async () => {
  const db = { prepare() { return { all: async () => { throw new Error('simulated DB failure') } } } }
  const token = await createToken({ username, role: 'admin' }, key)
  const response = await adminApp().request('/api/admin/registrations', {
    headers: { Authorization: `Bearer ${token}` },
  }, env(key, db))
  assert.ok(response.status >= 400)
  assert.equal(response.status, 500)
})
