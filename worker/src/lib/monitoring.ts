// 錯誤監控（Sentry SDK → 自架 Bugsink，ZER-1692）與每日排程心跳（Uptime Kuma）。
import type * as Sentry from '@sentry/cloudflare'

type MonitorEnv = {
  ENVIRONMENT?: string
  SENTRY_DSN?: string
  CF_VERSION_METADATA?: { id?: string }
  KUMA_PUSH_TOKEN?: string
}

const KUMA_BASE = 'https://kuma-k7q2.dev-pulse.org/api/push'

// 逐一走訪字串遮掉信箱；不對整包 JSON 取代，免得弄壞格式讓整筆回報消失
function maskEmails(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(/[^\s@"'<>]{1,64}@[^\s@"'<>]+/g, '[email]')
  if (Array.isArray(value)) return value.map(maskEmails)
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskEmails(v)]))
  }
  return value
}

// 只有正式環境且有 DSN 才送；本機與測試的錯誤不進正式 Bugsink
export function sentryOptions(env: MonitorEnv): Sentry.CloudflareOptions {
  return {
    dsn: env.SENTRY_DSN,
    enabled: env.ENVIRONMENT === 'production' && !!env.SENTRY_DSN,
    environment: env.ENVIRONMENT === 'production' ? 'production' : 'test',
    release: env.CF_VERSION_METADATA?.id?.trim() || undefined,
    tracesSampleRate: 0,
    // 套件預設會附上整包請求內容（報名者姓名、Email、電話、登入密碼）與訪客 IP，一律不收
    dataCollection: {
      userInfo: false,
      httpBodies: [],
      cookies: false,
      httpHeaders: { request: { allow: ['user-agent', 'content-type', 'cf-ray'] }, response: false },
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
    // 錯誤訊息本身也可能帶收件人地址（例如寄信服務拒收），送出前遮掉
    beforeSend: (event) => maskEmails(event) as typeof event,
  }
}

// 推一次心跳；沒設 token 就跳過，失敗只記 log，不影響排程
export async function pushHeartbeat(env: MonitorEnv): Promise<'sent' | 'skipped' | 'failed'> {
  const token = env.KUMA_PUSH_TOKEN?.trim()
  if (!token) return 'skipped'
  try {
    const res = await fetch(`${KUMA_BASE}/${encodeURIComponent(token)}?status=up&msg=OK`)
    if (!res.ok) {
      console.error('Kuma 心跳回應異常', res.status)
      return 'failed'
    }
    return 'sent'
  } catch (e) {
    console.error('Kuma 心跳送出失敗', e)
    return 'failed'
  }
}
