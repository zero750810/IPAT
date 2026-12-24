// 圖片檔案處理（ZER-1698）：判斷實際格式、清掉沒人用的舊圖。

// 讀檔案前幾個位元組判斷實際格式，回對應的 MIME；都不是回 null
export function sniffImageType(head: Uint8Array): string | null {
  const is = (offset: number, bytes: number[]) => bytes.every((b, i) => head[offset + i] === b)
  if (is(0, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (is(0, [0x89, 0x50, 0x4e, 0x47])) return 'image/png'
  if (is(0, [0x47, 0x49, 0x46, 0x38])) return 'image/gif' // "GIF8"
  if (is(0, [0x52, 0x49, 0x46, 0x46]) && is(8, [0x57, 0x45, 0x42, 0x50])) return 'image/webp' // "RIFF"....."WEBP"
  return null
}

const IMAGE_TABLES = ['news', 'courses', 'members', 'photo_albums', 'articles']

// 舊網址是 /images/ 開頭、且沒有別筆資料再用（含文章內文裡的插圖），就從 R2 刪掉。
// 刪檔失敗只記 log，不讓主要操作失敗。呼叫時資料庫要已經改完（舊網址不再被這筆用）。
export async function deleteImageIfUnused(
  env: { DB: D1Database; IMAGES: R2Bucket },
  url: unknown,
): Promise<void> {
  if (typeof url !== 'string' || !url.startsWith('/images/') || url.length <= '/images/'.length) return
  try {
    for (const table of IMAGE_TABLES) {
      const row = await env.DB.prepare(`SELECT 1 AS used FROM ${table} WHERE image_url = ? LIMIT 1`).bind(url).first()
      if (row) return
    }
    const inArticle = await env.DB.prepare('SELECT 1 AS used FROM articles WHERE instr(content, ?) > 0 LIMIT 1').bind(url).first()
    if (inArticle) return
    await env.IMAGES.delete(url.slice('/images/'.length))
  } catch (e) {
    console.error('刪除舊圖片失敗', url, e)
  }
}
