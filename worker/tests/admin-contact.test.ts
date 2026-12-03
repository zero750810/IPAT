import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminApp, adminHeaders, createDb } from './helpers'

function setup() {
  const { db, raw } = createDb()
  raw.exec(`INSERT INTO courses (id, title, price) VALUES ('c1', '課程一', 500)`)
  raw.exec(`INSERT INTO registrations (id, course_id, name, email, phone, participants, total_fee, paid)
    VALUES ('r1', 'c1', '甲', 'old@example.com', '0912345678', 2, 1000, 1)`)
  return { app: adminApp({ DB: db }), raw }
}

async function putContact(app: ReturnType<typeof setup>['app'], id: string, body: unknown, auth = true) {
  return app.request(`/api/admin/registrations/${id}/contact`, {
    method: 'PUT',
    headers: auth ? await adminHeaders({ 'Content-Type': 'application/json' }) : { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

test('contact update needs login', async () => {
  const { app, raw } = setup()
  const res = await putContact(app, 'r1', { name: '乙', email: 'a@b.co', phone: '0987654321' }, false)
  assert.equal(res.status, 401)
  assert.equal((raw.prepare("SELECT name FROM registrations WHERE id = 'r1'").get() as { name: string }).name, '甲')
})

test('contact update rejects bad email, phone and empty name', async () => {
  const { app } = setup()
  assert.equal((await putContact(app, 'r1', { name: '乙', email: 'not-an-email', phone: '' })).status, 400)
  assert.equal((await putContact(app, 'r1', { name: '乙', email: 'a@b.co', phone: 'abc' })).status, 400)
  assert.equal((await putContact(app, 'r1', { name: '  ', email: 'a@b.co', phone: '' })).status, 400)
})

test('contact update returns 404 for a missing registration', async () => {
  const { app } = setup()
  assert.equal((await putContact(app, 'missing', { name: '乙', email: 'a@b.co', phone: '' })).status, 404)
})

test('contact update changes only name, phone and email', async () => {
  const { app, raw } = setup()
  const res = await putContact(app, 'r1', { name: '乙', email: 'new@example.com', phone: '0987-654-321', participants: 9, total_fee: 1 })
  assert.equal(res.status, 200)
  const row = raw.prepare("SELECT name, email, phone, participants, total_fee, paid, course_id, status FROM registrations WHERE id = 'r1'").get()
  assert.deepEqual({ ...row }, {
    name: '乙', email: 'new@example.com', phone: '0987-654-321',
    participants: 2, total_fee: 1000, paid: 1, course_id: 'c1', status: 'accepted',
  })
})
