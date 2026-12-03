// 匯入與重設密碼指令產生的 SQL：在真實 SQLite（套 migrations）上執行驗證。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hashConfigMatches, importSql, upsertPasswordSql } from '../scripts/admin/sql'
import { createDb } from './helpers'

const now = '2026-12-03T00:00:00.000Z'
const users = {
  hashConfig: { rounds: 8, memCost: 14 },
  users: [
    { localId: 'a', email: ' Alice@Example.test ', passwordHash: 'AAAA', salt: 'BBBB', disabled: false, lastLoginAt: '1' },
    { localId: 'b', email: 'bob@example.test', passwordHash: 'CCCC', salt: 'DDDD' },
    { localId: 'c', email: 'off@example.test', passwordHash: 'CCCC', salt: 'DDDD', disabled: true },
    { localId: 'd', email: 'nohash@example.test', passwordHash: '', salt: '' },
    { localId: 'e', email: "x'y@example.test", passwordHash: "A'; DROP TABLE admins;--", salt: 'DDDD' },
  ],
}

test('import inserts valid users as firebase-scrypt, skips disabled and malformed ones', () => {
  const { raw } = createDb()
  raw.exec('DELETE FROM admins')
  const r = importSql(users, now)
  assert.equal(r.imported, 2)
  assert.equal(r.skipped, 3)
  raw.exec(r.sql)
  const rows = raw.prepare('SELECT email, hash_type, firebase_salt, last_login_at FROM admins ORDER BY email').all()
  assert.deepEqual(rows.map((x) => [x.email, x.hash_type, x.firebase_salt, x.last_login_at]), [
    ['alice@example.test', 'firebase-scrypt', 'BBBB', null],
    ['bob@example.test', 'firebase-scrypt', 'DDDD', null],
  ])
})

test('import never overwrites an existing (already upgraded) account and is repeatable', () => {
  const { raw } = createDb()
  raw.exec('DELETE FROM admins')
  raw.exec(`INSERT INTO admins (email, password_hash, hash_type, created_at) VALUES ('alice@example.test', 'pbkdf2-sha256$new', 'pbkdf2', '${now}')`)
  const { sql } = importSql(users, now)
  raw.exec(sql)
  raw.exec(sql)
  const alice = raw.prepare(`SELECT password_hash, hash_type FROM admins WHERE email = 'alice@example.test'`).get()
  assert.deepEqual({ ...alice }, { password_hash: 'pbkdf2-sha256$new', hash_type: 'pbkdf2' })
  assert.equal((raw.prepare('SELECT COUNT(*) n FROM admins').get() as { n: number }).n, 2)
})

test('set-password SQL adds a new login name and overwrites an existing one (including an old hash)', () => {
  const { raw } = createDb()
  raw.exec('DELETE FROM admins')
  raw.exec(upsertPasswordSql(' New@Example.test ', 'pbkdf2-sha256$one', now))
  raw.exec(importSql(users, now).sql)
  raw.exec(upsertPasswordSql('alice@example.test', 'pbkdf2-sha256$two', now))
  const rows = raw.prepare('SELECT email, password_hash, hash_type, firebase_salt FROM admins ORDER BY email').all()
  assert.deepEqual(rows.map((x) => [x.email, x.password_hash, x.hash_type, x.firebase_salt]), [
    ['alice@example.test', 'pbkdf2-sha256$two', 'pbkdf2', null],
    ['bob@example.test', 'CCCC', 'firebase-scrypt', 'DDDD'],
    ['new@example.test', 'pbkdf2-sha256$one', 'pbkdf2', null],
  ])
  assert.throws(() => upsertPasswordSql('  ', 'x', now))
})

test('雜湊參數一致性：接受 Identity Toolkit 的 memoryCost 與 CLI 的 memCost，不一致就擋', () => {
  assert.equal(hashConfigMatches({ rounds: 8, memoryCost: 14 }, 8, 14), true)
  assert.equal(hashConfigMatches({ rounds: 8, memCost: 14 }, 8, 14), true)
  assert.equal(hashConfigMatches({ rounds: 8, memoryCost: 13 }, 8, 14), false)
  assert.equal(hashConfigMatches({ rounds: 9, memoryCost: 14 }, 8, 14), false)
  assert.equal(hashConfigMatches({ rounds: 8 }, 8, 14), false)
  assert.equal(hashConfigMatches(undefined, 8, 14), true)
})

test('匯入接受網址版 base64（Identity Toolkit 匯出），存成標準版', () => {
  const { sql, imported, skipped } = importSql(
    { users: [{ email: 'U@Test.com', passwordHash: 'ab-_cd==', salt: 'x_y-zw==' }] },
    '2026-12-03T00:00:00.000Z'
  )
  assert.equal(imported, 1)
  assert.equal(skipped, 0)
  assert.ok(sql.includes("'ab+/cd=='") && sql.includes("'x/y+zw=='"), sql)
})
