import { test } from 'node:test'
import assert from 'node:assert/strict'
import { authenticateAdmin } from '../src/lib/admin-auth'
import { createDb, username } from './helpers'

const sampleHash = 'pbkdf2-sha256$100000$AAECAwQFBgcICQoLDA0ODw==$raWdZ+1Nx2gPwiDl3ASn7+LjwIpmYUkh2EeYKSYq5A8='

test('unknown account still runs one PBKDF2 and gives the same failure as a wrong password', async () => {
  const { db, raw } = createDb()
  raw.prepare('UPDATE admins SET password_hash = ?').run(sampleHash)
  // unknown 與 wrong 都該跑一次 PBKDF2；以耗時同量級粗檢（不做嚴格時間斷言）
  const t0 = performance.now()
  const unknown = await authenticateAdmin({ DB: db }, 'nobody', 'whatever-pass')
  const unknownMs = performance.now() - t0
  const t1 = performance.now()
  const wrong = await authenticateAdmin({ DB: db }, username, 'whatever-pass')
  const wrongMs = performance.now() - t1
  assert.deepEqual(unknown, { ok: false, reason: 'invalid' })
  assert.deepEqual(wrong, unknown)
  assert.ok(unknownMs > wrongMs / 5, `unknown 帳號沒有跑 PBKDF2？${unknownMs}ms vs ${wrongMs}ms`)
})
