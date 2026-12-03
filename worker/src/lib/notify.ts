import type { Context } from 'hono'
import * as Sentry from '@sentry/cloudflare'
import { taipeiDateKey, parseCourseTime } from '../../../shared/course-time'
import { waitlistPositionSql } from './capacity'
import { renderConfirmation, renderReminder, sendMail, type CourseInfo } from './mail'

type MailEnv = { DB: D1Database; EMAIL: SendEmail }

type Row = CourseInfo & {
  id: string; course_id: string; name: string; email: string
  participants: number; total_fee: number; status: string; waitlist_pos: number | null
}

const SELECT = `
  SELECT r.id, r.course_id, r.name, r.email, r.participants, r.total_fee, r.status,
    ${waitlistPositionSql('r')} AS waitlist_pos,
    c.title, c.start_date, c.end_date, c.location
  FROM registrations r JOIN courses c ON c.id = r.course_id`

export type ConfirmResult = { ok: true } | { ok: false; reason: 'not_found' | 'no_email' | 'send_failed' }

// 寄確認信；寄出成功才寫寄出時間。永遠不丟錯（報名不能被寄信拖累）。
export async function sendConfirmation(env: MailEnv, registrationId: string): Promise<ConfirmResult> {
  try {
    const r = await env.DB.prepare(`${SELECT} WHERE r.id = ?`).bind(registrationId).first<Row>()
    if (!r) return { ok: false, reason: 'not_found' }
    const to = (r.email ?? '').trim()
    if (!to) return { ok: false, reason: 'no_email' }
    await sendMail(env, to, renderConfirmation(r, r))
    await env.DB.prepare('UPDATE registrations SET confirmation_sent_at = ? WHERE id = ?')
      .bind(new Date().toISOString(), registrationId).run()
    return { ok: true }
  } catch (e) {
    console.error('確認信寄出失敗', registrationId, e)
    Sentry.captureException(e)
    return { ok: false, reason: 'send_failed' }
  }
}

export type ReminderSummary = { sent: number; failed: number; skipped: number }

// 提醒信：開課日在「今天到 2 天後」之間（台灣日期、含頭尾）、還沒開課、還沒寄過。
// 按鈕與排程都只呼叫這一個函式。
export async function sendDueReminders(env: MailEnv, now: number = Date.now()): Promise<ReminderSummary> {
  const summary: ReminderSummary = { sent: 0, failed: 0, skipped: 0 }
  const today = taipeiDateKey(now)
  const last = taipeiDateKey(now + 2 * 86_400_000)

  const { results } = await env.DB.prepare(`${SELECT}
    WHERE c.active = 1 AND r.reminder_sent_at IS NULL AND TRIM(COALESCE(r.email, '')) <> ''
    ORDER BY r.created_at, r.rowid`).all<Row>()

  const groups = new Map<string, Row[]>()
  for (const r of results) {
    const start = parseCourseTime(r.start_date)
    if (start === null || start <= now) continue
    const day = taipeiDateKey(start)
    if (day < today || day > last) continue
    const key = `${r.course_id}\n${r.email.trim().toLowerCase()}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }

  for (const rows of groups.values()) {
    // 先認領：同一組在一個 batch（單一交易）內逐筆標記，只有一個執行者能全部成功。
    const stamp = new Date(now).toISOString()
    const claim = await env.DB.batch(rows.map((r) =>
      env.DB.prepare('UPDATE registrations SET reminder_sent_at = ? WHERE id = ? AND reminder_sent_at IS NULL')
        .bind(stamp, r.id)))
    const claimed = rows.filter((_, i) => claim[i].meta.changes === 1)
    const release = () => env.DB.batch(claimed.map((r) =>
      env.DB.prepare('UPDATE registrations SET reminder_sent_at = NULL WHERE id = ?').bind(r.id)))
    if (claimed.length !== rows.length) {
      // 被別的執行者先認領了一部分：還回來，交給下一輪
      if (claimed.length) await release()
      summary.skipped++
      continue
    }
    try {
      await sendMail(env, rows[0].email.trim(), renderReminder(rows[0].name, rows, rows[0]))
      summary.sent++
    } catch (e) {
      console.error('提醒信寄出失敗', rows[0].course_id, e)
      Sentry.captureException(e)
      await release().catch((err) => console.error('還原提醒信認領失敗', err))
      summary.failed++
    }
  }
  return summary
}

// 回應送出後再做；測試用 app.request 沒有 executionCtx 時直接等它做完。錯誤只記 log。
export async function afterResponse(c: Context, task: Promise<unknown>): Promise<void> {
  const safe = task.catch((e) => console.error('背景工作失敗', e))
  try {
    c.executionCtx.waitUntil(safe)
  } catch {
    await safe
  }
}
