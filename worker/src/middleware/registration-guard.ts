import type { MiddlewareHandler } from 'hono'
import type { Env } from '../index'
import { REGISTER_ACTION, verifyTurnstile } from '../lib/turnstile'

// 公開報名的防刷關卡（ZER-1688），掛在 /api/registrations 的 POST 前面：
// 1. 同一個 IP 短時間送太多次 → 429（Workers Rate Limiting，設定見 wrangler.toml）
// 2. 沒通過 Turnstile 真人驗證 → 403
// 驗證碼放在 X-Turnstile-Token 標頭，報名內容的格式檢查仍在報名路由裡。
export const registrationGuard: MiddlewareHandler<Env> = async (c, next) => {
  if (c.req.method !== 'POST') return next()

  const ip = c.req.header('CF-Connecting-IP')
  const limiter = c.env.REGISTRATION_LIMITER
  if (limiter) {
    const { success } = await limiter.limit({ key: ip ?? 'unknown' })
    if (!success) {
      return c.json({ error: '送出太頻繁，請稍等一分鐘再試', code: 'RATE_LIMITED' }, 429)
    }
  }

  const ok = await verifyTurnstile(c.env, c.req.header('X-Turnstile-Token'), ip, REGISTER_ACTION)
  if (!ok) {
    return c.json({ error: '真人驗證沒有通過，請重新驗證後再送出', code: 'TURNSTILE_FAILED' }, 403)
  }
  return next()
}
