import { Hono } from 'hono'
import type { Env } from '../index'
import { adminArticlesRoutes } from './admin-articles'
import { acceptedCountSql } from '../lib/capacity'
import { authMiddleware, issueAdminToken } from '../middleware/auth'
import { authenticateAdmin, normalizeLoginName } from '../lib/admin-auth'
import { hashPassword } from '../lib/password'
import { sendConfirmation, sendDueReminders } from '../lib/notify'
import { deleteImageIfUnused, sniffImageType } from '../lib/images'
import { stripMetadata } from '../lib/image-metadata'
import { cleanRequiredText, isOptionalNonNegativeInt, NUMBER_ERROR } from '../lib/validate'
import { isEndBeforeStart } from '../../../shared/course-time'
import { EMAIL_PATTERN, PHONE_PATTERN, MAX_NAME_LENGTH, NAME_TOO_LONG, EMAIL_INVALID, PHONE_INVALID } from '../lib/contact'

export const adminRoutes = new Hono<Env>()

const MIN_PASSWORD_LENGTH = 8 // 與 scripts/admin/set-password.ts 相同

// urls 欄位存成 JSON 字串；前端編輯時會把原本的字串原樣送回，不能再包一層
function encodeList(value: string[] | string | undefined): string {
  if (Array.isArray(value)) return JSON.stringify(value)
  return typeof value === 'string' && value ? value : '[]'
}

// 登入
adminRoutes.post('/login', async (c) => {
  // 登入限次（ZER-1694）：同一個 IP 每 60 秒最多 5 次
  const limiter = c.env.LOGIN_LIMITER
  if (limiter) {
    const { success } = await limiter.limit({ key: c.req.header('CF-Connecting-IP') ?? 'unknown' })
    if (!success) return c.json({ error: '嘗試太多次，請一分鐘後再試' }, 429)
  }

  const body = await c.req.json<{ username?: string; password?: string }>().catch(() => ({}) as { username?: string; password?: string })

  const result = await authenticateAdmin(c.env, body.username, body.password)
  if (!result.ok) {
    if (result.reason === 'misconfigured') return c.json({ error: '後台密碼尚未安全設定' }, 503)
    return c.json({ error: '帳號或密碼錯誤' }, 401)
  }

  if (!c.env.JWT_SECRET || c.env.JWT_SECRET === 'change-me-in-production' || c.env.JWT_SECRET.trim().length < 32) {
    return c.json({ error: '後台金鑰尚未安全設定' }, 503)
  }
  const token = await issueAdminToken(c.env, result.loginName)
  return c.json({ token })
})

// 以下所有路由需要驗證
adminRoutes.use('/*', authMiddleware)

// 變更自己的密碼（ZER-1694）：舊密碼驗證過才改
adminRoutes.post('/password', async (c) => {
  const body = await c.req.json<{ current_password?: unknown; new_password?: unknown }>()
    .catch(() => ({}) as { current_password?: unknown; new_password?: unknown })
  const loginName = normalizeLoginName((c.get('user' as never) as { username?: unknown } | undefined)?.username)
  if (!loginName) return c.json({ error: '未授權' }, 401)

  if (typeof body.new_password !== 'string' || body.new_password.length < MIN_PASSWORD_LENGTH) {
    return c.json({ error: `新密碼至少 ${MIN_PASSWORD_LENGTH} 字元` }, 400)
  }
  const check = await authenticateAdmin(c.env, loginName, body.current_password)
  if (!check.ok) {
    if (check.reason === 'misconfigured') return c.json({ error: '後台密碼尚未安全設定' }, 503)
    return c.json({ error: '目前的密碼不對' }, 400)
  }

  await c.env.DB.prepare(
    `UPDATE admins SET password_hash = ?, hash_type = 'pbkdf2', firebase_salt = NULL WHERE email = ?`
  ).bind(await hashPassword(body.new_password), loginName).run()
  // 舊登入全部失效，給目前這台一個新的
  return c.json({ message: '密碼已變更', token: await issueAdminToken(c.env, loginName) })
})

// ===== 最新消息 CRUD =====
adminRoutes.get('/news', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM news ORDER BY updated_at DESC'
  ).all()
  return c.json(results)
})

adminRoutes.post('/news', async (c) => {
  const body = await c.req.json<{ title: string; content?: string; urls?: string[] | string; image_url?: string }>()
  const title = cleanRequiredText(body.title)
  if (!title) return c.json({ error: '標題為必填' }, 400)

  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  await c.env.DB.prepare(
    'INSERT INTO news (id, title, content, urls, image_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(id, title, body.content || '', encodeList(body.urls), body.image_url || '', now, now).run()

  return c.json({ id }, 201)
})

adminRoutes.put('/news/:id', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json<{ title?: string; content?: string; urls?: string[] | string; image_url?: string }>()
  const now = new Date().toISOString()

  const existing = await c.env.DB.prepare('SELECT * FROM news WHERE id = ?').bind(id).first()
  if (!existing) return c.json({ error: '找不到此消息' }, 404)
  const title = body.title === undefined ? (existing.title as string) : cleanRequiredText(body.title)
  if (!title) return c.json({ error: '標題為必填' }, 400)

  const imageUrl = body.image_url ?? existing.image_url
  await c.env.DB.prepare(
    'UPDATE news SET title = ?, content = ?, urls = ?, image_url = ?, updated_at = ? WHERE id = ?'
  ).bind(
    title,
    body.content ?? existing.content,
    body.urls !== undefined ? encodeList(body.urls) : (existing.urls as string),
    imageUrl,
    now,
    id
  ).run()
  if (imageUrl !== existing.image_url) await deleteImageIfUnused(c.env, existing.image_url)

  return c.json({ message: '更新成功' })
})

adminRoutes.delete('/news/:id', async (c) => {
  const id = c.req.param('id')
  const existing = await c.env.DB.prepare('SELECT image_url FROM news WHERE id = ?').bind(id).first<{ image_url: string }>()
  await c.env.DB.prepare('DELETE FROM news WHERE id = ?').bind(id).run()
  await deleteImageIfUnused(c.env, existing?.image_url)
  return c.json({ message: '刪除成功' })
})

// ===== 文章 =====
adminRoutes.route('/articles', adminArticlesRoutes)

// ===== 課程 CRUD =====
const END_BEFORE_START = '結束時間不可早於開始時間'

adminRoutes.get('/courses', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT c.*, ${acceptedCountSql('c')} AS accepted_count FROM courses c ORDER BY c.updated_at DESC`
  ).all()
  return c.json(results)
})

adminRoutes.post('/courses', async (c) => {
  const body = await c.req.json<{
    title: string; teacher?: string; location?: string; price?: number
    start_date?: string; end_date?: string; capacity?: number
    active?: boolean; description?: string; urls?: string[] | string; image_url?: string
  }>()
  const title = cleanRequiredText(body.title)
  if (!title) return c.json({ error: '標題為必填' }, 400)
  if (!isOptionalNonNegativeInt(body.price) || !isOptionalNonNegativeInt(body.capacity)) {
    return c.json({ error: NUMBER_ERROR }, 400)
  }
  if (isEndBeforeStart(body.start_date, body.end_date)) return c.json({ error: END_BEFORE_START }, 400)

  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  await c.env.DB.prepare(
    `INSERT INTO courses (id, title, teacher, location, price, start_date, end_date, capacity, active, description, urls, image_url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id, title, body.teacher || '', body.location || '', body.price || 0,
    body.start_date || '', body.end_date || '', body.capacity || 0,
    body.active === undefined || body.active ? 1 : 0, body.description || '', encodeList(body.urls), body.image_url || '',
    now, now
  ).run()

  return c.json({ id }, 201)
})

adminRoutes.put('/courses/:id', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json<{
    title?: string; teacher?: string; location?: string; price?: number
    start_date?: string; end_date?: string; capacity?: number
    active?: boolean; description?: string; urls?: string[] | string; image_url?: string
  }>()
  const now = new Date().toISOString()

  const existing = await c.env.DB.prepare('SELECT * FROM courses WHERE id = ?').bind(id).first()
  if (!existing) return c.json({ error: '找不到此課程' }, 404)
  const imageUrl = body.image_url ?? existing.image_url
  const title = body.title === undefined ? (existing.title as string) : cleanRequiredText(body.title)
  if (!title) return c.json({ error: '標題為必填' }, 400)
  if (!isOptionalNonNegativeInt(body.price) || !isOptionalNonNegativeInt(body.capacity)) {
    return c.json({ error: NUMBER_ERROR }, 400)
  }
  if (isEndBeforeStart(
    body.start_date ?? (existing.start_date as string),
    body.end_date ?? (existing.end_date as string),
  )) return c.json({ error: END_BEFORE_START }, 400)

  await c.env.DB.prepare(
    `UPDATE courses SET title = ?, teacher = ?, location = ?, price = ?, start_date = ?, end_date = ?,
     capacity = ?, active = ?, description = ?, urls = ?, image_url = ?, updated_at = ? WHERE id = ?`
  ).bind(
    title,
    body.teacher ?? existing.teacher,
    body.location ?? existing.location,
    body.price ?? existing.price,
    body.start_date ?? existing.start_date,
    body.end_date ?? existing.end_date,
    body.capacity ?? existing.capacity,
    body.active !== undefined ? (body.active ? 1 : 0) : existing.active,
    body.description ?? existing.description,
    body.urls !== undefined ? encodeList(body.urls) : (existing.urls as string),
    imageUrl,
    now, id
  ).run()
  if (imageUrl !== existing.image_url) await deleteImageIfUnused(c.env, existing.image_url)

  return c.json({ message: '更新成功' })
})

adminRoutes.delete('/courses/:id', async (c) => {
  const id = c.req.param('id')
  // 有報名資料的課不能刪（ZER-1693），避免報名紀錄變成找不到課程
  const used = await c.env.DB.prepare('SELECT 1 AS used FROM registrations WHERE course_id = ? LIMIT 1').bind(id).first()
  if (used) return c.json({ error: '這門課已有報名資料，不能刪除，請改用「停用」' }, 409)
  const existing = await c.env.DB.prepare('SELECT image_url FROM courses WHERE id = ?').bind(id).first<{ image_url: string }>()
  await c.env.DB.prepare('DELETE FROM courses WHERE id = ?').bind(id).run()
  await deleteImageIfUnused(c.env, existing?.image_url)
  return c.json({ message: '刪除成功' })
})

// ===== 成員 CRUD =====
adminRoutes.get('/members', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM members ORDER BY sort_order ASC, updated_at DESC'
  ).all()
  return c.json(results)
})

adminRoutes.post('/members', async (c) => {
  const body = await c.req.json<{
    name: string; introduction?: string; tags?: string[]; urls?: string[] | string
    image_url?: string; sort_order?: number
  }>()
  const name = cleanRequiredText(body.name)
  if (!name) return c.json({ error: '姓名為必填' }, 400)

  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  await c.env.DB.prepare(
    'INSERT INTO members (id, name, introduction, tags, urls, image_url, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(
    id, name, body.introduction || '', JSON.stringify(body.tags || []),
    encodeList(body.urls), body.image_url || '', body.sort_order || 0, now, now
  ).run()

  return c.json({ id }, 201)
})

adminRoutes.put('/members/:id', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json<{
    name?: string; introduction?: string; tags?: string[]; urls?: string[] | string
    image_url?: string; sort_order?: number
  }>()
  const now = new Date().toISOString()

  const existing = await c.env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first()
  if (!existing) return c.json({ error: '找不到此成員' }, 404)
  const name = body.name === undefined ? (existing.name as string) : cleanRequiredText(body.name)
  if (!name) return c.json({ error: '姓名為必填' }, 400)

  const imageUrl = body.image_url ?? existing.image_url
  await c.env.DB.prepare(
    'UPDATE members SET name = ?, introduction = ?, tags = ?, urls = ?, image_url = ?, sort_order = ?, updated_at = ? WHERE id = ?'
  ).bind(
    name,
    body.introduction ?? existing.introduction,
    body.tags ? JSON.stringify(body.tags) : (existing.tags as string),
    body.urls !== undefined ? encodeList(body.urls) : (existing.urls as string),
    imageUrl,
    body.sort_order ?? existing.sort_order,
    now, id
  ).run()
  if (imageUrl !== existing.image_url) await deleteImageIfUnused(c.env, existing.image_url)

  return c.json({ message: '更新成功' })
})

adminRoutes.delete('/members/:id', async (c) => {
  const id = c.req.param('id')
  const existing = await c.env.DB.prepare('SELECT image_url FROM members WHERE id = ?').bind(id).first<{ image_url: string }>()
  await c.env.DB.prepare('DELETE FROM members WHERE id = ?').bind(id).run()
  await deleteImageIfUnused(c.env, existing?.image_url)
  return c.json({ message: '刪除成功' })
})

// ===== 活動花絮 CRUD =====
adminRoutes.get('/photo-albums', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM photo_albums ORDER BY updated_at DESC'
  ).all()
  return c.json(results)
})

adminRoutes.post('/photo-albums', async (c) => {
  const body = await c.req.json<{ title: string; url?: string; image_url?: string }>()
  const title = cleanRequiredText(body.title)
  if (!title) return c.json({ error: '標題為必填' }, 400)

  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  await c.env.DB.prepare(
    'INSERT INTO photo_albums (id, title, url, image_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(id, title, body.url || '', body.image_url || '', now, now).run()

  return c.json({ id }, 201)
})

adminRoutes.put('/photo-albums/:id', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json<{ title?: string; url?: string; image_url?: string }>()
  const now = new Date().toISOString()

  const existing = await c.env.DB.prepare('SELECT * FROM photo_albums WHERE id = ?').bind(id).first()
  if (!existing) return c.json({ error: '找不到此相簿' }, 404)
  const title = body.title === undefined ? (existing.title as string) : cleanRequiredText(body.title)
  if (!title) return c.json({ error: '標題為必填' }, 400)

  const imageUrl = body.image_url ?? existing.image_url
  await c.env.DB.prepare(
    'UPDATE photo_albums SET title = ?, url = ?, image_url = ?, updated_at = ? WHERE id = ?'
  ).bind(
    title,
    body.url ?? existing.url,
    imageUrl,
    now, id
  ).run()
  if (imageUrl !== existing.image_url) await deleteImageIfUnused(c.env, existing.image_url)

  return c.json({ message: '更新成功' })
})

adminRoutes.delete('/photo-albums/:id', async (c) => {
  const id = c.req.param('id')
  const existing = await c.env.DB.prepare('SELECT image_url FROM photo_albums WHERE id = ?').bind(id).first<{ image_url: string }>()
  await c.env.DB.prepare('DELETE FROM photo_albums WHERE id = ?').bind(id).run()
  await deleteImageIfUnused(c.env, existing?.image_url)
  return c.json({ message: '刪除成功' })
})

// ===== 報名管理 =====
adminRoutes.get('/registrations', async (c) => {
  const courseId = c.req.query('course_id')
  let query = `
    SELECT r.*, c.title as course_title
    FROM registrations r
    LEFT JOIN courses c ON r.course_id = c.id
  `
  if (courseId) {
    query += ' WHERE r.course_id = ?'
    const { results } = await c.env.DB.prepare(query + ' ORDER BY r.created_at DESC').bind(courseId).all()
    return c.json(results)
  }

  const { results } = await c.env.DB.prepare(query + ' ORDER BY r.created_at DESC').all()
  return c.json(results)
})

adminRoutes.put('/registrations/:id/status', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json<{ checked_in?: unknown; paid?: unknown; status?: unknown }>().catch(() => null)
  if (!body || typeof body !== 'object') return c.json({ error: '請提供狀態' }, 400)
  const { checked_in, paid, status } = body
  if ((checked_in !== undefined && typeof checked_in !== 'boolean') ||
      (paid !== undefined && typeof paid !== 'boolean') ||
      (checked_in === undefined && paid === undefined && status === undefined)) {
    return c.json({ error: '報到與匯款必須為是或否' }, 400)
  }
  if (status !== undefined && status !== 'accepted' && status !== 'waitlisted') {
    return c.json({ error: '狀態必須為正取或候補' }, 400)
  }

  const existing = await c.env.DB.prepare('SELECT checked_in, paid, status, course_id FROM registrations WHERE id = ?')
    .bind(id).first<{ checked_in: number; paid: number; status: string; course_id: string }>()
  if (!existing) return c.json({ error: '找不到此報名' }, 404)

  const nextCheckedIn = checked_in === undefined ? existing.checked_in : (checked_in ? 1 : 0)
  const nextPaid = paid === undefined ? existing.paid : (paid ? 1 : 0)
  const nextStatus = status === undefined ? existing.status : status
  // 改正取時不擋名額（由工作人員決定），回應帶目前人數讓前端提示超額
  await c.env.DB.prepare('UPDATE registrations SET checked_in = ?, paid = ?, status = ? WHERE id = ?')
    .bind(nextCheckedIn, nextPaid, nextStatus, id).run()

  const course = await c.env.DB.prepare(
    `SELECT c.capacity, ${acceptedCountSql('c')} AS accepted_count FROM courses c WHERE c.id = ?`
  ).bind(existing.course_id).first<{ capacity: number; accepted_count: number }>()

  return c.json({
    checked_in: nextCheckedIn, paid: nextPaid, status: nextStatus,
    accepted_count: course?.accepted_count ?? 0, capacity: course?.capacity ?? 0,
  })
})

// 改報名者的聯絡資料：只動姓名、電話、Email，格式檢查與公開報名同一套
adminRoutes.put('/registrations/:id/contact', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json<{ name?: unknown; email?: unknown; phone?: unknown }>().catch(() => null)
  if (!body || typeof body !== 'object') return c.json({ error: '請提供聯絡資料' }, 400)

  if (typeof body.name !== 'string' || !body.name.trim()) return c.json({ error: '姓名為必填' }, 400)
  const name = body.name.trim()
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  if (name.length > MAX_NAME_LENGTH) return c.json({ error: NAME_TOO_LONG }, 400)
  if (email && !EMAIL_PATTERN.test(email)) return c.json({ error: EMAIL_INVALID }, 400)
  if (phone && !PHONE_PATTERN.test(phone)) return c.json({ error: PHONE_INVALID }, 400)

  const result = await c.env.DB.prepare('UPDATE registrations SET name = ?, email = ?, phone = ? WHERE id = ?')
    .bind(name, email, phone, id).run()
  if (!result.meta.changes) return c.json({ error: '找不到此報名' }, 404)
  return c.json({ name, email, phone })
})

adminRoutes.delete('/registrations/:id', async (c) => {
  const id = c.req.param('id')
  await c.env.DB.prepare('DELETE FROM registrations WHERE id = ?').bind(id).run()
  return c.json({ message: '刪除成功' })
})

// 重寄確認信：不論寄過沒都再寄一次
adminRoutes.post('/registrations/:id/resend-confirmation', async (c) => {
  const result = await sendConfirmation(c.env, c.req.param('id'))
  if (result.ok) return c.json({ message: '已寄出' })
  if (result.reason === 'not_found') return c.json({ error: '找不到此報名' }, 404)
  if (result.reason === 'no_email') return c.json({ error: '這筆報名沒有填 Email' }, 400)
  return c.json({ error: '寄信失敗，請稍後再試' }, 502)
})

// 寄提醒信：與每日排程同一份邏輯，已寄過的不會再寄
adminRoutes.post('/reminders/send', async (c) => {
  return c.json(await sendDueReminders(c.env))
})

// ===== 圖片上傳 (R2) =====
// 每次上傳都產生新 key，網址跟著變，所以公開讀取可以放心長快取。
const UPLOAD_CATEGORIES = ['member', 'news', 'course', 'photo-album', 'article']
const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

adminRoutes.post('/upload/:category', async (c) => {
  const category = c.req.param('category')
  if (!UPLOAD_CATEGORIES.includes(category)) {
    return c.json({ error: '無效的分類' }, 400)
  }

  const formData = await c.req.formData().catch(() => null)
  const file = formData?.get('file') as unknown as File | string | null | undefined
  if (!file || typeof file === 'string') {
    return c.json({ error: '請提供檔案' }, 400)
  }

  const ext = IMAGE_TYPES[file.type]
  if (!ext) {
    return c.json({ error: '只接受 JPG、PNG、WebP、GIF 圖片' }, 415)
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return c.json({ error: '圖片不可超過 5MB' }, 413)
  }

  // 不信任瀏覽器給的 type，讀檔頭確認實際格式（ZER-1698）
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (sniffImageType(head) !== file.type) {
    return c.json({ error: '檔案內容不是有效的圖片，請換一張' }, 400)
  }

  // 手機照片常帶拍攝資訊，存檔前拿掉；拆不開的檔不收
  const data = stripMetadata(new Uint8Array(await file.arrayBuffer()), file.type)
  if (!data) return c.json({ error: '圖片檔不完整或格式特殊，請另存一份再上傳' }, 400)

  const key = `${category}/${crypto.randomUUID()}.${ext}`
  await c.env.IMAGES.put(key, data, {
    httpMetadata: { contentType: file.type },
  })

  return c.json({ url: `/images/${key}` }, 201)
})

// ===== Dashboard 統計 =====
adminRoutes.get('/stats', async (c) => {
  const [news, courses, members, registrations] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) as count FROM news').first<{ count: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as count FROM courses').first<{ count: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as count FROM members').first<{ count: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) as count FROM registrations').first<{ count: number }>(),
  ])

  return c.json({
    news: news?.count || 0,
    courses: courses?.count || 0,
    members: members?.count || 0,
    registrations: registrations?.count || 0,
  })
})
