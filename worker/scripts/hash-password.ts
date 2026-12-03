// 用法：npm run hash-password -- '<密碼>'   （未帶參數時改為互動式詢問）
import { createInterface } from 'node:readline/promises'
import { hashPassword } from '../src/lib/password'

async function main(): Promise<void> {
  let password = process.argv[2]
  if (!password) {
    const rl = createInterface({ input: process.stdin, output: process.stderr })
    password = await rl.question('輸入密碼：')
    rl.close()
  }
  if (!password) {
    console.error('密碼不可為空')
    process.exit(1)
  }
  console.log(await hashPassword(password))
}

main()
