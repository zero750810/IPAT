import { Hono } from 'hono'
import type { Env } from '../index'
import { acceptedCountSql, waitlistedCountSql } from '../lib/capacity'

export const coursesRoutes = new Hono<Env>()

// 取得所有課程
coursesRoutes.get('/', async (c) => {
  const activeOnly = c.req.query('active')
  let query = `SELECT c.*, ${acceptedCountSql('c')} AS accepted_count, ${waitlistedCountSql('c')} AS waitlisted_count FROM courses c`
  if (activeOnly === 'true') {
    query += ' WHERE c.active = 1'
  }
  query += ' ORDER BY c.updated_at DESC'

  const { results } = await c.env.DB.prepare(query).all()
  return c.json(results)
})

// 取得單一課程
coursesRoutes.get('/:id', async (c) => {
  const id = c.req.param('id')
  const result = await c.env.DB.prepare(
    `SELECT c.*, ${acceptedCountSql('c')} AS accepted_count, ${waitlistedCountSql('c')} AS waitlisted_count FROM courses c WHERE c.id = ?`
  ).bind(id).first()

  if (!result) return c.json({ error: '找不到此課程' }, 404)
  return c.json(result)
})
