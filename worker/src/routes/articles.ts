import { Hono } from 'hono'
import type { Env } from '../index'
import { excerpt } from '../lib/article-text'

export const articlesRoutes = new Hono<Env>()

export type PublicArticle = {
  id: string; title: string; category: string; author: string
  content: string; image_url: string; published_at: string
}

// 訪客只看得到上架中的文章；草稿、已下架、不存在一律當作找不到
export function getPublishedArticle(db: D1Database, id: string) {
  return db.prepare(
    `SELECT id, title, category, author, content, image_url, published_at
     FROM articles WHERE id = ? AND published = 1`
  ).bind(id).first<PublicArticle>()
}

// 列表只給摘要，不送整篇內文
articlesRoutes.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, title, category, author, substr(content, 1, 3000) AS content, image_url, published_at
     FROM articles WHERE published = 1 ORDER BY published_at DESC, id`
  ).all<PublicArticle>()
  return c.json(results.map(({ content, ...rest }) => ({ ...rest, excerpt: excerpt(content) })))
})

articlesRoutes.get('/:id', async (c) => {
  const article = await getPublishedArticle(c.env.DB, c.req.param('id'))
  if (!article) return c.json({ error: '找不到這篇文章' }, 404)
  return c.json(article)
})
