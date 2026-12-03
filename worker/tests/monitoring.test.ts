// 監控（ZER-1692）：健康檢查、監控測試端點、每日排程心跳
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/index'
import { runDailyReminders } from '../src/lib/scheduled'
import { sentryOptions } from '../src/lib/monitoring'
import { createDb, createMailer } from './helpers'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

function stubKuma(reply: () => Response | Promise<Response> = () => new Response('{"ok":true}')) {
  const urls: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    urls.push(input instanceof Request ? input.url : String(input))
    return reply()
  }) as typeof fetch
  return urls
}

test('health：D1 正常回 200 {ok:true}', async () => {
  const { db } = createDb()
  const res = await app.request('/api/health', {}, { DB: db } as never)
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true })
})

test('health：D1 壞掉回 503 {ok:false}，不外洩錯誤細節', async () => {
  const db = { prepare: () => { throw new Error('D1_ERROR secret-detail') } }
  const res = await app.request('/api/health', {}, { DB: db } as never)
  assert.equal(res.status, 503)
  const text = await res.text()
  assert.deepEqual(JSON.parse(text), { ok: false })
  assert.ok(!text.includes('secret-detail'))
})

test('_monitor-test：沒帶、錯的、金鑰沒設或空字串一律 404', async () => {
  const { db } = createDb()
  const post = (env: Record<string, unknown>, headers: Record<string, string> = {}) =>
    app.request('/api/_monitor-test', { method: 'POST', headers }, { DB: db, ...env } as never)
  assert.equal((await post({ MONITOR_TEST_KEY: 'right-key' })).status, 404)
  assert.equal((await post({ MONITOR_TEST_KEY: 'right-key' }, { 'x-monitor-test': 'wrong' })).status, 404)
  assert.equal((await post({}, { 'x-monitor-test': '' })).status, 404)
  assert.equal((await post({ MONITOR_TEST_KEY: '' }, { 'x-monitor-test': '' })).status, 404)
})

test('_monitor-test：金鑰正確才丟 monitor-test 例外（回 500 系統錯誤）', async () => {
  const { db } = createDb()
  const logged: string[] = []
  const realError = console.error
  console.error = (...a: unknown[]) => { logged.push(a.map(String).join(' ')) }
  try {
    const res = await app.request('/api/_monitor-test', { method: 'POST', headers: { 'x-monitor-test': 'right-key' } },
      { DB: db, MONITOR_TEST_KEY: 'right-key' } as never)
    assert.equal(res.status, 500)
    assert.deepEqual(await res.json(), { error: '系統錯誤' })
  } finally {
    console.error = realError
  }
  assert.ok(logged.some((l) => l.includes('monitor-test')))
})

test('排程成功會向 Kuma 推心跳', async () => {
  const { db } = createDb()
  const urls = stubKuma()
  await runDailyReminders({ DB: db, EMAIL: createMailer().EMAIL, KUMA_PUSH_TOKEN: 'tok123' })
  assert.deepEqual(urls, ['https://kuma-k7q2.dev-pulse.org/api/push/tok123?status=up&msg=OK'])
})

test('沒設 token 不推心跳', async () => {
  const { db } = createDb()
  const urls = stubKuma()
  await runDailyReminders({ DB: db, EMAIL: createMailer().EMAIL })
  assert.equal(urls.length, 0)
})

test('心跳送不出去只記 log，排程不失敗', async () => {
  const { db } = createDb()
  stubKuma(() => { throw new Error('network down') })
  const realError = console.error
  console.error = () => {}
  try {
    await runDailyReminders({ DB: db, EMAIL: createMailer().EMAIL, KUMA_PUSH_TOKEN: 'tok123' })
  } finally {
    console.error = realError
  }
})

test('提醒排程本身失敗時不推心跳', async () => {
  const urls = stubKuma()
  const db = { prepare: () => { throw new Error('db down') } }
  const realError = console.error
  console.error = () => {}
  try {
    await runDailyReminders({ DB: db as never, EMAIL: createMailer().EMAIL, KUMA_PUSH_TOKEN: 'tok123' })
  } finally {
    console.error = realError
  }
  assert.equal(urls.length, 0)
})

test('Sentry 只有正式環境且有 DSN 才啟用，release 取版本 ID', () => {
  const dsn = 'https://k@bugs.example/1'
  assert.equal(sentryOptions({ ENVIRONMENT: 'production', SENTRY_DSN: dsn }).enabled, true)
  assert.equal(sentryOptions({ ENVIRONMENT: 'production', SENTRY_DSN: '' }).enabled, false)
  assert.equal(sentryOptions({ ENVIRONMENT: 'development', SENTRY_DSN: dsn }).enabled, false)
  assert.equal(sentryOptions({ SENTRY_DSN: dsn }).enabled, false)
  assert.equal(sentryOptions({ CF_VERSION_METADATA: { id: 'v-1' } }).release, 'v-1')
})
