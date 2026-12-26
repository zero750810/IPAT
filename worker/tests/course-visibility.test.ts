// 停用的課不公開
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/index'
import { adminHeaders, createDb, jwtSecret } from './helpers'

const json = { 'Content-Type': 'application/json' }

function setup() {
  const { db, raw } = createDb()
  raw.exec(`INSERT INTO courses (id, title, price, start_date, active) VALUES ('on', '開放', 0, '2099-01-01T10:00', 1), ('off', '未啟用', 0, '2099-01-01T10:00', 0)`)
  const env = { DB: db, JWT_SECRET: jwtSecret } as never
  return { raw, req: (path: string, init?: RequestInit) => app.request(path, init, env) }
}

test('新增課程時取消啟用，存成停用', async () => {
  const s = setup()
  // 後台畫面送的是 0／1，不是 true／false
  const active = async (value: unknown) => {
    const res = await s.req('/api/admin/courses', { method: 'POST', headers: await adminHeaders(json), body: JSON.stringify({ title: '新課', active: value }) })
    const { id } = (await res.json()) as { id: string }
    return (s.raw.prepare('SELECT active FROM courses WHERE id = ?').get(id) as { active: number }).active
  }
  assert.deepEqual([await active(0), await active(false), await active(1), await active(undefined)], [0, 0, 1, 1])
})

test('停用的課不出現在公開清單，直接打網址也讀不到', async () => {
  const s = setup()
  const list = (await (await s.req('/api/courses')).json()) as Array<{ id: string }>
  assert.deepEqual(list.map((c) => c.id), ['on'])
  assert.equal((await s.req('/api/courses/off')).status, 404)
})
