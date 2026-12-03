// 管理員密碼雜湊：WebCrypto PBKDF2（SHA-256）。
// 格式：pbkdf2-sha256$<迭代次數>$<salt base64>$<hash base64>
// 登入驗證與 `npm run admin:set-password` 共用這一份。
const PREFIX = 'pbkdf2-sha256'
// Workers 的 WebCrypto 單次 PBKDF2 迭代上限為 100000
export const PBKDF2_ITERATIONS = 100_000
const MIN_ITERATIONS = 10_000
const SALT_BYTES = 16
const HASH_BYTES = 32

export class MalformedHashError extends Error {}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
}

function fromBase64(text: string): Uint8Array {
  const bin = atob(text)
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0))
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    HASH_BYTES * 8
  )
  return new Uint8Array(bits)
}

export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const hash = await derive(password, salt, iterations)
  return `${PREFIX}$${iterations}$${toBase64(salt)}$${toBase64(hash)}`
}

// 格式不合時丟 MalformedHashError（設定問題），密碼錯誤回 false
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const parts = (stored ?? '').split('$')
  if (parts.length !== 4 || parts[0] !== PREFIX) throw new MalformedHashError('unsupported hash format')
  const iterations = Number(parts[1])
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > PBKDF2_ITERATIONS) {
    throw new MalformedHashError('invalid iterations')
  }
  let salt: Uint8Array
  let expected: Uint8Array
  try {
    salt = fromBase64(parts[2])
    expected = fromBase64(parts[3])
  } catch {
    throw new MalformedHashError('invalid base64')
  }
  if (salt.length < 8 || expected.length !== HASH_BYTES) throw new MalformedHashError('invalid lengths')

  const actual = await derive(password, salt, iterations)
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= actual[i] ^ expected[i]
  return diff === 0
}
