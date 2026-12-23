// 監控不外送個資與密碼：走正式入口（含 Sentry 包裝），攔下送往監控的內容來看
import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src/index'
import { createDb, createMailer, siteverifyPass, turnstileEnv } from './helpers'

async function capture(run: (call: (req: Request) => Promise<Response>, db: ReturnType<typeof createDb>, mailer: ReturnType<typeof createMailer>) => Promise<void>) {
  const sent: string[] = []
  const realFetch = globalThis.fetch
  const realError = console.error
  console.error = () => {}
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.includes('siteverify')) return Response.json(siteverifyPass)
    assert.ok(url.startsWith('https://bugs.invalid/'), `測試不該連到 ${url}`)
    sent.push(await new Response(init?.body as BodyInit).text())
    return new Response('{}')
  }) as typeof fetch
  const store = createDb()
  const mailer = createMailer()
  const env = { DB: store.db, EMAIL: mailer.EMAIL, ENVIRONMENT: 'production', SENTRY_DSN: 'https://k@bugs.invalid/1', ...turnstileEnv }
  const call = async (req: Request) => {
    const waits: Promise<unknown>[] = []
    const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p) }, passThroughOnException() {}, props: {} }
    const res = await (worker as unknown as { fetch: (r: Request, e: unknown, c: unknown) => Promise<Response> }).fetch(req, env, ctx)
    await res.clone().text()
    for (let i = 0; i < waits.length; i++) await waits[i]
    return res
  }
  try {
    await run(call, store, mailer)
  } finally {
    globalThis.fetch = realFetch
    console.error = realError
  }
  return sent.join('\n')
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}) => new Request(`https://ipat.test${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9', ...headers },
  body: JSON.stringify(body),
})

test('登入時資料庫壞掉：錯誤有回報，但不含帳號密碼與 IP', async () => {
  const out = await capture(async (call, { raw }) => {
    raw.exec('DROP TABLE admins')
    assert.equal((await call(post('/api/admin/login', { username: 'boss@x.test', password: 'MySecretPw-1' }))).status, 500)
  })
  assert.ok(out.includes('no such table'), '錯誤本身要照常回報')
  for (const bad of ['MySecretPw-1', 'boss@x.test', '203.0.113.9']) assert.ok(!out.includes(bad), `監控內容含 ${bad}`)
})

test('錯誤訊息本身帶信箱：送出前遮掉', async () => {
  const out = await capture(async (call, { raw }, mailer) => {
    raw.exec(`INSERT INTO courses (id, title, price, start_date, capacity, active) VALUES ('c1', '課', 0, '2099-01-01T10:00', 0, 1)`)
    mailer.EMAIL.send = async () => { throw new Error('recipient:\nvictim@x.test not allowed') }
    await call(post('/api/registrations', { course_id: 'c1', name: '王測試', email: 'victim@x.test', expected_price: 0 }, { 'X-Turnstile-Token': 'one-time-code' }))
  })
  assert.ok(out.includes('not allowed'), '錯誤本身要照常回報')
  assert.ok(!out.includes('victim@x.test'))
})

test('確認信寄不出去：錯誤有回報，但不含報名者姓名、Email、電話、IP', async () => {
  const out = await capture(async (call, { raw }, mailer) => {
    raw.exec(`INSERT INTO courses (id, title, price, start_date, capacity, active) VALUES ('c1', '課', 0, '2099-01-01T10:00', 0, 1)`)
    mailer.state.fail = true
    const res = await call(post('/api/registrations',
      { course_id: 'c1', name: '王測試', email: 'victim@x.test', phone: '0900000000', expected_price: 0 }, { 'X-Turnstile-Token': 'one-time-code' }))
    assert.equal(res.status, 201)
  })
  assert.ok(out.includes('sender domain not available'), '錯誤本身要照常回報')
  for (const bad of ['王測試', 'victim@x.test', '0900000000', '203.0.113.9', 'one-time-code']) assert.ok(!out.includes(bad), `監控內容含 ${bad}`)
})
