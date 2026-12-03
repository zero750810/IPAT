// 用法：npm run admin:set-password -- --email <登入名> (--local | --remote)
// 密碼從 stdin 讀（不放命令列）。登入名存在就覆寫密碼，不存在就新增。
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hashPassword } from '../../src/lib/password'
import { upsertPasswordSql } from './sql'

const args = process.argv.slice(2)
const email = args[args.indexOf('--email') + 1]
const local = args.includes('--local')
const remote = args.includes('--remote')
if (!args.includes('--email') || !email || email.startsWith('--') || local === remote) {
  console.error('用法：--email <登入名> 並擇一 --local 或 --remote（密碼由 stdin 輸入）')
  process.exit(2)
}

// 終端機互動：關閉回顯、按 Enter 結束、支援退格與 Ctrl+C
function readHiddenLine(): Promise<string> {
  const stdin = process.stdin
  stdin.setRawMode(true)
  process.stderr.write('輸入密碼（輸入時不會顯示）：')
  stdin.resume()
  stdin.setEncoding('utf8')
  return new Promise((resolve) => {
    let value = ''
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.off('data', onData)
          process.stderr.write('\n')
          resolve(value)
          return
        }
        if (ch === '\u0003') {
          stdin.setRawMode(false)
          process.stderr.write('\n')
          process.exit(130)
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1)
        else value += ch
      }
    }
    stdin.on('data', onData)
  })
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return readHiddenLine()
  const chunks: Buffer[] = []
  for await (const c of process.stdin) chunks.push(c as Buffer)
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '')
}

async function main() {
  const password = await readStdin()
  if (password.length < 8) {
    console.error('密碼至少 8 字元')
    process.exit(1)
  }
  const sql = upsertPasswordSql(email, await hashPassword(password), new Date().toISOString())
  const dir = mkdtempSync(join(tmpdir(), 'ipat-admin-'))
  try {
    const file = join(dir, 'set.sql')
    writeFileSync(file, sql, { mode: 0o600 })
    const r = spawnSync('npx', ['wrangler', 'd1', 'execute', 'ipat-db', remote ? '--remote' : '--local', '--file', file],
      { encoding: 'utf8' })
    if (r.status !== 0) {
      console.error(r.stderr || r.stdout)
      process.exit(1)
    }
    console.log(`已設定 ${email.trim().toLowerCase()} 的密碼（${remote ? '正式' : '本機'}）`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
main()
