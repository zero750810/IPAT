import { Hono } from 'hono'
import { newsRoutes } from './routes/news'
import { coursesRoutes } from './routes/courses'
import { membersRoutes } from './routes/members'
import { photoAlbumsRoutes } from './routes/photo-albums'
import { registrationsRoutes } from './routes/registrations'
import { adminRoutes } from './routes/admin'
import { imagesRoutes } from './routes/images'
import { sendDueReminders } from './lib/notify'
import { registrationGuard } from './middleware/registration-guard'

export type Env = {
  Bindings: {
    DB: D1Database
    IMAGES: R2Bucket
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
  }
}

export const app = new Hono<Env>()

// Public API
app.route('/api/news', newsRoutes)
app.route('/api/courses', coursesRoutes)
app.route('/api/members', membersRoutes)
app.route('/api/photo-albums', photoAlbumsRoutes)
app.use('/api/registrations', registrationGuard)
app.route('/api/registrations', registrationsRoutes)

// Images (R2)
app.route('/images', imagesRoutes)

// Admin API
app.route('/api/admin', adminRoutes)

// Health check
app.get('/api/health', (c) => c.json({ status: 'ok' }))

// 每天 UTC 01:00（台灣 09:00）由 Cron Trigger 呼叫，與後台「寄提醒信」按鈕是同一份邏輯
async function scheduled(_controller: ScheduledController, env: Env['Bindings'], ctx: ExecutionContext) {
  ctx.waitUntil(
    sendDueReminders(env)
      .then((r) => console.log('提醒信排程完成', JSON.stringify(r)))
      .catch((e) => console.error('提醒信排程失敗', e)),
  )
}

export default { fetch: app.fetch, scheduled }
