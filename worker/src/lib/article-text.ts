// 文章內文（HTML）轉純文字：列表摘要、分享預覽用
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }

export function htmlToText(html: string): string {
  return html
    .replace(/<\/(p|h\d|li|blockquote)>|<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*(>|$)/g, '')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name])
    .replace(/\s+/g, ' ')
    .trim()
}

export function excerpt(html: string, length = 80): string {
  const chars = [...htmlToText(html)]
  return chars.length > length ? `${chars.slice(0, length).join('')}…` : chars.join('')
}

// 內文裡用到的本站圖片網址
export function contentImages(html: string): string[] {
  return [...new Set([...html.matchAll(/<img\b[^>]*?\ssrc="(\/images\/[^"]+)"/gi)].map((m) => m[1]))]
}
