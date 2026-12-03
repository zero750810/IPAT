import { ref } from 'vue'

// Cloudflare Turnstile 真人驗證（ZER-1688）。多數人不用點任何東西，元件在背景自動判斷；
// 拿到的驗證碼只能用一次，每次送出後都要 reset 取得新的。
// sitekey 是公開值：正式網域用協會的 key，其他網域（本機）用 Cloudflare 官方測試 key（一律通過）。

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  reset: (id: string) => void
  remove: (id: string) => void
}
declare global {
  interface Window { turnstile?: TurnstileApi }
}

const PRODUCTION_HOSTS = ['ipat.org.tw', 'www.ipat.org.tw']
const PRODUCTION_SITEKEY = '0x4AAAAAAGd9f63FBDKopshJ'
const TEST_SITEKEY = '1x00000000000000000000AA'
const sitekey = () => (PRODUCTION_HOSTS.includes(location.hostname) ? PRODUCTION_SITEKEY : TEST_SITEKEY)

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let scriptPromise: Promise<TurnstileApi> | null = null

function loadScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = SCRIPT_URL
      s.async = true
      s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')))
      s.onerror = () => { scriptPromise = null; reject(new Error('turnstile load failed')) }
      document.head.appendChild(s)
    })
  }
  return scriptPromise
}

export function useTurnstile(action: string) {
  const token = ref('')
  const failed = ref(false)
  let widgetId: string | null = null

  async function mount(el: HTMLElement | null | undefined) {
    if (!el) return
    unmount()
    token.value = ''
    failed.value = false
    try {
      const api = await loadScript()
      widgetId = api.render(el, {
        sitekey: sitekey(),
        action,
        language: 'zh-tw',
        callback: (t: string) => { token.value = t; failed.value = false },
        'expired-callback': () => { token.value = '' },
        'error-callback': () => { token.value = ''; failed.value = true },
      })
    } catch {
      failed.value = true
    }
  }

  function reset() {
    token.value = ''
    if (widgetId && window.turnstile) window.turnstile.reset(widgetId)
  }

  function unmount() {
    if (widgetId && window.turnstile) window.turnstile.remove(widgetId)
    widgetId = null
    token.value = ''
  }

  return { token, failed, mount, reset, unmount }
}
