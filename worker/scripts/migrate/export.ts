// 第一段：從 Firebase「只讀」匯出到 repo 以外的資料夾。
// 憑證用 Application Default Credentials（gcloud auth application-default login）。
// 本檔只能出現讀取呼叫（get / listCollections / getFiles / download），測試會檢查。
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, basename, extname } from 'node:path'
import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'

const PROJECT = 'ipat-database'
const BUCKET = 'ipat-database.firebasestorage.app'
const COLLECTIONS = ['news', 'course', 'member', 'photo_album', 'Registration', 'delectlog']
const IMAGE_CATEGORIES = ['news', 'course', 'member', 'photo_album']

// Timestamp → { __ts: ISO }，遞迴處理
function plain(v: unknown): unknown {
  if (v && typeof v === 'object') {
    const o = v as { toDate?: () => Date }
    if (typeof o.toDate === 'function') return { __ts: o.toDate().toISOString() }
    if (Array.isArray(v)) return v.map(plain)
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
  }
  return v
}

async function main() {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-')
  const dir = join(homedir(), 'Documents', 'IPAT-firebase-export', stamp)
  mkdirSync(dir, { recursive: true })

  const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT, storageBucket: BUCKET })
  const db = getFirestore(app)
  const existing = new Set((await db.listCollections()).map((c) => c.id))
  const manifest: Record<string, unknown> = { exportedAt: new Date().toISOString(), collections: {}, images: {} }

  for (const name of COLLECTIONS) {
    if (!existing.has(name)) {
      writeFileSync(join(dir, `${name}.json`), '[]')
      ;(manifest.collections as Record<string, unknown>)[name] = { count: 0, note: '來源無此集合' }
      console.log(`${name}: 來源無此集合，當 0 筆`)
      continue
    }
    const snap = await db.collection(name).get()
    const docs = snap.docs.map((d) => ({ id: d.id, ...(plain(d.data()) as object) }))
    writeFileSync(join(dir, `${name}.json`), JSON.stringify(docs, null, 2))
    ;(manifest.collections as Record<string, unknown>)[name] = { count: docs.length }
    console.log(`${name}: ${docs.length} 筆`)
  }

  const bucket = getStorage(app).bucket(BUCKET)
  for (const cat of IMAGE_CATEGORIES) {
    const [files] = await bucket.getFiles({ prefix: `${cat}/` })
    const imgs = files.filter((f) => !f.name.endsWith('/'))
    mkdirSync(join(dir, 'images', cat), { recursive: true })
    for (const f of imgs) await f.download({ destination: join(dir, 'images', cat, basename(f.name)) })
    ;(manifest.images as Record<string, number>)[cat] = imgs.length
    console.log(`Storage ${cat}/: ${imgs.length} 張`)
    void extname
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  console.log(`匯出完成：${dir}`)
}

main().catch((e) => {
  console.error('匯出失敗：', e instanceof Error ? e.message : e)
  process.exit(1)
})
