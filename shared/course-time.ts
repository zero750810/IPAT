// 課程時間規則（前端與 Worker 共用同一份）。
// start_date / end_date 存的是台灣當地時間字串、沒有時區（例如 2026-12-19T09:00）。
// 沒帶時區的字串一律當成 Asia/Taipei（+08:00）；已帶 Z 或 ±hh:mm 的照原樣解析。

const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2})$/i

export function parseCourseTime(value: string | null | undefined): number | null {
  const s = (value ?? '').trim()
  if (!s) return null
  const iso = s.replace(' ', 'T')
  const ms = Date.parse(HAS_ZONE.test(iso) ? iso : `${iso}+08:00`)
  return Number.isNaN(ms) ? null : ms
}

// 開課時間已過就算已結束；沒填或無法解析時不擋。
export function isCourseEnded(startDate: string | null | undefined, now: number = Date.now()): boolean {
  const start = parseCourseTime(startDate)
  return start !== null && start <= now
}

// 兩個時間都有效且結束早於開始才算錯。
export function isEndBeforeStart(startDate: string | null | undefined, endDate: string | null | undefined): boolean {
  const start = parseCourseTime(startDate)
  const end = parseCourseTime(endDate)
  return start !== null && end !== null && end < start
}

// 台灣時間的年月日時分，不受瀏覽器時區影響。
export function taipeiParts(ms: number) {
  const d = new Date(ms + 8 * 3600_000)
  return {
    y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
    hh: String(d.getUTCHours()).padStart(2, '0'), mm: String(d.getUTCMinutes()).padStart(2, '0'),
  }
}

// 台灣日期 YYYY-MM-DD（字串可直接比大小）。「幾天後」「同一天」一律用這個算。
export function taipeiDateKey(ms: number): string {
  const p = taipeiParts(ms)
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
}

// 課程時間顯示，例：2026/12/19 09:00~12:00；跨日時兩端都寫日期。一律用台灣時間。
export function formatCourseRange(startDate: string | null | undefined, endDate: string | null | undefined): string {
  const startMs = parseCourseTime(startDate)
  if (startMs === null) return ''
  const start = taipeiParts(startMs)
  const endMs = parseCourseTime(endDate)
  const fmtDate = (p: ReturnType<typeof taipeiParts>) => `${p.y}/${p.m}/${p.d}`
  const fmtTime = (p: ReturnType<typeof taipeiParts>) => `${p.hh}:${p.mm}`
  if (endMs === null) return `${fmtDate(start)} ${fmtTime(start)}`
  const end = taipeiParts(endMs)
  if (fmtDate(start) === fmtDate(end)) return `${fmtDate(start)} ${fmtTime(start)}~${fmtTime(end)}`
  return `${fmtDate(start)} ${fmtTime(start)}~${fmtDate(end)} ${fmtTime(end)}`
}
