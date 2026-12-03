// Cloudflare Turnstile 伺服器端驗證（ZER-1688）。
// 瀏覽器拿到的驗證碼只能用一次；一律由後端送 siteverify，確認成功、用途（action）與網域都對才放行。
// 任何錯誤（沒設金鑰、網路失敗、回應格式不對）一律當成驗證失敗。

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

export const REGISTER_ACTION = 'register'

type SiteverifyResult = {
  success?: boolean
  action?: string
  hostname?: string
  metadata?: { result_with_testing_key?: boolean }
  'error-codes'?: string[]
}

export async function verifyTurnstile(
  env: { TURNSTILE_SECRET?: string; TURNSTILE_HOSTNAMES?: string },
  token: string | undefined,
  remoteIp: string | undefined,
  expectedAction: string,
): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET?.trim()
  const hostnames = new Set(
    (env.TURNSTILE_HOSTNAMES ?? '').split(',').map((h) => h.trim()).filter(Boolean),
  )
  if (!secret || hostnames.size === 0) return false
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048) return false

  let result: SiteverifyResult
  try {
    const body = new URLSearchParams({ secret, response: token })
    if (remoteIp) body.set('remoteip', remoteIp)
    const res = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) {
      console.warn('Turnstile 驗證失敗', JSON.stringify({ reason: 'http_status', status: res.status, body: (await res.text()).slice(0, 200) }))
      return false
    }
    result = (await res.json()) as SiteverifyResult
  } catch (e) {
    console.warn('Turnstile 驗證失敗', JSON.stringify({ reason: 'fetch_error', message: String(e) }))
    return false
  }

  // 失敗時只記錯誤代碼、網域與用途（不記金鑰與驗證碼），方便從 Workers 記錄查原因
  const fail = (reason: string) => {
    console.warn('Turnstile 驗證失敗', JSON.stringify({ reason, errorCodes: result['error-codes'], hostname: result.hostname, action: result.action }))
    return false
  }
  if (result.success !== true) return fail('not_success')
  if (!result.hostname || !hostnames.has(result.hostname)) return fail('hostname')
  // Cloudflare 官方測試金鑰（只用在本機）不回傳 action；正式金鑰一律要對上
  if (result.action !== expectedAction && result.metadata?.result_with_testing_key !== true) return fail('action')
  return true
}
