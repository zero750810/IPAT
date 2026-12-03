// 候補不插隊、有報名的課不能刪（ZER-1693）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { registrationsRoutes } from '../src/routes/registrations'
import { adminRoutes } from '../src/routes/admin'
import { coursesRoutes } from '../src/routes/courses'
import type { Env } from '../src/index'
import { adminHeaders, createBucket, createDb, jwtSecret } from './helpers'

function setup(capacity: number) {
  const { db, raw } = createDb()
  raw.exec(`INSERT INTO courses (id, title, price, capacity, active) VALUES ('c1', '課程', 500, ${capacity}, 1)`)
  const app = new Hono<Env>()
  app.route('/api/registrations', registrationsRoutes)
  app.route('/api/admin', adminRoutes)
  app.route('/api/courses', coursesRoutes)
  const env = { DB: db, IMAGES: createBucket().bucket, JWT_SECRET: jwtSecret } as Env['Bindings']
  const register = async (name: string, participants = 1) => {
    const res = await app.request('/api/registrations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ course_id: 'c1', name, participants, expected_price: 500 }),
    }, env)
    return (await res.json()) as { id: string; status: string }
  }
  const adminDelete = async (path: string) =>
    app.request(`/api/admin${path}`, { method: 'DELETE', headers: await adminHeaders() }, env)
  const adminGet = async (path: string) =>
    app.request(`/api/admin${path}`, { headers: await adminHeaders() }, env)
  const listCourses = async () =>
    (await (await app.request('/api/courses', {}, env)).json()) as { accepted_count: number; waitlisted_count: number }[]
  return { raw, register, adminDelete, adminGet, listCourses }
}

test('額滿有候補後，正取被刪出空位，新報名仍是候補', async () => {
  const s = setup(2)
  const a = await s.register('甲')
  assert.equal((await s.register('乙')).status, 'accepted')
  assert.equal((await s.register('丙')).status, 'waitlisted')
  assert.equal((await s.adminDelete(`/registrations/${a.id}`)).status, 200)
  const accepted = s.raw.prepare(`SELECT COALESCE(SUM(participants),0) n FROM registrations WHERE status='accepted'`).get() as { n: number }
  assert.equal(accepted.n, 1) // 確實有空位
  assert.equal((await s.register('丁')).status, 'waitlisted')
})

test('沒有候補時，有空位照常正取', async () => {
  const s = setup(2)
  assert.equal((await s.register('甲')).status, 'accepted')
  assert.equal((await s.register('乙')).status, 'accepted')
})

test('有報名的課刪除回 409，沒報名的課可以刪', async () => {
  const s = setup(0)
  await s.register('甲')
  const res = await s.adminDelete('/courses/c1')
  assert.equal(res.status, 409)
  assert.deepEqual(await res.json(), { error: '這門課已有報名資料，不能刪除，請改用「停用」' })
  assert.ok(s.raw.prepare(`SELECT 1 FROM courses WHERE id='c1'`).get())

  s.raw.exec(`INSERT INTO courses (id, title, price, capacity, active) VALUES ('c2', '空課', 0, 0, 1)`)
  assert.equal((await s.adminDelete('/courses/c2')).status, 200)
  assert.equal(s.raw.prepare(`SELECT 1 FROM courses WHERE id='c2'`).get(), undefined)
})


test('課程列表回報候補筆數，前台據此把有候補的課當成額滿', async () => {
  const s = setup(2)
  await s.register('甲')
  assert.equal((await s.listCourses())[0].waitlisted_count, 0)
  await s.register('乙')
  await s.register('丙')
  const [course] = await s.listCourses()
  assert.equal(course.accepted_count, 2)
  assert.equal(course.waitlisted_count, 1)
})

test('後台課程列表直接回正取人數', async () => {
  const s = setup(2)
  await s.register('甲')
  await s.register('乙')
  await s.register('丙')
  const res = await s.adminGet('/courses')
  const [course] = (await res.json()) as { accepted_count: number }[]
  assert.equal(course.accepted_count, 2)
})
