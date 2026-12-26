// 圖片實際格式檢查與舊圖清理（ZER-1698）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminApp, adminHeaders, createBucket, createDb } from './helpers'

function setup(failDelete = false) {
  const { db, raw } = createDb()
  const { bucket, store } = createBucket()
  ;(bucket as unknown as { delete: (k: string) => Promise<void> }).delete = async (k) => {
    if (failDelete) throw new Error('R2 down')
    store.delete(k)
  }
  const app = adminApp({ DB: db, IMAGES: bucket })
  const json = async (method: string, path: string, body?: unknown) => app.request(`/api/admin${path}`, {
    method, headers: await adminHeaders({ 'Content-Type': 'application/json' }),
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const upload = async (file: File) => {
    const form = new FormData()
    form.set('file', file)
    return app.request('/api/admin/upload/news', { method: 'POST', headers: await adminHeaders(), body: form })
  }
  return { raw, store, json, upload }
}

const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0, 0, 0, 0, 0])
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))

test('副檔名與格式說是 png，內容是文字 → 400，且不存檔', async () => {
  const s = setup()
  const res = await s.upload(new File(['hello, not an image'], 'a.png', { type: 'image/png' }))
  assert.equal(res.status, 400)
  assert.equal(s.store.size, 0)
})

test('JPEG、PNG、GIF、WebP 檔頭都收；type 與檔頭不符就擋', async () => {
  const s = setup()
  const heads: Array<[string, Uint8Array]> = [
    ['image/jpeg', new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9])],
    ['image/png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130])],
    ['image/gif', bytes(...ascii('GIF89a'))],
    ['image/webp', new Uint8Array([...ascii('RIFF'), 4, 0, 0, 0, ...ascii('WEBP')])],
  ]
  for (const [type, head] of heads) {
    assert.equal((await s.upload(new File([head], 'x', { type }))).status, 201, type)
  }
  // 內容是 PNG，卻自稱 JPEG
  assert.equal((await s.upload(new File([heads[1][1]], 'x.jpg', { type: 'image/jpeg' }))).status, 400)
  // RIFF 開頭但不是 WEBP（例如 WAV）
  const wav = new Uint8Array([...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WAVE')])
  assert.equal((await s.upload(new File([wav], 'x.webp', { type: 'image/webp' }))).status, 400)
})

test('換圖後舊圖從 bucket 消失，新圖還在', async () => {
  const s = setup()
  s.store.set('news/old.png', { body: bytes(1) })
  s.store.set('news/new.png', { body: bytes(2) })
  s.raw.exec(`INSERT INTO news (id, title, image_url) VALUES ('n1', '消息', '/images/news/old.png')`)
  assert.equal((await s.json('PUT', '/news/n1', { image_url: '/images/news/new.png' })).status, 200)
  assert.equal(s.store.has('news/old.png'), false)
  assert.equal(s.store.has('news/new.png'), true)
})

test('刪除資料時一併刪圖；四種資料都適用', async () => {
  const s = setup()
  const cases: Array<[string, string, string]> = [
    ['news', 'news', `INSERT INTO news (id, title, image_url) VALUES ('x1', 't', '/images/k/news.png')`],
    ['courses', 'courses', `INSERT INTO courses (id, title, price, image_url) VALUES ('x1', 't', 0, '/images/k/courses.png')`],
    ['members', 'members', `INSERT INTO members (id, name, image_url) VALUES ('x1', 't', '/images/k/members.png')`],
    ['photo_albums', 'photo-albums', `INSERT INTO photo_albums (id, title, image_url) VALUES ('x1', 't', '/images/k/albums.png')`],
  ]
  for (const [, path, sql] of cases) {
    const key = sql.match(/\/images\/(k\/\w+\.png)/)![1]
    s.store.set(key, { body: bytes(1) })
    s.raw.exec(sql)
    assert.equal((await s.json('DELETE', `/${path}/x1`)).status, 200, path)
    assert.equal(s.store.has(key), false, path)
  }
})

test('兩筆共用同一張圖，刪掉其中一筆不會刪檔；最後一筆才刪', async () => {
  const s = setup()
  s.store.set('news/shared.png', { body: bytes(1) })
  s.raw.exec(`INSERT INTO news (id, title, image_url) VALUES ('n1', 'a', '/images/news/shared.png')`)
  s.raw.exec(`INSERT INTO members (id, name, image_url) VALUES ('m1', 'b', '/images/news/shared.png')`)
  assert.equal((await s.json('DELETE', '/news/n1')).status, 200)
  assert.equal(s.store.has('news/shared.png'), true)
  assert.equal((await s.json('DELETE', '/members/m1')).status, 200)
  assert.equal(s.store.has('news/shared.png'), false)
})

test('不是 /images/ 開頭的網址不碰；刪檔失敗不讓主要操作失敗', async () => {
  const s = setup()
  s.store.set('other/a.png', { body: bytes(1) })
  s.raw.exec(`INSERT INTO news (id, title, image_url) VALUES ('n1', 'a', 'https://example.com/other/a.png')`)
  assert.equal((await s.json('DELETE', '/news/n1')).status, 200)
  assert.equal(s.store.has('other/a.png'), true)

  const f = setup(true)
  f.store.set('news/b.png', { body: bytes(1) })
  f.raw.exec(`INSERT INTO news (id, title, image_url) VALUES ('n2', 'b', '/images/news/b.png')`)
  const realError = console.error
  console.error = () => {}
  try {
    assert.equal((await f.json('DELETE', '/news/n2')).status, 200)
  } finally {
    console.error = realError
  }
  assert.equal(f.raw.prepare(`SELECT 1 FROM news WHERE id='n2'`).get(), undefined)
})
