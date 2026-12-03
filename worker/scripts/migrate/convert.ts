// 舊站 Firestore 文件 → 新版 D1 列。純函式，不碰網路與檔案，供匯入程式與測試共用。
// 匯出 JSON 裡的 Firestore Timestamp 以 { "__ts": "<ISO>" } 保存。

export type Doc = { id: string; [key: string]: unknown }
export type Row = Record<string, string | number>

export interface Stats {
  missingTime: number // 沒有任何時間欄位，改用匯出時間
  badFee: number // 報名費用轉不出數字
  orphanRegistrations: number // courseId 與課程名稱都對不到課程
  resolvedByName: number // 沒有可用 courseId，靠課程名稱補上
  unmappedRegistrationFields: Set<string>
}

export const newStats = (): Stats => ({
  missingTime: 0,
  badFee: 0,
  orphanRegistrations: 0,
  resolvedByName: 0,
  unmappedRegistrationFields: new Set(),
})

// Storage 類別（舊）→ R2 類別（新）
export const R2_CATEGORY: Record<string, string> = {
  news: 'news',
  course: 'course',
  member: 'member',
  photo_album: 'photo-album',
}

export function toIso(v: unknown): string {
  if (v == null || v === '') return ''
  if (typeof v === 'object' && v !== null && '__ts' in v) return String((v as { __ts: unknown }).__ts)
  if (typeof v === 'number') return new Date(v).toISOString()
  return String(v) // 字串（含舊站 datetime-local 輸入）保持原值，不換時區
}

const str = (v: unknown): string => (v == null ? '' : String(v))
const int = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : 0
}
const jsonArray = (v: unknown): string => {
  if (Array.isArray(v)) return JSON.stringify(v)
  if (typeof v === 'string' && v !== '') return JSON.stringify([v])
  return '[]'
}

function times(d: Doc, now: string, stats: Stats) {
  const t = toIso(d.updatetime)
  if (!t) stats.missingTime++
  const v = t || now
  return { created_at: v, updated_at: v }
}

export function imageUrl(category: string, id: string, ext: string | undefined): string {
  return ext ? `/images/${R2_CATEGORY[category]}/legacy-${id}.${ext}` : ''
}

export function r2Key(category: string, id: string, ext: string): string {
  return `${R2_CATEGORY[category]}/legacy-${id}.${ext}`
}

export function convertNews(d: Doc, ext: string | undefined, now: string, s: Stats): Row {
  return {
    id: d.id, title: str(d.title), content: str(d.content), urls: jsonArray(d.urls),
    image_url: imageUrl('news', d.id, ext), ...times(d, now, s),
  }
}

export function convertCourse(d: Doc, ext: string | undefined, now: string, s: Stats): Row {
  return {
    id: d.id, title: str(d.title), teacher: str(d.teacher), location: str(d.location),
    price: int(d.price), start_date: toIso(d.startdate), end_date: toIso(d.enddate),
    capacity: int(d.capacity), active: d.active === false ? 0 : 1,
    description: str(d.description || d.content), urls: jsonArray(d.urls),
    image_url: imageUrl('course', d.id, ext), ...times(d, now, s),
  }
}

export function convertAlbum(d: Doc, ext: string | undefined, now: string, s: Stats): Row {
  return {
    id: d.id, title: str(d.title), url: str(d.url),
    image_url: imageUrl('photo_album', d.id, ext), ...times(d, now, s),
  }
}

// 公開成員頁排序（member.html 138-159）：第一個職稱依順序表，沒對到排 99；
// 同順位維持進來的順序，進來的順序是依姓名 zh-Hant 排（firebase-data.js 687、704 的 orderBy name）。
export const POSITION_ORDER: Record<string, number> = {
  '理事長': 1, '副理事長': 2, '秘書長': 3, '顧問': 4, '常務監事': 5,
  '常務理事': 6, '理事': 7, '監事': 8, '會員': 9,
}

export function sortMembers(docs: Doc[]): Doc[] {
  const first = (d: Doc) => (Array.isArray(d.tag) ? d.tag[0] : d.tag) as string
  return [...docs]
    .sort((a, b) => str(a.name).localeCompare(str(b.name), 'zh-Hant'))
    .sort((a, b) => (POSITION_ORDER[first(a)] || 99) - (POSITION_ORDER[first(b)] || 99))
}

export function convertMembers(docs: Doc[], exts: Map<string, string>, now: string, s: Stats): Row[] {
  return sortMembers(docs).map((d, i) => ({
    id: d.id, name: str(d.name), introduction: str(d.introduction), tags: jsonArray(d.tag),
    urls: jsonArray(d.urls), image_url: imageUrl('member', d.id, exts.get(d.id)),
    sort_order: i + 1, ...times(d, now, s),
  }))
}

// 舊站費用字串 "NT$1,200" → 1200
export function parseFee(v: unknown): number | null {
  if (typeof v === 'number') return Math.trunc(v)
  const m = str(v).replace(/[^\d.]/g, '')
  if (m === '' ) return null
  const n = Number(m)
  return Number.isFinite(n) ? Math.trunc(n) : null
}

const KNOWN_REG_FIELDS = new Set([
  'id', 'courseId', 'name', 'phone', 'email', 'mail', 'participants', 'courseName',
  'totalFee', 'enrollDate', 'updatetime', 'check_in', 'paid', 'status',
])

export interface CourseIndex { ids: Set<string>; byTitle: Map<string, string> }

// 課程標題 → id（標題重複的不收，避免配錯）
export function courseIndex(courses: Doc[]): CourseIndex {
  const count = new Map<string, number>()
  for (const c of courses) count.set(str(c.title), (count.get(str(c.title)) || 0) + 1)
  return {
    ids: new Set(courses.map((c) => c.id)),
    byTitle: new Map(courses.filter((c) => count.get(str(c.title)) === 1).map((c) => [str(c.title), c.id])),
  }
}

// 舊報名多數沒有 courseId，只有 courseName：courseId 在課程裡就用它，否則用唯一同名課程補，補不到留空。
export function convertRegistration(d: Doc, courses: CourseIndex, now: string, s: Stats): Row {
  for (const k of Object.keys(d)) if (!KNOWN_REG_FIELDS.has(k)) s.unmappedRegistrationFields.add(k)
  const fee = parseFee(d.totalFee)
  if (fee === null) s.badFee++
  let courseId = str(d.courseId)
  if (!courses.ids.has(courseId)) {
    const byName = courses.byTitle.get(str(d.courseName))
    if (byName) { courseId = byName; s.resolvedByName++ } else s.orphanRegistrations++
  }
  const created = toIso(d.enrollDate) || toIso(d.updatetime)
  if (!created) s.missingTime++
  return {
    id: d.id, course_id: courseId, name: str(d.name), email: str(d.email || d.mail),
    phone: str(d.phone), participants: int(d.participants) || 1, total_fee: fee ?? 0,
    created_at: created || now, checked_in: d.check_in === true ? 1 : 0, paid: d.paid === true ? 1 : 0,
    // 舊 status：waitlisted → 候補；accepted、partial、無值 → 正取
    status: d.status === 'waitlisted' ? 'waitlisted' : 'accepted',
  }
}

export const sqlValue = (v: string | number): string =>
  typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`

export function insertSql(table: string, rows: Row[]): string {
  return rows
    .map((r) => {
      const cols = Object.keys(r)
      return `INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => sqlValue(r[c])).join(', ')});`
    })
    .join('\n')
}
