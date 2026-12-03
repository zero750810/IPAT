// 用法：npm run admin:import-firebase -- --file <Firebase 帳號 JSON> (--local | --remote)
// 已存在的帳號不覆寫（INSERT OR IGNORE），避免把已升級的新雜湊蓋回舊雜湊。只印筆數，不印帳號或雜湊。
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { importSql, type FirebaseExport } from './sql'

const args = process.argv.slice(2)
const file = args[args.indexOf('--file') + 1]
const local = args.includes('--local')
const remote = args.includes('--remote')
if (!args.includes('--file') || !file || file.startsWith('--') || local === remote) {
  console.error('用法：--file <JSON 路徑> 並擇一 --local 或 --remote')
  process.exit(2)
}

const data = JSON.parse(readFileSync(file, 'utf8')) as FirebaseExport
// 參數以 wrangler.toml 為準；JSON 內的 rounds、memCost 只做一致性檢查
const toml = readFileSync(join(import.meta.dirname, '..', '..', 'wrangler.toml'), 'utf8')
const cfg = (k: string) => Number(new RegExp(`^${k}\\s*=\\s*"?(\\d+)"?`, 'm').exec(toml)?.[1])
const hc = data.hashConfig
if (hc && (hc.rounds !== cfg('FIREBASE_SCRYPT_ROUNDS') || (hc.memCost ?? hc.mem_cost) !== cfg('FIREBASE_SCRYPT_MEM_COST'))) {
  console.error('帳號檔的 rounds／memCost 與 wrangler.toml 不一致，已中止')
  process.exit(1)
}

const { sql, imported, skipped } = importSql(data, new Date().toISOString())
if (imported === 0) {
  console.error(`沒有可匯入的帳號（略過 ${skipped}）`)
  process.exit(1)
}
const dir = mkdtempSync(join(tmpdir(), 'ipat-admin-'))
try {
  const out = join(dir, 'import.sql')
  writeFileSync(out, sql, { mode: 0o600 })
  const r = spawnSync('npx', ['wrangler', 'd1', 'execute', 'ipat-db', remote ? '--remote' : '--local', '--file', out],
    { encoding: 'utf8' })
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout)
    process.exit(1)
  }
  console.log(`已送出 ${imported} 筆（既有帳號不覆寫），略過 ${skipped} 筆（${remote ? '正式' : '本機'}）`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
