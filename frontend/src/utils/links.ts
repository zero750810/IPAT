import { safeUrl } from './content'

// 後台「相關連結」編輯用。存檔格式與前台 parseUrls 相同：JSON 字串陣列，每項「文字|||網址」。
export interface LinkRow {
  text: string
  link: string
}

export function parseLinkRows(urlsStr: string | null | undefined): LinkRow[] {
  if (!urlsStr) return []
  try {
    const arr = JSON.parse(urlsStr)
    if (!Array.isArray(arr)) return []
    return arr.flatMap((item) => {
      if (typeof item !== 'string') return []
      const i = item.indexOf('|||')
      return i < 0 ? [{ text: item, link: '' }] : [{ text: item.slice(0, i), link: item.slice(i + 3) }]
    })
  } catch {
    return []
  }
}

// 全空白的列不存；其餘照原樣存（檢查交給 linkRowError）
export function encodeLinkRows(rows: LinkRow[]): string {
  return JSON.stringify(
    rows
      .filter(r => r.text.trim() || r.link.trim())
      .map(r => `${r.text.trim()}|||${r.link.trim()}`),
  )
}

// 回傳這一列的錯誤說明；沒問題回空字串
export function linkRowError(row: LinkRow): string {
  if (!row.text.trim() && !row.link.trim()) return ''
  if (!row.text.trim()) return '請填文字'
  if (!row.link.trim()) return '請填網址'
  return safeUrl(row.link) ? '' : '網址須以 http:// 或 https:// 開頭'
}

// 存檔前檢查整份；有問題回第一個錯誤，沒有回空字串
export function linksError(urlsStr: string | null | undefined): string {
  for (const row of parseLinkRows(urlsStr)) {
    const err = linkRowError(row)
    if (err) return `相關連結：${err}`
  }
  return ''
}
