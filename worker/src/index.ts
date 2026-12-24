import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import * as Sentry from '@sentry/cloudflare'
import { newsRoutes } from './routes/news'
import { coursesRoutes } from './routes/courses'
import { membersRoutes } from './routes/members'
import { photoAlbumsRoutes } from './routes/photo-albums'
import { registrationsRoutes } from './routes/registrations'
import { adminRoutes } from './routes/admin'
import { imagesRoutes } from './routes/images'
import { articlesRoutes } from './routes/articles'
import { articlePage } from './routes/article-page'
import { registrationGuard } from './middleware/registration-guard'
import { sentryOptions } from './lib/monitoring'
import { runDailyReminders } from './lib/scheduled'

export type Env = {
  Bindings: {
    DB: D1Database
    IMAGES: R2Bucket
    ASSETS: Fetcher // 前端 build 輸出
    EMAIL: SendEmail
    JWT_SECRET: string
    // 舊站 Firebase 密碼雜湊參數：signerKey、saltSeparator 為機密（wrangler secret）
    FIREBASE_SCRYPT_SIGNER_KEY?: string
    FIREBASE_SCRYPT_SALT_SEPARATOR?: string
    FIREBASE_SCRYPT_ROUNDS?: string
    FIREBASE_SCRYPT_MEM_COST?: string
    // 公開報名防刷（ZER-1688）：Turnstile 金鑰（wrangler secret）、允許的網域（逗號分隔）、頻率限制
    TURNSTILE_SECRET?: string
    TURNSTILE_HOSTNAMES?: string
    REGISTRATION_LIMITER?: RateLimit
    // 後台登入限次（ZER-1694）
    LOGIN_LIMITER?: RateLimit
    // 監控（ZER-1692）：SENTRY_DSN、ENVIRONMENT 在 wrangler.toml [vars]；
    // KUMA_PUSH_TOKEN、MONITOR_TEST_KEY 是 wrangler secret
    ENVIRONMENT?: string
    SENTRY_DSN?: string
    CF_VERSION_METADATA?: { id?: string }
    KUMA_PUSH_TOKEN?: string
    MONITOR_TEST_KEY?: string
  }
}

export const app = new Hono<Env>()

// 錯誤處理（ZER-1699）：JSON 壞掉回 400，其他回 500；詳細錯誤只進 log 與監控，不回給外面
app.onError((err, c) => {
  const isBadJson = err instanceof SyntaxError || (err instanceof HTTPException && err.status === 400)
  if (isBadJson) return c.json({ error: '資料格式錯誤' }, 400)
  if (err instanceof HTTPException) return err.getResponse()
  console.error('未處理的錯誤', err)
  Sentry.captureException(err)
  return c.json({ error: '系統錯誤' }, 500)
})

// Public API
app.route('/api/news', newsRoutes)
app.route('/api/courses', coursesRoutes)
app.route('/api/members', membersRoutes)
app.route('/api/photo-albums', photoAlbumsRoutes)
app.route('/api/articles', articlesRoutes)
app.use('/api/registrations', registrationGuard)
app.route('/api/registrations', registrationsRoutes)

// 單篇文章頁：分享預覽
app.get('/articles/:id', articlePage)

// Images (R2)
app.route('/images', imagesRoutes)

// Admin API
app.route('/api/admin', adminRoutes)

// Health check：真的查一次 D1，錯誤細節不回給外面
app.get('/api/health', async (c) => {
  try {
    await c.env.DB.prepare('SELECT 1').first()
    return c.json({ ok: true })
  } catch (e) {
    console.error('健康檢查失敗', e)
    Sentry.captureException(e)
    return c.json({ ok: false }, 503)
  }
})

// 監控接線測試（ZER-1692）：帶對 x-monitor-test 才丟例外，讓 Bugsink 收到一筆；其餘一律 404
app.post('/api/_monitor-test', (c) => {
  const key = c.env.MONITOR_TEST_KEY
  if (!key || c.req.header('x-monitor-test') !== key) return c.notFound()
  throw new Error('monitor-test：監控接線測試')
})

// 每天 UTC 01:00（台灣 09:00）由 Cron Trigger 呼叫，與後台「寄提醒信」按鈕是同一份邏輯
async function scheduled(_controller: ScheduledController, env: Env['Bindings'], ctx: ExecutionContext) {
  ctx.waitUntil(runDailyReminders(env))
}

export default Sentry.withSentry((env: Env['Bindings']) => sentryOptions(env), { fetch: app.fetch, scheduled })
