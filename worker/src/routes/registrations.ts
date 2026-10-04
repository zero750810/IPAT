import { Hono } from 'hono'
import type { Env } from '../index'

export const registrationsRoutes = new Hono<Env>()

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

  // 檢查課程是否存在且開放
  const course = await c.env.DB.prepare(
    'SELECT id, capacity, price FROM courses WHERE id = ? AND active = 1'
  ).bind(body.course_id).first<{ id: string; capacity: number; price: number }>()

  if (!course) {
    return c.json({ error: '課程不存在或已關閉' }, 404)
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

  const id = crypto.randomUUID()
  const result = await c.env.DB.prepare(`
    INSERT INTO registrations (id, course_id, name, email, phone, participants, total_fee)
    SELECT ?, c.id, ?, ?, ?, ?, c.price * ?
    FROM courses c
    WHERE c.id = ? AND c.active = 1 AND c.price = ?
      AND (c.capacity <= 0 OR
        COALESCE((SELECT SUM(r.participants) FROM registrations r WHERE r.course_id = c.id), 0) + ? <= c.capacity)
  `).bind(
    id, body.name.trim(), body.email || '', body.phone || '', participants, participants,
    body.course_id, body.expected_price, participants,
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
    return c.json({ error: '課程已額滿或已關閉' }, 409)
  }

  return c.json({ id, total_fee: totalFee, message: '報名成功' }, 201)
})
