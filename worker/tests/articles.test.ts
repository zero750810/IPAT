// 文章專區：訪客只看得到上架中的、後台存檔不互相覆蓋、圖片清理、分享預覽
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app as fullApp, type Env } from '../src/index'
import { withPreview } from '../src/routes/article-page'
import { adminHeaders, createBucket, createDb, jwtSecret } from './helpers'

const INDEX = '<head><meta name="description" content="舊說明" /><title>國際遊戲協會台灣分會 IPAT</title></head>'

function setup() {
  const { db, raw } = createDb()
  const { bucket, store } = createBucket()
  ;(bucket as unknown as { delete: (k: string) => Promise<void> }).delete = async (k) => { store.delete(k) }
  const ASSETS = { fetch: async () => new Response(INDEX, { headers: { 'Content-Type': 'text/html', ETag: '"a"', 'X-Frame-Options': 'DENY' } }) }
  const env = { DB: db, IMAGES: bucket, ASSETS, JWT_SECRET: jwtSecret } as unknown as Env['Bindings']
  const get = async (path: string) => fullApp.request(path, {}, env)
  const admin = async (method: string, path: string, body?: unknown) => fullApp.request(`/api/admin/articles${path}`, {
    method, headers: await adminHeaders({ 'Content-Type': 'application/json' }),
    body: body === undefined ? undefined : JSON.stringify(body),
  }, env)
  const create = async (body: Record<string, unknown>) => {
    const res = await admin('POST', '', { id: crypto.randomUUID(), ...body })
    assert.equal(res.status, 201)
    return (await res.json()) as Record<string, any>
  }
  return { raw, store, env, get, admin, create }
}

const put = (row: Record<string, any>, body: Record<string, unknown>) =>
  ['PUT', `/${row.id}`, { base_updated_at: row.updated_at, ...body }] as const

test('沒登入：每一支後台文章 API 都是 401', async () => {
  const s = setup()
  const row = await s.create({ title: '草稿' })
  for (const [method, path] of [['GET', ''], ['POST', ''], ['GET', `/${row.id}`], ['PUT', `/${row.id}`], ['DELETE', `/${row.id}`]]) {
    const res = await fullApp.request(`/api/admin/articles${path}`, { method }, s.env)
    assert.equal(res.status, 401, `${method} ${path}`)
  }
})

test('草稿和下架的文章，訪客從列表、API、網頁都拿不到；上架才看得到', async () => {
  const s = setup()
  let row = await s.create({ title: '秘密標題', content: '<p>內文</p>' })
  const hidden = async () => {
    assert.deepEqual(await (await s.get('/api/articles')).json(), [])
    assert.equal((await s.get(`/api/articles/${row.id}`)).status, 404)
    const page = await s.get(`/articles/${row.id}`)
    assert.equal(page.status, 404)
    assert.doesNotMatch(await page.text(), /秘密標題/)
  }
  await hidden()

  row = await (await s.admin(...put(row, { published: true }))).json() as Record<string, any>
  const firstPublished = row.published_at
  assert.ok(firstPublished)
  const list = await (await s.get('/api/articles')).json() as Array<Record<string, any>>
  assert.deepEqual(Object.keys(list[0]).sort(), ['author', 'category', 'excerpt', 'id', 'image_url', 'published_at', 'title'])
  assert.equal(list[0].excerpt, '內文')
  assert.equal((await s.get(`/api/articles/${row.id}`)).status, 200)

  row = await (await s.admin(...put(row, { published: false }))).json() as Record<string, any>
  await hidden()
  // 重新上架沿用第一次的刊登日期
  row = await (await s.admin(...put(row, { published: true }))).json() as Record<string, any>
  assert.equal(row.published_at, firstPublished)
})

test('兩個人同時改：後存的被擋，先存的內容還在', async () => {
  const s = setup()
  const row = await s.create({ title: '原本' })
  assert.equal((await s.admin(...put(row, { title: '先存的' }))).status, 200)
  const late = await s.admin(...put(row, { title: '後存的' }))
  assert.equal(late.status, 409)
  assert.equal(((await late.json()) as { code: string }).code, 'ARTICLE_CONFLICT')
  assert.equal((await (await s.admin('GET', `/${row.id}`)).json() as { title: string }).title, '先存的')
  // 沒帶版本值不能存
  assert.equal((await s.admin('PUT', `/${row.id}`, { title: 'x' })).status, 400)
})

test('標題必填；空內文可存草稿、不能上架；只放圖片可以上架', async () => {
  const s = setup()
  assert.equal((await s.admin('POST', '', { id: crypto.randomUUID(), title: '  ' })).status, 400)
  assert.equal((await s.admin('POST', '', { id: crypto.randomUUID(), title: 'a', content: '<p>&nbsp;</p>', published: true })).status, 400)
  await s.create({ title: 'a', content: '<p></p>' })
  await s.create({ title: 'a', content: '<img src="/images/article/a.jpg">', published: true })
})

test('存檔不刪圖（復原還會用到）；刪文章才清，別處還在用的不刪', async () => {
  const s = setup()
  for (const k of ['cover', 'in1', 'in2']) s.store.set(`article/${k}.jpg`, { body: new Uint8Array([1]) })
  const img = (k: string) => `<img alt="" src="/images/article/${k}.jpg">`
  const content = `<p>x</p>${img('in1')}${img('in2')}`
  let row = await s.create({ title: 'a', image_url: '/images/article/cover.jpg', content })
  const other = await s.create({ title: 'b', content: img('in2') })

  row = await (await s.admin(...put(row, { image_url: '', content: '<p>x</p>' }))).json() as Record<string, any>
  assert.equal(s.store.size, 3)
  await s.admin(...put(row, { image_url: '/images/article/cover.jpg', content }))
  assert.equal((await s.admin('DELETE', `/${row.id}`)).status, 200)
  assert.deepEqual([...s.store.keys()], ['article/in2.jpg'])
  await s.admin('DELETE', `/${other.id}`)
  assert.equal(s.store.size, 0)
})

test('新增重送同一個編號：不會變兩篇，也不蓋掉已存的；編號格式不對就擋', async () => {
  const s = setup()
  const row = await s.create({ title: '第一次' })
  assert.equal((await s.admin('POST', '', { id: row.id, title: '重送' })).status, 409)
  const rows = await (await s.admin('GET', '')).json() as Array<{ title: string }>
  assert.deepEqual(rows.map((r) => r.title), ['第一次'])
  assert.equal((await s.admin('POST', '', { id: '../x', title: 'a' })).status, 400)
})

test('文章網址多一個斜線也看得到；/articles/ 是列表頁', async () => {
  const s = setup()
  const row = await s.create({ title: '標題', content: '<p>a</p>', published: true })
  assert.match(await (await s.get(`/articles/${row.id}/`)).text(), /og:title" content="標題"/)
  assert.equal((await s.get('/articles/')).status, 200)
  assert.equal((await s.get('/articles/a/b')).status, 404)
})

test('文章頁帶分享預覽，惡意標題跳脫、$ 不變形，沿用安全標頭、不沿用 ETag', async () => {
  const s = setup()
  const title = `"><script>alert(1)</script> $& $1`
  const row = await s.create({ title, content: '<p>第一段</p><p>A &amp; B</p>', image_url: '/images/article/c.jpg', published: true })
  const res = await s.get(`/articles/${row.id}`)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('ETag'), null)
  assert.equal(res.headers.get('X-Frame-Options'), 'DENY')
  const html = await res.text()
  assert.doesNotMatch(html, /<script>|舊說明/)
  assert.ok(html.includes('og:title" content="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt; $&amp; $1"'))
  assert.ok(html.includes('og:description" content="第一段 A &amp; B"'))
  assert.ok(html.includes('og:image" content="http://localhost/images/article/c.jpg"'))
  assert.ok(withPreview(INDEX, { id: '1', title: 'x', content: '', image_url: '' }, 'https://ipat.org.tw').includes('https://ipat.org.tw/img/banner.jpg'))
})
