// 抽驗：每類隨機 3 筆，直接拿匯出 JSON 原值與 D1 比對（不經 convert.ts，只印欄位名與一致與否）。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const dir = process.argv[2]
const target = process.argv.includes('--remote') ? '--remote' : '--local'
const read = (n: string): any[] => JSON.parse(readFileSync(join(dir, `${n}.json`), 'utf8'))
const q = (sql: string): any[] => {
  const r = spawnSync('npx', ['wrangler', 'd1', 'execute', 'ipat-db', target, '--json', '--command', sql], { encoding: 'utf8', maxBuffer: 1 << 28 })
  if (r.status !== 0) { console.error(r.stderr); process.exit(1) }
  return JSON.parse(r.stdout)[0].results
}
const iso = (v: any) => (v && v.__ts) || (v == null ? '' : String(v))
const pick = <T,>(a: T[], n: number) => [...a].sort(() => Math.random() - 0.5).slice(0, n)
const checks: Record<string, [string, string, (s: any) => Record<string, unknown>][]> = {}
const specs: [string, string, (s: any) => Record<string, unknown>][] = [
  ['course', 'courses', (s) => ({ title: s.title, teacher: s.teacher ?? '', location: s.location ?? '', price: s.price ?? 0, capacity: s.capacity ?? 0,
    start_date: iso(s.startdate), end_date: iso(s.enddate), updated_at: iso(s.updatetime), description: s.description ?? '' })],
  ['member', 'members', (s) => ({ name: s.name, introduction: s.introduction ?? '', tags: JSON.stringify(s.tag ?? []), updated_at: iso(s.updatetime) })],
  ['photo_album', 'photo_albums', (s) => ({ title: s.title, url: s.url ?? '', updated_at: iso(s.updatetime) })],
  ['Registration', 'registrations', (s) => ({  name: s.name, phone: s.phone ?? '', email: s.email || s.mail || '',
    participants: s.participants || 1, total_fee: Number(String(s.totalFee).replace(/\D/g, '')), created_at: iso(s.enrollDate) || iso(s.updatetime),
    checked_in: s.check_in === true ? 1 : 0, paid: s.paid === true ? 1 : 0 })],
]
void checks
let bad = 0
for (const [col, table, expect] of specs) {
  const docs = read(col)
  for (const d of pick(docs, 3)) {
    const row = q(`SELECT * FROM ${table} WHERE id = '${d.id.replace(/'/g, "''")}'`)[0]
    if (!row) { console.log(`${col} 抽樣：D1 找不到該筆`); bad++; continue }
    const diff = Object.entries(expect(d)).filter(([k, v]) => row[k] !== v).map(([k]) => k)
    console.log(`${col} 抽樣：${diff.length ? '不一致欄位 ' + diff.join(',') : '全部一致'}`)
    bad += diff.length
  }
}
// 報到、匯款為 true 的也各抽 3 筆
for (const f of ['check_in', 'paid']) {
  const col = f === 'check_in' ? 'checked_in' : 'paid'
  const ds = read('Registration').filter((d) => d[f] === true)
  for (const d of pick(ds, 3)) {
    const row = q(`SELECT ${col} AS v FROM registrations WHERE id = '${d.id}'`)[0]
    console.log(`Registration ${f}=true 抽樣：${row?.v === 1 ? '一致' : '不一致'}`)
    if (row?.v !== 1) bad++
  }
  console.log(`  ${f}=true 舊站 ${ds.length} 筆 / D1 ${q(`SELECT COUNT(*) AS n FROM registrations WHERE ${col}=1`)[0].n} 筆`)
}
process.exit(bad ? 1 : 0)
