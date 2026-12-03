import DOMPurify from 'dompurify'

// 後台輸入、前台顯示的內容一律經過這裡（ZER-1689）：
// 消息內文、課程介紹、成員介紹會保留排版，但去掉程式碼與危險屬性；連結只准 http/https。

// 另開新分頁的連結補上 rel，避免新頁面能控制原頁面
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A' && node.getAttribute('target')) {
    node.setAttribute('rel', 'noopener noreferrer')
  }
})

export function safeHtml(html: string | null | undefined): string {
  if (!html) return ''
  return DOMPurify.sanitize(html, { ADD_ATTR: ['target'] })
}

// 只接受 http/https 開頭的網址；其他（javascript:、data: 等）一律不顯示
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url.trim())
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

// 後台存的連結格式：JSON 字串陣列，每項「顯示文字|||網址」
export function parseUrls(urlsStr: string | null | undefined): Array<{ text: string; link: string }> {
  if (!urlsStr) return []
  try {
    const arr = JSON.parse(urlsStr)
    if (!Array.isArray(arr)) return []
    return arr.flatMap((item) => {
      if (typeof item !== 'string') return []
      const [text, raw] = item.split('|||')
      const link = safeUrl(raw)
      return text && link ? [{ text, link }] : []
    })
  } catch {
    return []
  }
}
