// Firebase Auth 舊站密碼雜湊（改良版 scrypt），演算法依 github.com/firebase/scrypt：
// 鹽 = base64 解碼的使用者 salt + base64 解碼的 saltSeparator
// derived = scrypt(密碼, 鹽, 64 bytes, N = 2^memCost, r = rounds, p = 1)
// 雜湊 = AES-256-CTR（金鑰取 derived 前 32 bytes，IV 全 0）加密 signerKey
// 需要 wrangler.toml 的 nodejs_compat。
import { createCipheriv, scrypt, timingSafeEqual } from 'node:crypto'

export type FirebaseScryptParams = {
  signerKey: string // base64（機密）
  saltSeparator: string // base64（機密）
  rounds: number
  memCost: number
}

export class FirebaseParamsError extends Error {}

export function readFirebaseParams(env: {
  FIREBASE_SCRYPT_SIGNER_KEY?: string
  FIREBASE_SCRYPT_SALT_SEPARATOR?: string
  FIREBASE_SCRYPT_ROUNDS?: string
  FIREBASE_SCRYPT_MEM_COST?: string
}): FirebaseScryptParams {
  const rounds = Number(env.FIREBASE_SCRYPT_ROUNDS)
  const memCost = Number(env.FIREBASE_SCRYPT_MEM_COST)
  if (
    !env.FIREBASE_SCRYPT_SIGNER_KEY ||
    !env.FIREBASE_SCRYPT_SALT_SEPARATOR ||
    !Number.isInteger(rounds) || rounds < 1 || rounds > 16 ||
    !Number.isInteger(memCost) || memCost < 1 || memCost > 16
  ) {
    throw new FirebaseParamsError('firebase scrypt params missing')
  }
  return { signerKey: env.FIREBASE_SCRYPT_SIGNER_KEY, saltSeparator: env.FIREBASE_SCRYPT_SALT_SEPARATOR, rounds, memCost }
}

function derive(password: string, salt: Buffer, params: FirebaseScryptParams): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      Buffer.from(password, 'utf8'), salt, 64,
      { N: 2 ** params.memCost, r: params.rounds, p: 1, maxmem: 256 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key))
    )
  })
}

// 回傳 base64 雜湊（供比對）
export async function firebaseScryptHash(password: string, saltB64: string, params: FirebaseScryptParams): Promise<string> {
  const salt = Buffer.concat([Buffer.from(saltB64, 'base64'), Buffer.from(params.saltSeparator, 'base64')])
  const key = await derive(password, salt, params)
  const cipher = createCipheriv('aes-256-ctr', key.subarray(0, 32), Buffer.alloc(16))
  return Buffer.concat([cipher.update(Buffer.from(params.signerKey, 'base64')), cipher.final()]).toString('base64')
}

export async function verifyFirebaseScrypt(
  password: string, expectedB64: string, saltB64: string, params: FirebaseScryptParams
): Promise<boolean> {
  const actual = Buffer.from(await firebaseScryptHash(password, saltB64, params), 'base64')
  const expected = Buffer.from(expectedB64, 'base64')
  if (actual.length !== expected.length) return false
  return timingSafeEqual(actual, expected)
}
