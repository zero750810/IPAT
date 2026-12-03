// 錯誤處理與後台輸入檢查（ZER-1699）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/index'
import { adminHeaders, createBucket, createDb, jwtSecret } from './helpers'

function setup() {
  const { db, raw } = createDb()
  const env = { DB: db, IMAGES: createBucket().bucket, JWT_SECRET: jwtSecret } as never
  const send = async (method: string, path: string, body: unknown) => app.request(`/api/admin${path}`, {
    method, headers: await adminHeaders({ 'Content-Type': 'application/json' }),
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }, env)
  return { raw, send }
}

test('壞掉的 JSON 回 400 {error:資料格式錯誤}，不是 500', async () => {
  const s = setup()
  for (const path of ['/news', '/courses', '/members', '/photo-albums']) {
    const res = await s.send('POST', path, '{壞掉的json')
    assert.equal(res.status, 400, path)
    assert.deepEqual(await res.json(), { error: '資料格式錯誤' }, path)
  }
})

test('未預期的錯誤回 500 {error:系統錯誤}，不外洩細節', async () => {
  const { db } = createDb()
  const broken = { ...db, prepare: () => { throw new Error('secret-internal-detail') } }
  const realError = console.error
  console.error = () => {}
  try {
    const res = await app.request('/api/news', {}, { DB: broken } as never)
    assert.equal(res.status, 500)
    const text = await res.text()
    assert.deepEqual(JSON.parse(text), { error: '系統錯誤' })
    assert.ok(!text.includes('secret-internal-detail'))
  } finally {
    console.error = realError
  }
})

test('標題（成員是姓名）只有空白會被擋，存入時去頭尾空白', async () => {
  const s = setup()
  assert.equal((await s.send('POST', '/news', { title: '   ' })).status, 400)
  assert.equal((await s.send('POST', '/courses', { title: ' \t ' })).status, 400)
  assert.equal((await s.send('POST', '/members', { name: '  ' })).status, 400)
  assert.equal((await s.send('POST', '/photo-albums', { title: '' })).status, 400)

  const ok = await s.send('POST', '/news', { title: '  新消息  ' })
  assert.equal(ok.status, 201)
  const { id } = (await ok.json()) as { id: string }
  assert.equal((s.raw.prepare('SELECT title FROM news WHERE id = ?').get(id) as { title: string }).title, '新消息')
})

test('修改時標題改成空白被擋，沒改標題照常更新', async () => {
  const s = setup()
  s.raw.exec(`INSERT INTO news (id, title) VALUES ('n1', '原標題')`)
  s.raw.exec(`INSERT INTO courses (id, title, price) VALUES ('c1', '原課程', 0)`)
  s.raw.exec(`INSERT INTO members (id, name) VALUES ('m1', '原姓名')`)
  s.raw.exec(`INSERT INTO photo_albums (id, title) VALUES ('p1', '原相簿')`)
  assert.equal((await s.send('PUT', '/news/n1', { title: '  ' })).status, 400)
  assert.equal((await s.send('PUT', '/courses/c1', { title: '' })).status, 400)
  assert.equal((await s.send('PUT', '/members/m1', { name: ' ' })).status, 400)
  assert.equal((await s.send('PUT', '/photo-albums/p1', { title: ' ' })).status, 400)
  assert.equal((await s.send('PUT', '/news/n1', { content: '只改內文' })).status, 200)
  assert.equal((s.raw.prepare(`SELECT title FROM news WHERE id='n1'`).get() as { title: string }).title, '原標題')
})

test('費用、名額不能是負數或非整數', async () => {
  const s = setup()
  s.raw.exec(`INSERT INTO courses (id, title, price, capacity) VALUES ('c1', '課', 100, 10)`)
  for (const bad of [{ capacity: -1 }, { price: -5 }, { capacity: 1.5 }, { price: 0.1 }, { capacity: '10' }, { price: null }]) {
    assert.equal((await s.send('POST', '/courses', { title: '課', ...bad })).status, 400, JSON.stringify(bad))
    assert.equal((await s.send('PUT', '/courses/c1', bad)).status, 400, JSON.stringify(bad))
  }
  assert.equal((await s.send('POST', '/courses', { title: '課', price: 0, capacity: 0 })).status, 201)
  assert.equal((await s.send('PUT', '/courses/c1', { price: 200, capacity: 20 })).status, 200)
  const row = s.raw.prepare(`SELECT price, capacity FROM courses WHERE id='c1'`).get() as { price: number; capacity: number }
  assert.deepEqual([row.price, row.capacity], [200, 20])
})
