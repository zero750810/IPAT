import { Hono } from 'hono'
import type { Env } from '../index'
import { contentImages, htmlToText } from '../lib/article-text'
import { deleteImageIfUnused } from '../lib/images'
import { cleanRequiredText } from '../lib/validate'

// 後台文章管理。掛在 adminRoutes 的登入驗證之後，不要單獨掛到公開路徑
export const adminArticlesRoutes = new Hono<Env>()

type ArticleRow = {
  id: string; title: string; category: string; author: string; content: string; image_url: string
  published: number; published_at: string | null; created_at: string; updated_at: string
}
type ArticleInput = {
  title?: unknown; category?: unknown; author?: unknown; content?: unknown; image_url?: unknown
  published?: unknown; base_updated_at?: unknown; id?: unknown
}
type ArticleFields = Pick<ArticleRow, 'title' | 'category' | 'author' | 'content' | 'image_url' | 'published'>

const MAX_CONTENT_LENGTH = 200_000
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const CONFLICT = { error: '這篇文章在別的地方改過了，還沒存進去', code: 'ARTICLE_CONFLICT' }

// 沒給的欄位沿用原值；不合格回錯誤訊息
function readFields(body: ArticleInput, existing?: ArticleRow): ArticleFields | string {
  const text = (value: unknown, old = '') => (typeof value === 'string' ? value.trim() : old)
  const title = body.title === undefined && existing ? existing.title : cleanRequiredText(body.title)
  if (!title) return '標題為必填'
  if (title.length > 200) return '標題最多 200 字'
  const category = text(body.category, existing?.category)
  if (category.length > 20) return '分類最多 20 字'
  const author = text(body.author, existing?.author)
  if (author.length > 50) return '作者最多 50 字'
  const content = text(body.content, existing?.content)
  if (content.length > MAX_CONTENT_LENGTH) return '內文太長，請分成幾篇'
  const image_url = text(body.image_url, existing?.image_url)
  const published = typeof body.published === 'boolean' ? Number(body.published) : existing?.published ?? 0
  if (published && !htmlToText(content) && !contentImages(content).length) return '內文是空的，不能上架'
  return { title, category, author, content, image_url, published }
}

const findArticle = (db: D1Database, id: string) =>
  db.prepare('SELECT * FROM articles WHERE id = ?').bind(id).first<ArticleRow>()

adminArticlesRoutes.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, title, category, author, published, published_at, created_at, updated_at
     FROM articles ORDER BY updated_at DESC, id`
  ).all()
  return c.json(results)
})

adminArticlesRoutes.get('/:id', async (c) => {
  const row = await findArticle(c.env.DB, c.req.param('id'))
  return row ? c.json(row) : c.json({ error: '找不到這篇文章' }, 404)
})

// 編號由前端給：存檔後沒收到回應再送一次，不會變成兩篇
adminArticlesRoutes.post('/', async (c) => {
  const body = await c.req.json<ArticleInput>()
  if (typeof body.id !== 'string' || !UUID.test(body.id)) return c.json({ error: '資料格式錯誤' }, 400)
  const id = body.id
  const fields = readFields(body)
  if (typeof fields === 'string') return c.json({ error: fields }, 400)

  const now = new Date().toISOString()
  const result = await c.env.DB.prepare(
    `INSERT INTO articles (id, title, category, author, content, image_url, published, published_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`
  ).bind(
    id, fields.title, fields.category, fields.author, fields.content, fields.image_url,
    fields.published, fields.published ? now : null, now, now,
  ).run()
  if (!result.meta.changes) return c.json(CONFLICT, 409)
  return c.json(await findArticle(c.env.DB, id), 201)
})

// base_updated_at：開始編輯時那一版的 updated_at。對不上代表別人先存過，回 409，不蓋掉
adminArticlesRoutes.put('/:id', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json<ArticleInput>()
  if (typeof body.base_updated_at !== 'string') return c.json({ error: '資料格式錯誤' }, 400)
  const existing = await findArticle(c.env.DB, id)
  if (!existing) return c.json({ error: '找不到這篇文章' }, 404)
  const fields = readFields(body, existing)
  if (typeof fields === 'string') return c.json({ error: fields }, 400)

  // 同一毫秒內連存兩次也要換新的版本值
  const now = new Date(Math.max(Date.now(), Date.parse(existing.updated_at) + 1)).toISOString()
  const result = await c.env.DB.prepare(
    `UPDATE articles SET title = ?, category = ?, author = ?, content = ?, image_url = ?, published = ?,
       published_at = CASE WHEN ? = 1 THEN COALESCE(published_at, ?) ELSE published_at END, updated_at = ?
     WHERE id = ? AND updated_at = ?`
  ).bind(
    fields.title, fields.category, fields.author, fields.content, fields.image_url, fields.published,
    fields.published, now, now, id, body.base_updated_at,
  ).run()
  if (!result.meta.changes) return c.json(CONFLICT, 409)
  // 換掉的圖不在這裡刪：按復原、用暫存蓋回去時還會用到。刪文章時才清
  return c.json(await findArticle(c.env.DB, id))
})

adminArticlesRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id')
  const existing = await findArticle(c.env.DB, id)
  await c.env.DB.prepare('DELETE FROM articles WHERE id = ?').bind(id).run()
  if (existing) {
    for (const url of [existing.image_url, ...contentImages(existing.content)]) await deleteImageIfUnused(c.env, url)
  }
  return c.json({ message: '刪除成功' })
})
