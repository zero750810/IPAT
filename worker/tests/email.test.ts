// 報名確認信與開課前提醒信（ZER-1675）：假 EMAIL binding 記錄寄出內容，不真的寄。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/index'
import { sendDueReminders } from '../src/lib/notify'
import { adminHeaders, createDb, createMailer, jwtSecret, stubSiteverify, turnstileEnv, turnstileHeader } from './helpers'

stubSiteverify()

function setup() {
  const { db, raw } = createDb()
  const mailer = createMailer()
  const env = { DB: db, EMAIL: mailer.EMAIL, JWT_SECRET: jwtSecret, ...turnstileEnv } as never
  raw.exec(`INSERT INTO courses (id, title, location, price, start_date, end_date, capacity, active)
    VALUES ('c1', '桌遊入門', '台北市信義路1號', 500, '2027-01-02T10:00', '2027-01-02T12:00', 2, 1)`)
  const req = (path: string, init?: RequestInit) => app.request(path, init, env)
  const register = (body: Record<string, unknown>) => req('/api/registrations', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...turnstileHeader },
    body: JSON.stringify({ course_id: 'c1', expected_price: 500, ...body }),
  })
  const col = (sql: string) => raw.prepare(sql).all() as Array<Record<string, unknown>>
  return { raw, env, req, register, col, ...mailer }
}

test('報名後寄確認信：寄件人、Reply-To、內容與匯款帳號', async () => {
  const s = setup()
  const res = await s.register({ name: '王小明', email: 'a@example.test', participants: 2 })
  assert.equal(res.status, 201)
  assert.equal(s.sent.length, 1)
  const m = s.sent[0]
  assert.equal(m.to, 'a@example.test')
  assert.deepEqual(m.from, { email: 'noreply@ipat.org.tw', name: '國際遊戲協會台灣分會' })
  assert.equal(m.replyTo, 'ipat1080224@gmail.com')
  assert.equal(m.subject, '報名成功：桌遊入門')
  for (const part of ['王小明', '桌遊入門', '2027/1/2 10:00 ~ 12:00', '台北市信義路1號', '2 人', 'NT$ 1000', '正取', '帳號：17610028630', '有問題直接回覆這封信']) {
    assert.ok(m.text.includes(part), `text 缺 ${part}`)
    assert.ok(m.html.includes(part), `html 缺 ${part}`)
  }
  assert.ok(!m.text.includes('請勿回覆'))
  assert.ok(s.col('SELECT confirmation_sent_at c FROM registrations')[0].c, '寄出後要寫時間')
})

test('金額 0 的正取不附匯款帳號', async () => {
  const s = setup()
  s.raw.exec(`UPDATE courses SET price = 0`)
  await s.register({ name: '免費', email: 'f@example.test', expected_price: 0 })
  assert.equal(s.sent.length, 1)
  assert.ok(!s.sent[0].text.includes('帳號'))
})

test('候補：寫第 N 位，依報名先後；不附匯款帳號', async () => {
  const s = setup()
  await s.register({ name: '甲', email: 'a@example.test', participants: 2 }) // 額滿
  await s.register({ name: '乙', email: 'b@example.test' })
  await s.register({ name: '丙', email: 'c@example.test' })
  assert.ok(s.sent[1].text.includes('目前候補第 1 位，遞補時協會會再聯絡您'))
  assert.ok(s.sent[2].text.includes('目前候補第 2 位，遞補時協會會再聯絡您'))
  assert.ok(!s.sent[1].text.includes('17610028630'))
})

test('html 內的使用者輸入會跳脫，text 保持原字', async () => {
  const s = setup()
  await s.register({ name: '<script>"&', email: 'x@example.test' })
  assert.ok(s.sent[0].html.includes('&lt;script&gt;&quot;&amp;'))
  assert.ok(!s.sent[0].html.includes('<script>'))
  assert.ok(s.sent[0].text.includes('<script>"&'))
})

test('寄信服務設錯：報名仍回 201、資料有寫入、不寫寄出時間', async () => {
  const s = setup()
  s.state.fail = true
  const res = await s.register({ name: '王小明', email: 'a@example.test' })
  assert.equal(res.status, 201)
  assert.equal(s.col('SELECT * FROM registrations').length, 1)
  assert.equal(s.col('SELECT confirmation_sent_at c FROM registrations')[0].c, null)
})

test('沒填 Email 不寄也不出錯', async () => {
  const s = setup()
  const res = await s.register({ name: '無信箱' })
  assert.equal(res.status, 201)
  assert.equal(s.sent.length, 0)
})

test('後台重寄確認信：寄過也再寄；沒登入 401；找不到 404；沒 Email 400；寄失敗 502', async () => {
  const s = setup()
  const { id } = (await (await s.register({ name: '王小明', email: 'a@example.test' })).json()) as { id: string }
  const path = `/api/admin/registrations/${id}/resend-confirmation`
  assert.equal((await s.req(path, { method: 'POST' })).status, 401)
  const headers = await adminHeaders()
  assert.equal((await s.req(path, { method: 'POST', headers })).status, 200)
  assert.equal(s.sent.length, 2)
  assert.equal(s.sent[1].to, 'a@example.test')
  assert.equal((await s.req('/api/admin/registrations/nope/resend-confirmation', { method: 'POST', headers })).status, 404)
  s.raw.exec(`INSERT INTO registrations (id, course_id, name, email) VALUES ('r0', 'c1', 'x', '')`)
  assert.equal((await s.req('/api/admin/registrations/r0/resend-confirmation', { method: 'POST', headers })).status, 400)
  s.state.fail = true
  assert.equal((await s.req(path, { method: 'POST', headers })).status, 502)
})

// ===== 提醒信 =====
// 現在 = 台灣 2026-12-10 09:00（UTC 01:00）
const NOW = Date.parse('2026-12-10T01:00:00Z')

function reminderSetup() {
  const s = setup()
  const course = (id: string, start: string, active = 1) => s.raw.exec(
    `INSERT INTO courses (id, title, location, price, start_date, end_date, capacity, active)
     VALUES ('${id}', '課${id}', '地點${id}', 0, '${start}', '', 0, ${active})`)
  const reg = (id: string, courseId: string, name: string, email: string, n: number, status = 'accepted', at = '2026-12-01 10:00:00') =>
    s.raw.exec(`INSERT INTO registrations (id, course_id, name, email, participants, status, created_at)
      VALUES ('${id}', '${courseId}', '${name}', '${email}', ${n}, '${status}', '${at}')`)
  return { ...s, course, reg }
}

test('提醒信範圍：今天到 2 天後（台灣日期）、還沒開課；其他不寄', async () => {
  const s = reminderSetup()
  s.course('in0', '2026-12-10T19:00') // 今天晚上
  s.course('in2', '2026-12-12T23:30') // 2 天後最晚
  s.course('out3', '2026-12-13T00:00') // 3 天後
  s.course('past', '2026-12-10T08:00') // 今天但已開課
  s.course('old', '2026-12-09T10:00')
  s.course('off', '2026-12-11T10:00', 0)
  for (const c of ['in0', 'in2', 'out3', 'past', 'old', 'off']) s.reg(`r_${c}`, c, '甲', `${c}@example.test`, 1)
  const r = await sendDueReminders(s.env, NOW)
  assert.deepEqual(r, { sent: 2, failed: 0, skipped: 0 })
  assert.deepEqual(s.sent.map((m) => m.to).sort(), ['in0@example.test', 'in2@example.test'])
})

test('提醒信內容：合併同信箱同課程、正取人數與備取名次、署名', async () => {
  const s = reminderSetup()
  s.course('k', '2026-12-12T10:00')
  s.reg('a1', 'k', '王小明', 'A@Example.test', 2, 'accepted', '2026-12-01 10:00:00')
  s.reg('a2', 'k', '王小明', 'a@example.test ', 1, 'accepted', '2026-12-01 10:01:00')
  s.reg('w1', 'k', '別人', 'w@example.test', 1, 'waitlisted', '2026-12-01 10:02:00')
  s.reg('w2', 'k', '王小明', 'a@example.test', 3, 'waitlisted', '2026-12-01 10:03:00')
  s.reg('o', 'k', '另一人', 'other@example.test', 1, 'accepted')
  const r = await sendDueReminders(s.env, NOW)
  assert.equal(r.sent, 3) // a@、w@、other@
  const m = s.sent.find((x) => x.to.trim().toLowerCase() === 'a@example.test')!
  assert.equal(m.subject, '課程通知：課k')
  for (const part of ['親愛的 王小明 您好', '「課k」，共 6 人', '2026/12/12 10:00', '地點k', '目前為正取 3 人', '目前為備取第 2 位（3 人）', '請準時出席', '有問題直接回覆這封信', '國際遊戲協會台灣分會']) {
    assert.ok(m.text.includes(part), `缺 ${part}`)
  }
  assert.ok(!m.text.includes('請勿回覆'))
  assert.equal(m.replyTo, 'ipat1080224@gmail.com')
  const w = s.sent.find((x) => x.to === 'w@example.test')!
  assert.ok(w.text.includes('目前為備取第 1 位') && !w.text.includes('目前為正取'))
  assert.equal(s.col('SELECT COUNT(*) n FROM registrations WHERE reminder_sent_at IS NOT NULL')[0].n, 5)
})

test('再跑一次不重複寄；排程與按鈕同時觸發也只寄一次', async () => {
  const s = reminderSetup()
  s.course('k', '2026-12-12T10:00')
  s.reg('a', 'k', '甲', 'a@example.test', 1)
  s.reg('b', 'k', '甲', 'a@example.test', 1)
  const [x, y] = await Promise.all([sendDueReminders(s.env, NOW), sendDueReminders(s.env, NOW)])
  assert.equal(x.sent + y.sent, 1)
  assert.equal(s.sent.length, 1)
  assert.deepEqual(await sendDueReminders(s.env, NOW), { sent: 0, failed: 0, skipped: 0 })
  assert.equal(s.sent.length, 1)
})

test('提醒信寄失敗：不寫寄出時間，修好後下一輪可補寄；沒 Email 的不算', async () => {
  const s = reminderSetup()
  s.course('k', '2026-12-12T10:00')
  s.reg('a', 'k', '甲', 'a@example.test', 1)
  s.reg('n', 'k', '無信箱', '', 1)
  s.state.fail = true
  assert.deepEqual(await sendDueReminders(s.env, NOW), { sent: 0, failed: 1, skipped: 0 })
  assert.equal(s.col('SELECT COUNT(*) n FROM registrations WHERE reminder_sent_at IS NOT NULL')[0].n, 0)
  s.state.fail = false
  assert.deepEqual(await sendDueReminders(s.env, NOW), { sent: 1, failed: 0, skipped: 0 })
})

test('後台「寄提醒信」API 與排程進入點走同一份邏輯', async () => {
  const s = reminderSetup()
  const start = new Date(Date.now() + 2 * 86_400_000 + 8 * 3600_000).toISOString().slice(0, 10)
  s.course('k', `${start}T23:00`)
  s.reg('a', 'k', '甲', 'a@example.test', 1)
  assert.equal((await s.req('/api/admin/reminders/send', { method: 'POST' })).status, 401)
  const res = await s.req('/api/admin/reminders/send', { method: 'POST', headers: await adminHeaders() })
  assert.deepEqual(await res.json(), { sent: 1, failed: 0, skipped: 0 })
  const again = await s.req('/api/admin/reminders/send', { method: 'POST', headers: await adminHeaders() })
  assert.deepEqual(await again.json(), { sent: 0, failed: 0, skipped: 0 })

  s.reg('b', 'k', '乙', 'b@example.test', 1)
  const mod = (await import('../src/index')).default
  const pending: Promise<unknown>[] = []
  await mod.scheduled({ scheduledTime: Date.now(), cron: '0 1 * * *' } as never, s.env, { waitUntil: (p: Promise<unknown>) => { pending.push(p) } } as never)
  await Promise.all(pending)
  assert.equal(s.sent.length, 2)
  assert.equal(s.sent[1].to, 'b@example.test')
})
