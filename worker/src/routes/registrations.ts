import { Hono } from 'hono'
import type { Env } from '../index'
import { acceptedCountSql } from '../lib/capacity'
import { afterResponse, sendConfirmation } from '../lib/notify'
import { isCourseEnded } from '../../../shared/course-time'
import { EMAIL_PATTERN, PHONE_PATTERN, MAX_NAME_LENGTH, NAME_TOO_LONG, EMAIL_INVALID, PHONE_INVALID } from '../lib/contact'

export const registrationsRoutes = new Hono<Env>()

// 報名內容格式（ZER-1688）。上限依 2026-12 正式資料：單筆最多 21 人、姓名最長 11 字。
const MAX_PARTICIPANTS = 50

// 課程報名
registrationsRoutes.post('/', async (c) => {
  const body = await c.req.json<{
    course_id: string
    name: string
    email?: string
    phone?: string
    participants?: number
    expected_price: number
  }>()

  if (typeof body.course_id !== 'string' || !body.course_id ||
      typeof body.name !== 'string' || !body.name.trim()) {
    return c.json({ error: '課程 ID 和姓名為必填' }, 400)
  }

  if (!Number.isSafeInteger(body.expected_price) || body.expected_price < 0) {
    return c.json({ error: '請提供有效的課程價格' }, 400)
  }

  const participants = body.participants ?? 1
  if (!Number.isSafeInteger(participants) || participants < 1) {
    return c.json({ error: '報名人數必須為正整數' }, 400)
  }
  if (participants > MAX_PARTICIPANTS) {
    return c.json({ error: `單次報名最多 ${MAX_PARTICIPANTS} 人，人數更多請直接聯絡協會` }, 400)
  }

  const name = body.name.trim()
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  if (name.length > MAX_NAME_LENGTH) {
    return c.json({ error: NAME_TOO_LONG }, 400)
  }
  if (email && !EMAIL_PATTERN.test(email)) {
    return c.json({ error: EMAIL_INVALID }, 400)
  }
  if (phone && !PHONE_PATTERN.test(phone)) {
    return c.json({ error: PHONE_INVALID }, 400)
  }

  // 檢查課程是否存在且開放
  const course = await c.env.DB.prepare(
    'SELECT id, capacity, price, start_date FROM courses WHERE id = ? AND active = 1'
  ).bind(body.course_id).first<{ id: string; capacity: number; price: number; start_date: string }>()

  if (!course) {
    return c.json({ error: '課程不存在或已關閉' }, 404)
  }

  // 開課時間已過就不收報名（時間字串是台灣時間，規則見 shared/course-time.ts）
  if (isCourseEnded(course.start_date)) {
    return c.json({ error: '課程已結束，無法報名', code: 'COURSE_ENDED' }, 409)
  }

  if (course.price !== body.expected_price) {
    return c.json({
      error: '課程價格已變更，請確認新價格後重新送出',
      code: 'PRICE_CHANGED',
      current_price: course.price,
    }, 409)
  }

  const totalFee = participants * course.price
  if (!Number.isSafeInteger(totalFee) || totalFee < 0) {
    return c.json({ error: '報名金額無效' }, 400)
  }

  // 正取或候補在同一句 SQL 內決定並寫入：剩餘名額夠整組才正取，否則整組候補。
  // 該課已有人在候補時（ZER-1693），新報名一律候補，不插隊（名額不限的課不適用）。
  const id = crypto.randomUUID()
  const result = await c.env.DB.prepare(`
    INSERT INTO registrations (id, course_id, name, email, phone, participants, total_fee, status, created_at)
    SELECT ?, c.id, ?, ?, ?, ?, c.price * ?,
      CASE WHEN c.capacity <= 0 OR (
          ${acceptedCountSql('c')} + ? <= c.capacity
          AND NOT EXISTS (SELECT 1 FROM registrations w WHERE w.course_id = c.id AND w.status = 'waitlisted'))
        THEN 'accepted' ELSE 'waitlisted' END,
      ?
    FROM courses c
    WHERE c.id = ? AND c.active = 1 AND c.price = ?
  `).bind(
    // created_at 一律寫 ISO 8601 UTC（帶 Z），不用資料表預設的 datetime('now')（ZER-1690）
    id, name, email, phone, participants, participants,
    participants, new Date().toISOString(), body.course_id, body.expected_price,
  ).run()
  if (!result.meta.changes) {
    const latest = await c.env.DB.prepare(
      'SELECT price, active FROM courses WHERE id = ?'
    ).bind(body.course_id).first<{ price: number; active: number }>()
    if (latest?.active === 1 && latest.price !== body.expected_price) {
      return c.json({
        error: '課程價格已變更，請確認新價格後重新送出',
        code: 'PRICE_CHANGED',
        current_price: latest.price,
      }, 409)
    }
    return c.json({ error: '課程不存在或已關閉' }, 409)
  }

  const saved = await c.env.DB.prepare('SELECT status FROM registrations WHERE id = ?')
    .bind(id).first<{ status: string }>()
  const status = saved?.status === 'waitlisted' ? 'waitlisted' : 'accepted'
  // 確認信在回應後寄；寄不出去不影響報名
  await afterResponse(c, sendConfirmation(c.env, id))
  return c.json({ id, total_fee: totalFee, status, message: status === 'waitlisted' ? '已列入候補' : '報名成功' }, 201)
})
