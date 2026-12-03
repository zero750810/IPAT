import { BANK, CONTACT_EMAIL, MAIL_FROM_ADDRESS, ORG_NAME } from '../../../shared/association'
import { parseCourseTime, taipeiParts } from '../../../shared/course-time'

export type Mail = { subject: string; text: string; html: string }

export type CourseInfo = { title: string; start_date: string; end_date: string; location: string }

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

const fmt = (ms: number) => {
  const p = taipeiParts(ms)
  return `${p.y}/${p.m}/${p.d} ${p.hh}:${p.mm}`
}

// 台灣時間；無法解析就原樣顯示
export function formatCourseTime(c: CourseInfo): string {
  const s = parseCourseTime(c.start_date)
  if (s === null) return c.start_date || '另行通知'
  const e = parseCourseTime(c.end_date)
  if (e === null) return fmt(s)
  const sp = taipeiParts(s), ep = taipeiParts(e)
  const sameDay = sp.y === ep.y && sp.m === ep.m && sp.d === ep.d
  return sameDay ? `${fmt(s)} ~ ${ep.hh}:${ep.mm}` : `${fmt(s)} ~ ${fmt(e)}`
}

// 每行一段；text 直接串，html 逐行跳脫後包 <p>
function build(subject: string, lines: string[]): Mail {
  const html = lines.map((l) => (l === '' ? '' : `<p style="margin:0 0 6px">${escapeHtml(l)}</p>`)).map((p) => p || '<br>').join('\n')
  return { subject, text: lines.join('\n'), html: `<div style="font-size:15px;line-height:1.6">\n${html}\n</div>` }
}

const FOOTER = ['有問題直接回覆這封信。', '', ORG_NAME]

export function renderConfirmation(r: {
  name: string; participants: number; total_fee: number; status: string; waitlist_pos: number | null
}, course: CourseInfo): Mail {
  const waitlisted = r.status === 'waitlisted'
  const lines = [
    `親愛的 ${r.name} 您好，`,
    '',
    waitlisted ? `目前候補第 ${r.waitlist_pos ?? 1} 位，遞補時協會會再聯絡您。` : '您已報名成功。',
    '',
    `課程：${course.title}`,
    `時間：${formatCourseTime(course)}`,
    `地點：${course.location || '另行通知'}`,
    `人數：${r.participants} 人`,
    `金額：NT$ ${r.total_fee}`,
    `身分：${waitlisted ? '候補' : '正取'}`,
  ]
  if (!waitlisted && r.total_fee > 0) {
    lines.push(
      '', '請以 ATM 轉帳：',
      `戶名：${BANK.accountName}`, `銀行代號：${BANK.bankCode}`, `帳號：${BANK.accountNumber}`,
      `轉帳後請 Email 告知姓名與帳號後 5 碼：${CONTACT_EMAIL}`,
    )
  }
  lines.push('', ...FOOTER)
  return build(`報名成功：${course.title}`, lines)
}

export type ReminderReg = { participants: number; status: string; waitlist_pos: number | null }

// 同一個 Email 同一堂課的多筆報名合成一封
export function renderReminder(name: string, regs: ReminderReg[], course: CourseInfo): Mail {
  const total = regs.reduce((n, r) => n + r.participants, 0)
  const accepted = regs.filter((r) => r.status !== 'waitlisted').reduce((n, r) => n + r.participants, 0)
  const lines = [
    `親愛的 ${name} 您好，`,
    '',
    `您已報名「${course.title}」，共 ${total} 人。`,
    `上課時間：${formatCourseTime(course)}`,
    `上課地點：${course.location || '另行通知'}`,
  ]
  if (accepted > 0) lines.push(`目前為正取 ${accepted} 人`)
  for (const r of regs.filter((x) => x.status === 'waitlisted')) {
    lines.push(`目前為備取第 ${r.waitlist_pos ?? 1} 位（${r.participants} 人）`)
  }
  lines.push('', '請準時出席。', ...FOOTER)
  return build(`課程通知：${course.title}`, lines)
}

// 唯一呼叫 EMAIL binding 的地方。寄不出去會丟錯，由呼叫端決定怎麼處理。
export async function sendMail(env: { EMAIL: SendEmail }, to: string, mail: Mail): Promise<void> {
  await env.EMAIL.send({
    from: { email: MAIL_FROM_ADDRESS, name: ORG_NAME },
    to,
    replyTo: CONTACT_EMAIL,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  })
}
