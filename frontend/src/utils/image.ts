// 上傳前在瀏覽器重新產生一份圖：轉正、縮小，並去掉隱藏資訊（含拍攝位置）。
// 處理不了就請使用者換一張，不退回傳原檔。GIF 可能是動畫，照原檔傳。
const MAX_SIDE = 2000

export async function prepareImage(file: File): Promise<File> {
  if (file.type === 'image/gif') return file
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff' // 透明底轉成 JPG 會變黑，先鋪白
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob) throw new Error('toBlob failed')
    return new File([blob], 'image.jpg', { type: 'image/jpeg' })
  } catch {
    throw new Error('這張圖片讀不出來，請換成 JPG 或 PNG 再試')
  }
}
