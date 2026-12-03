// 錯誤監控（Sentry SDK → 自架 Bugsink，ZER-1692）與每日排程心跳（Uptime Kuma）。
import type * as Sentry from '@sentry/cloudflare'

type MonitorEnv = {
  ENVIRONMENT?: string
  SENTRY_DSN?: string
  CF_VERSION_METADATA?: { id?: string }
  KUMA_PUSH_TOKEN?: string
}

const KUMA_BASE = 'https://kuma-k7q2.dev-pulse.org/api/push'

// 只有正式環境且有 DSN 才送；本機與測試的錯誤不進正式 Bugsink
export function sentryOptions(env: MonitorEnv): Sentry.CloudflareOptions {
  return {
    dsn: env.SENTRY_DSN,
    enabled: env.ENVIRONMENT === 'production' && !!env.SENTRY_DSN,
    environment: env.ENVIRONMENT === 'production' ? 'production' : 'test',
    release: env.CF_VERSION_METADATA?.id?.trim() || undefined,
    tracesSampleRate: 0,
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
