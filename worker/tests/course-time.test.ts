import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { isCourseEnded, isEndBeforeStart, parseCourseTime, taipeiParts } from '../../shared/course-time'
import { registrationsRoutes } from '../src/routes/registrations'
import type { Env } from '../src/index'
import { adminApp, adminHeaders, createDb } from './helpers'

// 範例值獨立算出：台灣 2026-12-19 09:00 = UTC 2026-12-19 01:00
const TAIPEI_9AM = Date.UTC(2026, 11, 19, 1, 0, 0)

test('沒帶時區的課程時間當成台灣時間（+08:00）', () => {
  assert.equal(parseCourseTime('2026-12-19T09:00'), TAIPEI_9AM)
  assert.equal(parseCourseTime('2026-12-19T01:00:00Z'), TAIPEI_9AM)
  assert.equal(parseCourseTime('2026-12-19T09:00:00+08:00'), TAIPEI_9AM)
  assert.equal(parseCourseTime(''), null)
  assert.equal(parseCourseTime('不是日期'), null)
})

test('開課時間已過才算已結束，空值與壞值不擋', () => {
  assert.equal(isCourseEnded('2026-12-19T09:00', TAIPEI_9AM - 1), false)
  assert.equal(isCourseEnded('2026-12-19T09:00', TAIPEI_9AM), true)
  // 台灣 09:00 已過、但 UTC 的 09:00 還沒到：證明不是把字串當 UTC
  assert.equal(isCourseEnded('2026-12-19T09:00', Date.UTC(2026, 11, 19, 5, 0)), true)
  assert.equal(isCourseEnded('', Date.now()), false)
  assert.equal(isCourseEnded('壞掉', Date.now()), false)
})

test('結束早於開始才判錯，缺值不判', () => {
  assert.equal(isEndBeforeStart('2026-12-19T09:00', '2026-12-19T00:00'), true)
  assert.equal(isEndBeforeStart('2026-12-19T09:00', '2026-12-19T12:00'), false)
  assert.equal(isEndBeforeStart('2026-12-19T09:00', ''), false)
  assert.equal(isEndBeforeStart('', '2026-12-19T00:00'), false)
})

test('台灣時間年月日時分', () => {
  assert.deepEqual(taipeiParts(TAIPEI_9AM), { y: 2026, m: 12, d: 19, hh: '09', mm: '00' })
})

function regApp() {
  const { db, raw } = createDb()
  raw.exec(`INSERT INTO courses (id, title, price, capacity, active, start_date) VALUES
    ('past', '已開課', 500, 0, 1, '2020-01-01T09:00'),
    ('future', '未開課', 500, 0, 1, '2999-01-01T09:00'),
    ('nodate', '沒填時間', 500, 0, 1, '')`)
  const app = new Hono<Env>()
  app.route('/api/registrations', registrationsRoutes)
  const post = (course_id: string) => app.request('/api/registrations', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ course_id, name: '甲', expected_price: 500 }),
  }, { DB: db } as Env['Bindings'])
  const count = () => (raw.prepare('SELECT COUNT(*) AS n FROM registrations').get() as { n: number }).n
  return { post, count }
}

test('已過開課時間的課程報名被拒，且沒寫入', async () => {
  const s = regApp()
  const res = await s.post('past')
  assert.equal(res.status, 409)
  assert.equal(((await res.json()) as { error: string }).error, '課程已結束，無法報名')
  assert.equal(s.count(), 0)
})

test('未開課或沒填時間的課程仍可報名', async () => {
  const s = regApp()
  assert.equal((await s.post('future')).status, 201)
  assert.equal((await s.post('nodate')).status, 201)
  assert.equal(s.count(), 2)
})

test('後台存課程：結束早於開始被拒（新增與編輯），正常可存', async () => {
  const { db, raw } = createDb()
  raw.exec(`INSERT INTO courses (id, title, start_date, end_date) VALUES ('c1', 'A', '2026-12-19T09:00', '2026-12-19T12:00')`)
  const app = adminApp({ DB: db })
  const send = async (method: string, path: string, body: unknown) => app.request(`/api/admin/courses${path}`, {
    method, headers: await adminHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(body),
  })
  const bad = await send('POST', '', { title: 'B', start_date: '2026-12-19T09:00', end_date: '2026-12-19T00:00' })
  assert.equal(bad.status, 400)
  assert.equal(((await bad.json()) as { error: string }).error, '結束時間不可早於開始時間')
  assert.equal((raw.prepare('SELECT COUNT(*) AS n FROM courses').get() as { n: number }).n, 1)

  const badPut = await send('PUT', '/c1', { end_date: '2026-12-19T00:00' })
  assert.equal(badPut.status, 400)
  assert.equal((raw.prepare(`SELECT end_date FROM courses WHERE id='c1'`).get() as { end_date: string }).end_date, '2026-12-19T12:00')

  assert.equal((await send('PUT', '/c1', { end_date: '2026-12-19T13:00' })).status, 200)
  assert.equal((await send('POST', '', { title: 'C', start_date: '2026-12-19T09:00', end_date: '2026-12-19T10:00' })).status, 201)
})
