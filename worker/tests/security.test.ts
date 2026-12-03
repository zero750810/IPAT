// 資安回歸：後台每條路徑都要登入；偽造、竄改、過期的 token 一律擋下；公開 API 拿不到報名資料。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { app } from '../src/index'
import { adminHeaders, createBucket, createDb, jwtSecret, stubSiteverify, turnstileEnv, turnstileHeader, username } from './helpers'

stubSiteverify()

const ADMIN_ROUTES: Array<[string, string]> = [
  ['GET', '/api/admin/news'], ['POST', '/api/admin/news'], ['PUT', '/api/admin/news/x'], ['DELETE', '/api/admin/news/x'],
  ['GET', '/api/admin/courses'], ['POST', '/api/admin/courses'], ['PUT', '/api/admin/courses/x'], ['DELETE', '/api/admin/courses/x'],
  ['GET', '/api/admin/members'], ['POST', '/api/admin/members'], ['PUT', '/api/admin/members/x'], ['DELETE', '/api/admin/members/x'],
  ['GET', '/api/admin/photo-albums'], ['POST', '/api/admin/photo-albums'], ['PUT', '/api/admin/photo-albums/x'], ['DELETE', '/api/admin/photo-albums/x'],
  ['GET', '/api/admin/registrations'], ['GET', '/api/admin/registrations?course_id=c1'],
  ['PUT', '/api/admin/registrations/r1/status'],
  ['POST', '/api/admin/registrations/r1/resend-confirmation'], ['POST', '/api/admin/reminders/send'], ['DELETE', '/api/admin/registrations/r1'],
  ['POST', '/api/admin/upload/news'], ['GET', '/api/admin/stats'],
  // 大小寫、重複斜線、結尾斜線等變形也不能繞過
  ['GET', '/api/admin/registrations/'], ['GET', '/api/admin//registrations'], ['GET', '/API/ADMIN/REGISTRATIONS'],
]

function setup() {
  const { db, raw } = createDb()
  const { bucket } = createBucket()
  ;(bucket as unknown as { get: () => Promise<null> }).get = async () => null
  raw.exec(`INSERT INTO courses (id, title, price) VALUES ('c1', '課程一', 0)`)
  raw.exec(`INSERT INTO registrations (id, course_id, name, email, phone, participants, total_fee)
    VALUES ('r1', 'c1', '機密姓名', 'secret@example.test', '0911222333', 1, 0)`)
  const env = { DB: db, IMAGES: bucket, JWT_SECRET: jwtSecret, ...turnstileEnv }
  return {
    raw,
    request: (path: string, init?: RequestInit) => app.request(path, init, env),
  }
}

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64')
const sig = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest('base64url')
function token(header: unknown, payload: unknown, secret = jwtSecret, signature?: string) {
  const h = b64(header)
  const p = b64(payload)
  return `${h}.${p}.${signature ?? sig(`${h}.${p}`, secret)}`
}
const future = Date.now() + 60_000
const good = { username, role: 'admin', exp: future }

function leaks(text: string) {
  return /機密姓名|secret@example\.test|0911222333/.test(text)
}

test('沒帶 token 時，每條後台路徑都回 401 且不洩漏資料', async () => {
  const { request } = setup()
  for (const [method, path] of ADMIN_ROUTES) {
    const res = await request(path, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : '{}' })
    const text = await res.text()
    assert.ok(res.status === 401 || res.status === 404, `${method} ${path} 回 ${res.status}`)
    assert.ok(!leaks(text), `${method} ${path} 洩漏資料`)
  }
})

test('偽造、竄改、過期、錯角色的 token 都被擋', async () => {
  const { request, raw } = setup()
  const real = token({ alg: 'HS256', typ: 'JWT' }, good)
  const [rh, , rs] = real.split('.')
  const forged: Record<string, string> = {
    'alg none': `${b64({ alg: 'none', typ: 'JWT' })}.${b64(good)}.`,
    'alg none 帶簽章': token({ alg: 'none', typ: 'JWT' }, good),
    '別的金鑰簽': token({ alg: 'HS256', typ: 'JWT' }, good, 'attacker-secret-0123456789-abcdefghij'),
    '竄改內容沿用簽章': `${rh}.${b64({ ...good, username: 'other' })}.${rs}`,
    '過期': token({ alg: 'HS256', typ: 'JWT' }, { ...good, exp: Date.now() - 1000 }),
    '沒有 exp': token({ alg: 'HS256', typ: 'JWT' }, { username, role: 'admin' }),
    '角色不是 admin': token({ alg: 'HS256', typ: 'JWT' }, { ...good, role: 'user' }),
    '帳號不同（表中沒有）': token({ alg: 'HS256', typ: 'JWT' }, { ...good, username: 'admin2' }),
    '沒有登入名': token({ alg: 'HS256', typ: 'JWT' }, { role: 'admin', exp: future }),
    '登入名不是字串': token({ alg: 'HS256', typ: 'JWT' }, { ...good, username: 1 }),
    '空字串': '',
    '亂碼': 'abc.def.ghi',
  }
  for (const [name, t] of Object.entries(forged)) {
    for (const [method, path] of [['GET', '/api/admin/registrations'], ['DELETE', '/api/admin/registrations/r1']]) {
      const res = await request(path, { method, headers: { Authorization: `Bearer ${t}` } })
      assert.ok(res.status === 401 || res.status === 403, `${name} ${method} 回 ${res.status}`)
      assert.ok(!leaks(await res.text()), `${name} 洩漏資料`)
    }
  }
  const basic = await request('/api/admin/registrations', { headers: { Authorization: `Basic ${Buffer.from('admin:x').toString('base64')}` } })
  assert.equal(basic.status, 401)
  assert.equal((raw.prepare('SELECT COUNT(*) n FROM registrations').get() as { n: number }).n, 1, '報名資料不可被刪')
})

test('token 的登入名已從管理員表刪除 → 401 且不洩漏資料', async () => {
  const { request, raw } = setup()
  const headers = await adminHeaders()
  assert.equal((await request('/api/admin/registrations', { headers })).status, 200)
  raw.exec(`DELETE FROM admins WHERE email = '${username}'`)
  for (const [method, path] of [['GET', '/api/admin/registrations'], ['DELETE', '/api/admin/registrations/r1']]) {
    const res = await request(path, { method, headers })
    assert.equal(res.status, 401, `${method} ${path}`)
    assert.ok(!leaks(await res.text()))
  }
  assert.equal((raw.prepare('SELECT COUNT(*) n FROM registrations').get() as { n: number }).n, 1)
})

test('token 的登入名從未在管理員表中 → 401', async () => {
  const { request } = setup()
  const t = token({ alg: 'HS256', typ: 'JWT' }, { username: 'never-existed', role: 'admin', exp: future })
  const res = await request('/api/admin/registrations', { headers: { Authorization: `Bearer ${t}` } })
  assert.equal(res.status, 401)
  assert.ok(!leaks(await res.text()))
})

test('正確 token 才拿得到名單（確認上面不是因為路徑寫錯才被擋）', async () => {
  const { request } = setup()
  const res = await request('/api/admin/registrations', { headers: await adminHeaders() })
  assert.equal(res.status, 200)
  assert.ok(leaks(await res.text()))
})

test('公開 API 與圖片路徑拿不到報名資料', async () => {
  const { request } = setup()
  const paths = [
    ['GET', '/api/registrations'], ['GET', '/api/registrations/r1'], ['PUT', '/api/registrations/r1'], ['DELETE', '/api/registrations/r1'],
    ['GET', '/api/courses'], ['GET', '/api/courses/c1'], ['GET', '/api/members'], ['GET', '/api/news'], ['GET', '/api/photo-albums'],
    ['GET', '/images/..%2Fregistrations/r1'],
  ]
  for (const [method, path] of paths) {
    const res = await request(path, { method })
    const text = await res.text()
    assert.ok(!leaks(text), `${method} ${path} 洩漏資料`)
  }
})

test('報名表欄位的 SQL 注入字串只會被當成文字存', async () => {
  const { request, raw } = setup()
  const evil = "x'); DELETE FROM registrations; --"
  // Email 不能有空白（ZER-1688 格式檢查），改用不含空白的注入字串
  const evilEmail = "x');DELETE/**/FROM/**/registrations;--@example.test"
  const res = await request('/api/registrations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...turnstileHeader },
    body: JSON.stringify({ course_id: 'c1', name: evil, email: evilEmail, phone: '', expected_price: 0 }),
  })
  assert.ok(res.status === 201 || res.status === 409, `回 ${res.status}`)
  const n = (raw.prepare('SELECT COUNT(*) n FROM registrations').get() as { n: number }).n
  assert.ok(n >= 1, '原有報名不可消失')
})
