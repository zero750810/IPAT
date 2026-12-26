import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminApp, adminHeaders, createBucket, createDb } from './helpers'

function setup() {
  const { db, raw } = createDb()
  const { bucket, store } = createBucket()
  raw.exec(`INSERT INTO courses (id, title, price) VALUES ('c1', '課程一', 500), ('c2', '課程二', 800)`)
  raw.exec(`INSERT INTO registrations (id, course_id, name, participants, total_fee) VALUES
    ('r1', 'c1', '甲', 2, 1000), ('r2', 'c2', '乙', 1, 800)`)
  return { app: adminApp({ DB: db, IMAGES: bucket }), raw, store }
}

async function putStatus(app: ReturnType<typeof setup>['app'], id: string, body: unknown, auth = true) {
  return app.request(`/api/admin/registrations/${id}/status`, {
    method: 'PUT',
    headers: auth ? await adminHeaders({ 'Content-Type': 'application/json' }) : { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

test('registrations list starts unchecked and unpaid, with participants and total fee', async () => {
  const { app } = setup()
  const res = await app.request('/api/admin/registrations', { headers: await adminHeaders() })
  const rows = (await res.json()) as Array<Record<string, unknown>>
  assert.equal(rows.length, 2)
  const r1 = rows.find((r) => r.id === 'r1')!
  assert.deepEqual([r1.checked_in, r1.paid, r1.participants, r1.total_fee], [0, 0, 2, 1000])
})

test('course filter returns only that course', async () => {
  const { app } = setup()
  const res = await app.request('/api/admin/registrations?course_id=c2', { headers: await adminHeaders() })
  const rows = (await res.json()) as Array<{ id: string }>
  assert.deepEqual(rows.map((r) => r.id), ['r2'])
})

test('status toggles persist and change only the requested field', async () => {
  const { app } = setup()
  assert.equal((await putStatus(app, 'r1', { checked_in: true })).status, 200)
  assert.equal((await putStatus(app, 'r1', { paid: true })).status, 200)
  let rows = (await (await app.request('/api/admin/registrations', { headers: await adminHeaders() })).json()) as Array<Record<string, unknown>>
  let r1 = rows.find((r) => r.id === 'r1')!
  assert.deepEqual([r1.checked_in, r1.paid], [1, 1])
  assert.deepEqual([rows.find((r) => r.id === 'r2')!.checked_in, rows.find((r) => r.id === 'r2')!.paid], [0, 0])

  assert.equal((await putStatus(app, 'r1', { checked_in: false })).status, 200)
  rows = (await (await app.request('/api/admin/registrations', { headers: await adminHeaders() })).json()) as Array<Record<string, unknown>>
  r1 = rows.find((r) => r.id === 'r1')!
  assert.deepEqual([r1.checked_in, r1.paid], [0, 1])
})

test('status API needs login, a real registration and boolean values', async () => {
  const { app } = setup()
  assert.equal((await putStatus(app, 'r1', { paid: true }, false)).status, 401)
  assert.equal((await putStatus(app, 'missing', { paid: true })).status, 404)
  assert.equal((await putStatus(app, 'r1', { paid: 'yes' })).status, 400)
  assert.equal((await putStatus(app, 'r1', {})).status, 400)
})

async function upload(app: ReturnType<typeof setup>['app'], category: string, file: File | null, auth = true) {
  const form = new FormData()
  if (file) form.set('file', file)
  return app.request(`/api/admin/upload/${category}`, {
    method: 'POST',
    headers: auth ? await adminHeaders() : {},
    body: form,
  })
}

test('each upload of the same kind gets a new url and stores the file', async () => {
  const { app, store } = setup()
  const png = () => new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130])], 'a.png', { type: 'image/png' })
  const a = (await (await upload(app, 'news', png())).json()) as { url: string }
  const b = (await (await upload(app, 'news', png())).json()) as { url: string }
  assert.match(a.url, /^\/images\/news\/[0-9a-f-]{36}\.png$/)
  assert.notEqual(a.url, b.url)
  assert.equal(store.size, 2)
  assert.equal(store.get(a.url.replace('/images/', ''))?.contentType, 'image/png')
})

test('upload checks login, category, file type and size', async () => {
  const { app } = setup()
  const png = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130])], 'a.png', { type: 'image/png' })
  assert.equal((await upload(app, 'news', png, false)).status, 401)
  assert.equal((await upload(app, 'photo-album', png)).status, 201)
  assert.equal((await upload(app, 'hack', png)).status, 400)
  assert.equal((await upload(app, 'news', null)).status, 400)
  assert.equal((await upload(app, 'news', new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' }))).status, 415)
  const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'b.png', { type: 'image/png' })
  assert.equal((await upload(app, 'news', new File(['這不是圖片'], 'c.png', { type: 'image/png' }))).status, 400)
  assert.equal((await upload(app, 'news', big)).status, 413)
})
