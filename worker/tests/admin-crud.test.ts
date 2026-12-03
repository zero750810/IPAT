import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminApp, adminHeaders, createDb } from './helpers'

function setup() {
  const { db, raw } = createDb()
  return { app: adminApp({ DB: db }), raw }
}

type App = ReturnType<typeof setup>['app']

async function send(app: App, method: string, path: string, body?: unknown) {
  return app.request(`/api/admin${path}`, {
    method,
    headers: await adminHeaders({ 'Content-Type': 'application/json' }),
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

async function list(app: App, resource: string) {
  const res = await send(app, 'GET', `/${resource}`)
  assert.equal(res.status, 200)
  return (await res.json()) as Array<Record<string, any>>
}

const links = ['協會網站|||https://example.org/a', '報名表|||https://example.org/form']

test('news: create, update (urls kept and replaced), delete', async () => {
  const { app } = setup()
  const created = await send(app, 'POST', '/news', { title: '第一則', content: '內容', urls: links })
  assert.equal(created.status, 201)
  const { id } = (await created.json()) as { id: string }

  let rows = await list(app, 'news')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].title, '第一則')
  assert.deepEqual(JSON.parse(rows[0].urls), links)

  // 只改標題：urls 原樣保留
  assert.equal((await send(app, 'PUT', `/news/${id}`, { title: '改過的標題' })).status, 200)
  rows = await list(app, 'news')
  assert.equal(rows[0].title, '改過的標題')
  assert.deepEqual(JSON.parse(rows[0].urls), links)

  // 前端把讀回來的字串原樣送回，不能再包一層
  assert.equal((await send(app, 'PUT', `/news/${id}`, { urls: rows[0].urls })).status, 200)
  assert.deepEqual(JSON.parse((await list(app, 'news'))[0].urls), links)

  // 換成新的連結清單、清空
  assert.equal((await send(app, 'PUT', `/news/${id}`, { urls: [links[0]] })).status, 200)
  assert.deepEqual(JSON.parse((await list(app, 'news'))[0].urls), [links[0]])
  assert.equal((await send(app, 'PUT', `/news/${id}`, { urls: [] })).status, 200)
  assert.deepEqual(JSON.parse((await list(app, 'news'))[0].urls), [])

  assert.equal((await send(app, 'DELETE', `/news/${id}`)).status, 200)
  assert.equal((await list(app, 'news')).length, 0)
})

test('members: create, update (tags, urls, sort_order), delete', async () => {
  const { app } = setup()
  const created = await send(app, 'POST', '/members', {
    name: '王小明', introduction: '簡介', tags: ['理事'], urls: links, sort_order: 2,
  })
  assert.equal(created.status, 201)
  const { id } = (await created.json()) as { id: string }

  let rows = await list(app, 'members')
  assert.equal(rows[0].name, '王小明')
  assert.deepEqual(JSON.parse(rows[0].tags), ['理事'])
  assert.deepEqual(JSON.parse(rows[0].urls), links)
  assert.equal(rows[0].sort_order, 2)

  assert.equal((await send(app, 'PUT', `/members/${id}`, { name: '王大明', tags: ['理事', '講師'], sort_order: 1 })).status, 200)
  rows = await list(app, 'members')
  assert.equal(rows[0].name, '王大明')
  assert.deepEqual(JSON.parse(rows[0].tags), ['理事', '講師'])
  assert.deepEqual(JSON.parse(rows[0].urls), links)
  assert.equal(rows[0].sort_order, 1)

  assert.equal((await send(app, 'DELETE', `/members/${id}`)).status, 200)
  assert.equal((await list(app, 'members')).length, 0)
})

test('members list follows sort_order', async () => {
  const { app } = setup()
  await send(app, 'POST', '/members', { name: '排後面', sort_order: 5 })
  await send(app, 'POST', '/members', { name: '排前面', sort_order: 1 })
  assert.deepEqual((await list(app, 'members')).map((m) => m.name), ['排前面', '排後面'])
})

test('photo albums: create, update, delete', async () => {
  const { app } = setup()
  const created = await send(app, 'POST', '/photo-albums', { title: '春季活動', url: 'https://example.org/album' })
  assert.equal(created.status, 201)
  const { id } = (await created.json()) as { id: string }

  assert.equal((await list(app, 'photo-albums'))[0].title, '春季活動')
  assert.equal((await send(app, 'PUT', `/photo-albums/${id}`, { title: '夏季活動' })).status, 200)
  const rows = await list(app, 'photo-albums')
  assert.equal(rows[0].title, '夏季活動')
  assert.equal(rows[0].url, 'https://example.org/album')

  assert.equal((await send(app, 'DELETE', `/photo-albums/${id}`)).status, 200)
  assert.equal((await list(app, 'photo-albums')).length, 0)
})

test('courses: create, update (urls, capacity, dates), delete', async () => {
  const { app } = setup()
  const created = await send(app, 'POST', '/courses', {
    title: '基礎課程', teacher: '林老師', location: '台北', price: 500,
    start_date: '2027-01-10T09:00', end_date: '2027-01-10T12:00', capacity: 20, urls: links,
  })
  assert.equal(created.status, 201)
  const { id } = (await created.json()) as { id: string }

  let rows = await list(app, 'courses')
  assert.equal(rows[0].title, '基礎課程')
  assert.equal(rows[0].capacity, 20)
  assert.equal(rows[0].start_date, '2027-01-10T09:00')
  assert.deepEqual(JSON.parse(rows[0].urls), links)

  assert.equal((await send(app, 'PUT', `/courses/${id}`, { capacity: 30, price: 600, urls: [links[1]] })).status, 200)
  rows = await list(app, 'courses')
  assert.equal(rows[0].capacity, 30)
  assert.equal(rows[0].price, 600)
  assert.equal(rows[0].title, '基礎課程')
  assert.deepEqual(JSON.parse(rows[0].urls), [links[1]])

  assert.equal((await send(app, 'DELETE', `/courses/${id}`)).status, 200)
  assert.equal((await list(app, 'courses')).length, 0)
})
