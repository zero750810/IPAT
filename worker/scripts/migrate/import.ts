// 第二段：讀匯出資料夾，產生 SQL 與圖片上傳，寫入 D1／R2。
// 用法：tsx scripts/migrate/import.ts --export <資料夾> (--local | --remote)
import { readFileSync, readdirSync, existsSync, writeFileSync, statSync } from 'node:fs'
import { join, extname, basename } from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  Doc, newStats, convertNews, convertCourse, convertAlbum, convertMembers, convertRegistration, courseIndex,
  insertSql, r2Key, R2_CATEGORY, Row,
} from './convert'

const args = process.argv.slice(2)
const val = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined }
const dir = val('--export')
const remote = args.includes('--remote')
if (!dir || (!args.includes('--local') && !remote) || (args.includes('--local') && remote)) {
  console.error('用法：--export <資料夾> 並擇一 --local 或 --remote')
  process.exit(2)
}
const target = remote ? '--remote' : '--local'
const read = (n: string): Doc[] => JSON.parse(readFileSync(join(dir, `${n}.json`), 'utf8'))

const CONTENT_TYPE: Record<string, string> = {
  webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
}

// 該類別每個 id 對應的圖片檔（匯出的 images/<類別>/<id>.<副檔名>）
function imageFiles(cat: string): Map<string, string> {
  const p = join(dir!, 'images', cat)
  const m = new Map<string, string>()
  if (!existsSync(p)) return m
  for (const f of readdirSync(p)) m.set(basename(f, extname(f)), f)
  return m
}
const extOf = (f?: string) => (f ? extname(f).slice(1).toLowerCase() : undefined)

function wrangler(extra: string[]): string {
  const r = spawnSync('npx', ['wrangler', ...extra], { encoding: 'utf8', maxBuffer: 1 << 28 })
  if (r.status !== 0) { console.error(r.stderr || r.stdout); process.exit(1) }
  return r.stdout
}
const d1Count = (table: string): number => {
  const out = wrangler(['d1', 'execute', 'ipat-db', target, '--json', '--command', `SELECT COUNT(*) AS n FROM ${table}`])
  return JSON.parse(out)[0].results[0].n
}

const now = new Date().toISOString()
const stats = newStats()
const news = read('news'), course = read('course'), member = read('member')
const album = read('photo_album'), reg = read('Registration'), del = read('delectlog')

const files = {
  news: imageFiles('news'), course: imageFiles('course'),
  member: imageFiles('member'), photo_album: imageFiles('photo_album'),
}
const memberExt = new Map([...files.member].map(([id, f]) => [id, extOf(f)!]))
const courseIds = new Set(course.map((c) => c.id))
const courses = courseIndex(course)

const tables: [string, string, Row[]][] = [
  ['news', 'news', news.map((d) => convertNews(d, extOf(files.news.get(d.id)), now, stats))],
  ['course', 'courses', course.map((d) => convertCourse(d, extOf(files.course.get(d.id)), now, stats))],
  ['member', 'members', convertMembers(member, memberExt, now, stats)],
  ['photo_album', 'photo_albums', album.map((d) => convertAlbum(d, extOf(files.photo_album.get(d.id)), now, stats))],
  ['Registration', 'registrations', reg.map((d) => convertRegistration(d, courses, now, stats))],
]

const sqlPath = join(dir, 'import.sql') // 含個資，留在匯出資料夾
writeFileSync(sqlPath, tables.map(([, t, rows]) => insertSql(t, rows)).join('\n') + '\n')
wrangler(['d1', 'execute', 'ipat-db', target, '--file', sqlPath])

// 圖片：只上傳有對應資料列的圖（其餘的是孤兒圖，列在對照表）
const r2Written: Record<string, number> = {}
const orphanImages: Record<string, number> = {}
const ids: Record<string, Set<string>> = {
  news: new Set(news.map((d) => d.id)), course: courseIds,
  member: new Set(member.map((d) => d.id)), photo_album: new Set(album.map((d) => d.id)),
}
for (const cat of Object.keys(files) as (keyof typeof files)[]) {
  r2Written[cat] = 0; orphanImages[cat] = 0
  for (const [id, f] of files[cat]) {
    if (!ids[cat].has(id)) orphanImages[cat]++ // 無對應資料列的圖（舊站已刪資料）仍搬入，只是沒有資料指向它
    const ext = extOf(f)!
    wrangler(['r2', 'object', 'put', `ipat-images/${r2Key(cat, id, ext)}`, `--file=${join(dir, 'images', cat, f)}`,
      `--content-type=${CONTENT_TYPE[ext] || 'application/octet-stream'}`, target])
    r2Written[cat]++
  }
}

// 對照表（只有筆數）
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
const rows = [
  ['news', 'news', news.length, 'news'], ['course', 'courses', course.length, 'course'],
  ['member', 'members', member.length, 'member'], ['photo_album', 'photo_albums', album.length, 'photo_album'],
  ['Registration', 'registrations', reg.length, ''],
]
console.log(`目標：${target}`)
console.log('類別\tFirestore\tD1\tStorage圖\tR2寫入\t備註')
for (const [fs, t, n, cat] of rows) {
  const note = manifest.collections?.[fs]?.note || ''
  console.log([fs, n, d1Count(t), cat ? manifest.images?.[cat] ?? 0 : '-', cat ? r2Written[cat] : '-', note].join('\t'))
}
console.log(`delectlog\t${del.length}\t（不進 D1，僅匯出檔）`)
console.log(`孤兒圖片（無對應資料列，仍已上傳）：${JSON.stringify(orphanImages)}`)
console.log(`無時間欄位改用匯出時間：${stats.missingTime} 筆`)
console.log(`報名費用無法轉數字：${stats.badFee} 筆`)
console.log(`報名靠課程名稱補上 course_id：${stats.resolvedByName} 筆`)
console.log(`孤兒報名（course_id 與課程名稱都對不到，course_id 留空）：${stats.orphanRegistrations} 筆`)
console.log(`報名中未對照欄位名：${[...stats.unmappedRegistrationFields].join(', ') || '無'}`)
void statSync; void R2_CATEGORY
