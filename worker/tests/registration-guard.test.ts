// 公開報名防刷（ZER-1688）與報名時間格式（ZER-1690）
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/index'
import { createDb, siteverifyPass, stubSiteverify, turnstileEnv, turnstileHeader } from './helpers'

let stub: ReturnType<typeof stubSiteverify> | null = null
afterEach(() => { stub?.restore(); stub = null })

function setup(extraEnv: Record<string, unknown> = {}) {
  const { db, raw } = createDb()
  raw.exec(`INSERT INTO courses (id, title, price, start_date, end_date, capacity, active)
    VALUES ('c1', '課程一', 0, '2099-01-02T10:00', '2099-01-02T12:00', 0, 1)`)
  const env = { DB: db, ...turnstileEnv, ...extraEnv } as never
  const register = (body: Record<string, unknown> = {}, headers: Record<string, string> = turnstileHeader) =>
    app.request('/api/registrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9', ...headers },
      body: JSON.stringify({ course_id: 'c1', name: '王小明', email: 'a@example.test', phone: '0912-345-678', expected_price: 0, ...body }),
    }, env)
  const count = () => (raw.prepare('SELECT COUNT(*) n FROM registrations').get() as { n: number }).n
  return { raw, register, count }
}

test('驗證通過才寫入；siteverify 收到 secret、token 與訪客 IP', async () => {
  stub = stubSiteverify()
  const s = setup()
  assert.equal((await s.register()).status, 201)
  assert.equal(s.count(), 1)
  const sent = stub.calls[0]
  assert.equal(sent.get('secret'), turnstileEnv.TURNSTILE_SECRET)
  assert.equal(sent.get('response'), 'test-token')
  assert.equal(sent.get('remoteip'), '203.0.113.9')
})

test('沒帶驗證碼、驗證失敗、用途或網域不對 → 403，不寫入', async () => {
  const cases: Array<[string, Record<string, unknown>, Record<string, string>?]> = [
    ['沒帶驗證碼', siteverifyPass, {}],
    ['驗證失敗', { success: false }],
    ['用途不對', { ...siteverifyPass, action: 'login' }],
    ['網域不對', { ...siteverifyPass, hostname: 'evil.example' }],
    ['沒回網域', { success: true, action: 'register' }],
  ]
  for (const [label, reply, headers] of cases) {
    stub = stubSiteverify(reply)
    const s = setup()
    const res = await s.register({}, headers ?? turnstileHeader)
    assert.equal(res.status, 403, label)
    assert.equal(((await res.json()) as { code: string }).code, 'TURNSTILE_FAILED', label)
    assert.equal(s.count(), 0, label)
    stub.restore()
  }
})

test('官方測試金鑰（不回 action）只在網域對時放行', async () => {
  stub = stubSiteverify({ success: true, hostname: 'ipat.test', metadata: { result_with_testing_key: true } })
  assert.equal((await setup().register()).status, 201)
})

test('沒設金鑰、siteverify 連不上或回錯 → 一律擋（403）', async () => {
  stub = stubSiteverify()
  assert.equal((await setup({ TURNSTILE_SECRET: '' }).register()).status, 403)
  assert.equal((await setup({ TURNSTILE_HOSTNAMES: ' , ' }).register()).status, 403)
  stub.restore()
  stub = stubSiteverify(() => { throw new TypeError('network down') })
  assert.equal((await setup().register()).status, 403)
  stub.restore()
  stub = stubSiteverify(() => new Response('oops', { status: 500 }))
  assert.equal((await setup().register()).status, 403)
})

test('同一 IP 超過頻率 → 429，且不呼叫 siteverify', async () => {
  stub = stubSiteverify()
  const keys: string[] = []
  let n = 0
  const limiter = { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: ++n <= 2 } } }
  const s = setup({ REGISTRATION_LIMITER: limiter })
  assert.equal((await s.register()).status, 201)
  assert.equal((await s.register()).status, 201)
  const res = await s.register()
  assert.equal(res.status, 429)
  assert.equal(((await res.json()) as { code: string }).code, 'RATE_LIMITED')
  assert.equal(stub.calls.length, 2)
  assert.deepEqual(keys, ['203.0.113.9', '203.0.113.9', '203.0.113.9'])
})

test('格式檢查：人數上限 50、姓名 50 字、Email 與電話格式 → 400', async () => {
  stub = stubSiteverify()
  const s = setup()
  for (const [label, body] of [
    ['人數 51', { participants: 51 }],
    ['姓名過長', { name: '名'.repeat(51) }],
    ['Email 沒有 @', { email: 'abc.example.test' }],
    ['Email 有空白', { email: 'a b@example.test' }],
    ['電話有英文字', { phone: 'call me' }],
    ['電話太短', { phone: '123' }],
  ] as Array<[string, Record<string, unknown>]>) {
    assert.equal((await s.register(body)).status, 400, label)
  }
  assert.equal(s.count(), 0)
  assert.equal((await s.register({ participants: 50, email: '', phone: '' })).status, 201, '人數 50、Email 電話留空可報名')
  assert.equal((await s.register({ phone: '+886 (2) 2345-6789#12' })).status, 201, '市話含分機')
})

test('報名時間存成 ISO 格式（帶 Z），後台照台灣時間顯示', async () => {
  stub = stubSiteverify()
  const s = setup()
  const before = Date.now()
  assert.equal((await s.register()).status, 201)
  const { created_at } = s.raw.prepare('SELECT created_at FROM registrations').get() as { created_at: string }
  assert.match(created_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  assert.ok(Math.abs(Date.parse(created_at) - before) < 5000)
})
