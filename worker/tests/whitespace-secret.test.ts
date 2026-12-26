import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { authMiddleware, createToken, passwordVersion } from '../src/middleware/auth'
import { adminRoutes } from '../src/routes/admin'
import { hashPassword } from '../src/lib/password'
import type { Env } from '../src/index'
import { createDb, placeholderHash } from './helpers'

const username = 'local-test-admin'
const password = 'local-test-password'
const validSecret = 'local-only-jwt-key-0123456789-abcdef'
const whitespaceSecrets = [' '.repeat(32), '\t'.repeat(32), ' \t\n'.repeat(12)]

function env(secret: string): Env['Bindings'] {
  return { JWT_SECRET: secret, DB: createDb().db } as Env['Bindings']
}

async function signedToken(secret: string, headerValue: Record<string, unknown> = { alg: 'HS256', typ: 'JWT' },
  payload: Record<string, unknown> = { username, role: 'admin', exp: Date.now() + 60_000 }): Promise<string> {
  const header = btoa(JSON.stringify(headerValue))
  const body = btoa(JSON.stringify(payload))
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${header}.${body}`))
  const encoded = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${header}.${body}.${encoded}`
}

test('signing rejects sufficiently long whitespace-only secrets', async () => {
  for (const secret of whitespaceSecrets) {
    await assert.rejects(createToken({ username, role: 'admin' }, secret))
  }
})

test('verification rejects tokens signed with whitespace-only secrets', async () => {
  const app = new Hono<Env>()
  app.use('/private', authMiddleware)
  app.get('/private', (c) => c.text('ok'))
  for (const secret of whitespaceSecrets) {
    const token = await signedToken(secret)
    const response = await app.request('/private',
      { headers: { Authorization: `Bearer ${token}` } }, env(secret))
    assert.equal(response.status, 401)
  }
})

test('login reports unavailable for a whitespace-only secret', async () => {
  const passwordHash = await hashPassword(password)
  const { db, raw } = createDb()
  raw.exec(`UPDATE admins SET password_hash = '${passwordHash}'`)
  const app = new Hono<Env>()
  app.route('/api/admin', adminRoutes)
  for (const secret of whitespaceSecrets) {
    const response = await app.request('/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }, { ...env(secret), DB: db })
    assert.equal(response.status, 503)
  }
})

test('existing secret boundaries and valid secret behavior remain intact', async () => {
  for (const secret of ['', 'short', 'change-me-in-production', ` ${'x'.repeat(30)} `]) {
    await assert.rejects(createToken({ username, role: 'admin' }, secret))
  }
  const token = await createToken({ username, role: 'admin', pv: await passwordVersion(placeholderHash, validSecret) }, validSecret)
  const app = new Hono<Env>()
  app.use('/private', authMiddleware)
  app.get('/private', (c) => c.text('ok'))
  const response = await app.request('/private',
    { headers: { Authorization: `Bearer ${token}` } }, env(validSecret))
  assert.equal(response.status, 200)
})

test('existing role, header and expiration checks remain enforced', async () => {
  const app = new Hono<Env>()
  app.use('/private', authMiddleware)
  app.get('/private', (c) => c.text('ok'))
  const tokens = [
    await createToken({ username, role: 'viewer' }, validSecret),
    await signedToken(validSecret, { alg: 'none', typ: 'JWT' }),
    await signedToken(validSecret, undefined, { username, role: 'admin', exp: Date.now() - 1000, pv: await passwordVersion(placeholderHash, validSecret) }),
  ]
  const expectedStatuses = [403, 401, 401]
  for (const [index, token] of tokens.entries()) {
    const response = await app.request('/private',
      { headers: { Authorization: `Bearer ${token}` } }, env(validSecret))
    assert.equal(response.status, expectedStatuses[index])
  }
})
