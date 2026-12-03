// Firebase 舊站雜湊：測試向量來自 github.com/firebase/scrypt README 的公開範例（非本專案真值）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { firebaseScryptHash, verifyFirebaseScrypt, readFirebaseParams } from '../src/lib/firebase-scrypt'
import { adminApp, createDb, username } from './helpers'

const params = {
  signerKey: 'jxspr8Ki0RYycVU8zykbdLGjFQ3McFUH0uiiTvC8pVMXAn210wjLNmdZJzxUECKbm0QsEmYUSDzZvpjeJ9WmXA==',
  saltSeparator: 'Bw==',
  rounds: 8,
  memCost: 14,
}
const salt = '42xEC+ixf3L2lw=='
const password = 'user1password'
const expected = 'lSrfV15cpx95/sZS2W9c9Kp6i/LVgQNDNC/qzrCnh1SAyZvqmZqAjTdn3aoItz+VHjoZilo78198JAdRuid5lQ=='
const envVars = {
  FIREBASE_SCRYPT_SIGNER_KEY: params.signerKey,
  FIREBASE_SCRYPT_SALT_SEPARATOR: params.saltSeparator,
  FIREBASE_SCRYPT_ROUNDS: '8',
  FIREBASE_SCRYPT_MEM_COST: '14',
}

test('matches the published Firebase scrypt test vector', async () => {
  assert.equal(await firebaseScryptHash(password, salt, params), expected)
  assert.equal(await verifyFirebaseScrypt(password, expected, salt, params), true)
})

test('rejects a wrong password, wrong salt and malformed stored hash', async () => {
  assert.equal(await verifyFirebaseScrypt('wrong', expected, salt, params), false)
  assert.equal(await verifyFirebaseScrypt(password, expected, 'AAAAAAAAAAA=', params), false)
  assert.equal(await verifyFirebaseScrypt(password, 'AAAA', salt, params), false)
})

test('readFirebaseParams requires every setting', () => {
  assert.deepEqual(readFirebaseParams(envVars), params)
  assert.throws(() => readFirebaseParams({ ...envVars, FIREBASE_SCRYPT_SIGNER_KEY: '' }))
  assert.throws(() => readFirebaseParams({ ...envVars, FIREBASE_SCRYPT_MEM_COST: undefined }))
})

function setup(extra: Record<string, string> = envVars) {
  const { db, raw } = createDb()
  raw.prepare(`UPDATE admins SET password_hash = ?, hash_type = 'firebase-scrypt', firebase_salt = ?`).run(expected, salt)
  const app = adminApp({ DB: db, ...extra })
  const login = (pw: string, name = username) =>
    app.request('/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, password: pw }),
    })
  const row = () => raw.prepare('SELECT * FROM admins').get() as Record<string, string | null>
  return { login, row }
}

test('old-hash login succeeds, upgrades the row to PBKDF2, and keeps working afterwards', async () => {
  const { login, row } = setup()
  assert.equal(row().hash_type, 'firebase-scrypt')
  assert.equal((await login(password)).status, 200)
  const after = row()
  assert.equal(after.hash_type, 'pbkdf2')
  assert.equal(after.firebase_salt, null)
  assert.match(after.password_hash as string, /^pbkdf2-sha256\$100000\$/)
  assert.ok(after.last_login_at)
  assert.equal((await login(password)).status, 200)
  assert.equal((await login('wrong')).status, 401)
})

test('old-hash login with a wrong password fails and leaves the old hash untouched', async () => {
  const { login, row } = setup()
  assert.equal((await login('wrong')).status, 401)
  assert.equal(row().hash_type, 'firebase-scrypt')
  assert.equal(row().password_hash, expected)
})

test('old-hash login reports 503 when the Firebase parameters are not configured', async () => {
  const { login, row } = setup({})
  assert.equal((await login(password)).status, 503)
  assert.equal(row().hash_type, 'firebase-scrypt')
})
