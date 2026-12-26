// 上傳圖片公開前拿掉拍攝資訊（位置、時間、機型）。影像本身不重新壓縮。
// 拆不開就回 null，由呼叫端拒收，請人另存一份再上傳。
// GIF 沒有拍攝資訊的標準欄位，原樣返回。
export function stripMetadata(bytes: Uint8Array, type: string): Uint8Array | null {
  if (type === 'image/jpeg') return stripJpeg(bytes)
  if (type === 'image/png') return stripPng(bytes)
  if (type === 'image/webp') return stripWebp(bytes)
  return bytes
}

const text = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n))

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

// 附加資訊只留 JFIF（APP0）、色彩（APP2 ICC、APP14），其他 APPn 與註解都丟；另外只留照片方向，免得直拍變橫躺。
// 走到第一張圖的結尾就停：有些手機把第二張圖接在後面。
function stripJpeg(b: Uint8Array): Uint8Array | null {
  const parts: Uint8Array[] = []
  let orientation = 1
  let sawScan = false
  let i = 2
  while (true) {
    if (b[i] !== 0xff) return null
    while (b[i + 1] === 0xff) i++ // 標記前允許填充
    if (i + 1 >= b.length) return null
    const marker = b[i + 1]
    if (marker === 0xd9) break
    if (i + 4 > b.length) return null
    let end = i + 2 + ((b[i + 2] << 8) | b[i + 3])
    if (end > b.length || end < i + 4) return null
    if (marker === 0xda) {
      sawScan = true
      // 影像資料裡 FF00 與 FFD0~D7 不是標記，其他 FFxx 才是下一段
      // 用 indexOf 跳著找，大照片才不會逐位元組耗運算時間
      for (;; end++) {
        end = b.indexOf(0xff, end)
        if (end < 0 || end + 1 >= b.length) return null
        if (b[end + 1] !== 0 && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7)) break
      }
    }
    const isApp = marker >= 0xe0 && marker <= 0xef
    const keepApp = marker === 0xe0 || marker === 0xee || (marker === 0xe2 && text(b, i + 4, 11) === 'ICC_PROFILE')
    const isMeta = (isApp && !keepApp) || marker === 0xfe
    if (marker === 0xe1) orientation = readOrientation(b.subarray(i + 4, end)) ?? orientation
    if (!isMeta) parts.push(b.subarray(i, end))
    i = end
  }
  if (!sawScan) return null
  if (orientation !== 1) {
    // 長度 34、"Exif"
    parts.unshift(new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, ...orientationTiff(orientation)]))
  }
  return concat([b.subarray(0, 2), ...parts, new Uint8Array([0xff, 0xd9])])
}

// 只含「方向」一個欄位的 EXIF（大端 TIFF）
const orientationTiff = (o: number) => [
  0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1,
  0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0,
  0, 0, 0, 0,
]

const readOrientation = (app1: Uint8Array) => (text(app1, 0, 6) === 'Exif\0\0' ? readTiffOrientation(app1.subarray(6)) : null)

function readTiffOrientation(tiff: Uint8Array): number | null {
  if (tiff.length < 10) return null
  const v = new DataView(tiff.buffer, tiff.byteOffset, tiff.length)
  const little = v.getUint16(0) === 0x4949
  const ifd = v.getUint32(4, little)
  if (ifd + 2 > v.byteLength) return null
  const count = v.getUint16(ifd, little)
  for (let k = 0; k < count; k++) {
    const e = ifd + 2 + k * 12
    if (e + 12 > v.byteLength) return null
    if (v.getUint16(e, little) === 0x0112) {
      const o = v.getUint16(e + 8, little)
      return o >= 1 && o <= 8 ? o : null
    }
  }
  return null
}

function crc32(b: Uint8Array): number {
  let c = ~0
  for (const x of b) {
    c ^= x
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  }
  return ~c >>> 0
}

function pngOrientation(o: number): Uint8Array {
  const data = orientationTiff(o)
  const out = new Uint8Array([0, 0, 0, data.length, 0x65, 0x58, 0x49, 0x66, ...data, 0, 0, 0, 0]) // eXIf
  new DataView(out.buffer).setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

// 影像、透明、色彩、動畫需要的區塊；其他一律丟
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'sBIT', 'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT'])
const WEBP_KEEP = new Set(['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP'])

function stripPng(b: Uint8Array): Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.length)
  const parts = [b.subarray(0, 8)]
  for (let i = 8; i + 12 <= b.length;) {
    const end = i + 12 + v.getUint32(i)
    if (end > b.length) return null
    const kind = text(b, i + 4, 4)
    if (PNG_KEEP.has(kind)) parts.push(b.subarray(i, end))
    if (kind === 'eXIf') {
      const o = readTiffOrientation(b.subarray(i + 8, end - 4))
      if (o && o !== 1) parts.push(pngOrientation(o))
    }
    if (kind === 'IEND') return concat(parts) // 結尾後面夾帶的一律不要
    i = end
  }
  return null
}

function stripWebp(b: Uint8Array): Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.length)
  const total = Math.min(b.length, 8 + v.getUint32(4, true))
  const parts = [b.slice(0, 12)]
  let header: Uint8Array | null = null
  let orientation = 1
  let i = 12
  while (i + 8 <= total) {
    const size = v.getUint32(i + 4, true)
    if (i + 8 + size > total) return null
    const end = Math.min(total, i + 8 + size + (size % 2))
    const kind = text(b, i, 4)
    if (WEBP_KEEP.has(kind)) {
      const chunk = b.slice(i, end)
      if (kind === 'VP8X') {
        chunk[8] &= ~0x0c // 標示「沒有 EXIF、XMP」
        header = chunk
      }
      parts.push(chunk)
    }
    if (kind === 'EXIF') {
      // 有些檔的內容前面多一段 "Exif\0\0"
      const data = b.subarray(i + 8, i + 8 + size)
      orientation = (text(data, 0, 6) === 'Exif\0\0' ? readOrientation(data) : readTiffOrientation(data)) ?? orientation
    }
    i = end
  }
  if (i !== total) return null
  if (orientation !== 1 && header) {
    header[8] |= 0x08 // 有 EXIF（只含方向）
    const data = orientationTiff(orientation)
    parts.push(new Uint8Array([0x45, 0x58, 0x49, 0x46, data.length, 0, 0, 0, ...data]))
  }
  const out = concat(parts)
  new DataView(out.buffer).setUint32(4, out.length - 8, true)
  return out
}
