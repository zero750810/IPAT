import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  courseIndex, newStats, convertCourse, convertMembers, convertRegistration, convertNews, convertAlbum,
  parseFee, toIso, insertSql,
} from '../scripts/migrate/convert'

const NOW = '2026-12-03T00:00:00.000Z'
const ts = (iso: string) => ({ __ts: iso })

test('課程：Timestamp 轉 ISO、description 退回 content、active 缺值為 1、圖片網址', () => {
  const s = newStats()
  const r = convertCourse(
    { id: 'c1', title: 'T', content: '內容', price: 300, startdate: ts('2026-06-27T06:00:00.000Z'),
      enddate: '2026-06-27T09:00', updatetime: ts('2026-06-15T02:40:14.959Z'), urls: ['a|||b'], capacity: 20 },
    'webp', NOW, s)
  assert.equal(r.start_date, '2026-06-27T06:00:00.000Z')
  assert.equal(r.end_date, '2026-06-27T09:00') // 字串原樣保留
  assert.equal(r.description, '內容')
  assert.equal(r.active, 1)
  assert.equal(r.image_url, '/images/course/legacy-c1.webp')
  assert.equal(r.urls, '["a|||b"]')
  assert.equal(r.updated_at, '2026-06-15T02:40:14.959Z')
  assert.equal(r.created_at, r.updated_at)
})

test('無圖留空；相簿圖片類別為 photo-album', () => {
  const s = newStats()
  assert.equal(convertNews({ id: 'n', title: 'x' }, undefined, NOW, s).image_url, '')
  assert.equal(s.missingTime, 1)
  assert.equal(convertAlbum({ id: 'a', title: 'x', updatetime: ts('2025-01-01T00:00:00.000Z') }, 'webp', NOW, s).image_url,
    '/images/photo-album/legacy-a.webp')
})

test('成員排序：職稱順序，同順位依姓名；tag 字串包成陣列', () => {
  const rows = convertMembers([
    { id: 'm1', name: '乙', tag: ['理事'] },
    { id: 'm2', name: '甲', tag: ['副理事長', '授課講師'] },
    { id: 'm3', name: '丙', tag: '理事長' },
    { id: 'm4', name: '丁' },
  ], new Map([['m1', 'webp']]), NOW, newStats())
  assert.deepEqual(rows.map((r) => r.id), ['m3', 'm2', 'm1', 'm4'])
  assert.deepEqual(rows.map((r) => r.sort_order), [1, 2, 3, 4])
  assert.equal(rows[0].tags, '["理事長"]')
  assert.equal(rows[2].image_url, '/images/member/legacy-m1.webp')
  assert.equal(rows[3].tags, '[]')
})

test('報名 status：waitlisted 候補，accepted/partial/無值 正取，且不算未對照欄位', () => {
  const s = newStats()
  const idx = courseIndex([{ id: 'c1', title: 'A' }])
  const st = (status?: unknown) => convertRegistration({ id: 'r', courseId: 'c1', totalFee: 'NT$0', status }, idx, NOW, s).status
  assert.equal(st('waitlisted'), 'waitlisted')
  assert.equal(st('accepted'), 'accepted')
  assert.equal(st('partial'), 'accepted')
  assert.equal(st(undefined), 'accepted')
  assert.equal(s.unmappedRegistrationFields.size, 0)
})

test('報名：費用字串、報到匯款、email/mail、孤兒與未對照欄位', () => {
  const s = newStats()
  const r = convertRegistration(
    { id: 'r1', courseId: 'c1', name: 'N', mail: 'a@b.c', phone: '09', participants: 2, totalFee: 'NT$1,200',
      enrollDate: ts('2026-01-02T03:04:05.000Z'), check_in: true, paid: false, extra: 1 },
    courseIndex([{ id: 'c1', title: 'A' }]), NOW, s)
  assert.equal(r.total_fee, 1200)
  assert.equal(r.checked_in, 1)
  assert.equal(r.paid, 0)
  assert.equal(r.email, 'a@b.c')
  assert.equal(r.created_at, '2026-01-02T03:04:05.000Z')
  assert.deepEqual([...s.unmappedRegistrationFields], ['extra'])
  const idx = courseIndex([{ id: 'c1', title: 'A' }, { id: 'c2', title: 'B' }, { id: 'c3', title: 'B' }])
  const r2 = convertRegistration({ id: 'r2', courseId: 'gone', totalFee: '未知' }, idx, NOW, s)
  assert.equal(r2.course_id, 'gone') // 對不到課程也保留舊 id
  assert.equal(s.orphanRegistrations, 1)
  assert.equal(s.badFee, 1)
  // 沒有 courseId、課程名稱唯一 → 補上；名稱重複 → 不補
  assert.equal(convertRegistration({ id: 'r3', courseName: 'A', totalFee: 'NT$0' }, idx, NOW, s).course_id, 'c1')
  assert.equal(s.resolvedByName, 1)
  assert.equal(convertRegistration({ id: 'r4', courseName: 'B', totalFee: 'NT$0' }, idx, NOW, s).course_id, '')
  assert.equal(s.orphanRegistrations, 2)
})

test('parseFee / toIso / SQL 跳脫與 INSERT OR REPLACE', () => {
  assert.equal(parseFee('NT$0'), 0)
  assert.equal(parseFee('免費'), null)
  assert.equal(toIso(undefined), '')
  const sql = insertSql('news', [{ id: "a'b", n: 3 }])
  assert.equal(sql, "INSERT OR REPLACE INTO news (id, n) VALUES ('a''b', 3);")
})

test('匯出程式只含讀取呼叫（不得出現 Firebase 寫入 API）', () => {
  const src = readFileSync(new URL('../scripts/migrate/export.ts', import.meta.url), 'utf8')
  for (const w of [/\.set\(/, /\.update\(/, /\.delete\(/, /\.add\(/, /\.create\(/, /\.save\(/, /\.upload\(/, /\.setMetadata\(/, /\.batch\(/, /runTransaction/, /\.bulkWriter/, /\.copy\(/, /\.move\(/])
    assert.equal(w.test(src), false, `export.ts 出現 ${w}`)
})
