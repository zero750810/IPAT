import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { registrationsRoutes } from '../src/routes/registrations'
import { coursesRoutes } from '../src/routes/courses'
import type { Env } from '../src/index'
import { adminApp, adminHeaders, createDb } from './helpers'

function setup(capacity: number) {
  const { db, raw } = createDb()
  raw.exec(`INSERT INTO courses (id, title, price, capacity, active) VALUES ('c1', '課程', 500, ${capacity}, 1)`)
  const app = new Hono<Env>()
  app.route('/api/registrations', registrationsRoutes)
  app.route('/api/courses', coursesRoutes)
  const env = { DB: db } as Env['Bindings']
  const register = async (name: string, participants: number) => {
    const res = await app.request('/api/registrations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ course_id: 'c1', name, participants, expected_price: 500 }),
    }, env)
    return { res, body: (await res.json()) as Record<string, unknown> }
  }
  const counts = () => raw.prepare(
    `SELECT status, SUM(participants) AS n FROM registrations GROUP BY status`).all() as Array<{ status: string; n: number }>
  const n = (status: string) => Number(counts().find((r) => r.status === status)?.n ?? 0)
  return { app, env, raw, db, register, n }
}

test('名額內正取，剩餘名額不夠整組則整組候補、不拆開', async () => {
  const s = setup(5)
  assert.equal((await s.register('甲', 4)).body.status, 'accepted')
  const w = await s.register('乙', 2) // 剩 1，不夠 2 人
  assert.equal(w.res.status, 201)
  assert.equal(w.body.status, 'waitlisted')
  assert.equal(s.n('accepted'), 4)
  assert.equal(s.n('waitlisted'), 2) // 整組 2 人都在候補
  // 剩 1 剛好夠，但前面已有人候補，不插隊（ZER-1693）
  assert.equal((await s.register('丙', 1)).body.status, 'waitlisted')
})

test('名額 0（不限）一律正取', async () => {
  const s = setup(0)
  assert.equal((await s.register('甲', 50)).body.status, 'accepted') // 單次上限 50 人
})

test('名額只計正取人數，候補不占名額；課程列表回正取人數', async () => {
  const s = setup(5)
  assert.equal((await s.register('甲', 5)).body.status, 'accepted')
  s.raw.exec(`INSERT INTO registrations (id, course_id, name, participants, status) VALUES ('w1', 'c1', '候補者', 3, 'waitlisted')`) // 候補 3 人不計入
  const list = (await (await s.app.request('/api/courses', {}, s.env)).json()) as Array<Record<string, unknown>>
  assert.equal(list[0].accepted_count, 5)
  const one = (await (await s.app.request('/api/courses/c1', {}, s.env)).json()) as Record<string, unknown>
  assert.equal(one.accepted_count, 5)
})

test('價格不符仍回 PRICE_CHANGED', async () => {
  const s = setup(5)
  const res = await s.app.request('/api/registrations', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ course_id: 'c1', name: '甲', expected_price: 100 }),
  }, s.env)
  assert.equal(res.status, 409)
  assert.equal(((await res.json()) as Record<string, unknown>).code, 'PRICE_CHANGED')
})

// 限制：node:sqlite 是同步執行，Promise.all 實際會一筆接一筆跑，不是真的多連線競態。
// 這裡證明的是「正取或候補由同一句 SQL 內的條件決定」，不是先查再寫；
// D1 單寫入端加單句 INSERT 本身是原子的，所以只會有一筆拿到最後名額。
test('併發兩筆搶最後一個名額，只有一筆正取', async () => {
  const s = setup(5)
  await s.register('甲', 4)
  const [a, b] = await Promise.all([s.register('乙', 1), s.register('丙', 1)])
  const statuses = [a.body.status, b.body.status].sort()
  assert.deepEqual(statuses, ['accepted', 'waitlisted'])
  assert.equal(s.n('accepted'), 5)
  assert.equal(s.n('waitlisted'), 1)
})

test('後台候補改正取、改回候補會持久化；超額時回應帶人數與名額', async () => {
  const s = setup(2)
  await s.register('甲', 2)
  const w = await s.register('乙', 1)
  assert.equal(w.body.status, 'waitlisted')
  const admin = adminApp({ DB: s.db })
  const put = async (id: string, body: unknown, auth = true) => admin.request(`/api/admin/registrations/${id}/status`, {
    method: 'PUT',
    headers: auth ? await adminHeaders({ 'Content-Type': 'application/json' }) : { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const id = w.body.id as string
  const up = await put(id, { status: 'accepted' })
  assert.equal(up.status, 200)
  const j = (await up.json()) as Record<string, unknown>
  assert.deepEqual([j.status, j.accepted_count, j.capacity], ['accepted', 3, 2]) // 不擋名額，回報超額
  assert.equal((s.raw.prepare('SELECT status FROM registrations WHERE id = ?').get(id) as { status: string }).status, 'accepted')
  const back = await put(id, { status: 'waitlisted', paid: true })
  assert.equal(((await back.json()) as Record<string, unknown>).status, 'waitlisted')
  const row = s.raw.prepare('SELECT status, paid FROM registrations WHERE id = ?').get(id) as { status: string; paid: number }
  assert.deepEqual([row.status, row.paid], ['waitlisted', 1])
  assert.equal((await put(id, { status: 'bogus' })).status, 400)
  assert.equal((await put('nope', { status: 'accepted' })).status, 404)
  assert.equal((await put(id, { status: 'accepted' }, false)).status, 401)
})

test('migration 0003：既有報名預設為正取', () => {
  const { raw } = createDb()
  raw.exec(`INSERT INTO registrations (id, course_id, name) VALUES ('x', 'c', 'n')`)
  assert.equal((raw.prepare('SELECT status FROM registrations').get() as { status: string }).status, 'accepted')
})
