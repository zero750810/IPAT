// 上傳照片只保留影像與方向（走真正的上傳 API，看存進去的檔）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminApp, adminHeaders, createBucket, createDb } from './helpers'

async function upload(bytes: Buffer, type: string) {
  const { bucket, store } = createBucket()
  const form = new FormData()
  form.set('file', new File([new Uint8Array(bytes)], 'a', { type }))
  const res = await adminApp({ DB: createDb().db, IMAGES: bucket }).request('/api/admin/upload/news', { method: 'POST', headers: await adminHeaders(), body: form })
  const saved = [...store.values()][0]
  return { status: res.status, saved: saved ? Buffer.from(saved.body) : null }
}

const seg = (marker: number, data: Buffer) => Buffer.concat([Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 255]), data])
// EXIF：方向欄位（6 = 直拍），後面接假的位置資料
const exif = (little: boolean) => {
  const t = Buffer.alloc(26)
  t.write(little ? 'II' : 'MM')
  const u16 = (v: number, o: number) => (little ? t.writeUInt16LE(v, o) : t.writeUInt16BE(v, o))
  const u32 = (v: number, o: number) => (little ? t.writeUInt32LE(v, o) : t.writeUInt32BE(v, o))
  u16(42, 2); u32(8, 4); u16(1, 8); u16(0x0112, 10); u16(3, 12); u32(1, 14); u16(6, 18)
  return Buffer.concat([Buffer.from('Exif\0\0'), t, Buffer.from('GPS-25.0330-121.5654')])
}
const SOI = Buffer.from([0xff, 0xd8]), EOI = Buffer.from([0xff, 0xd9])
const jfif = seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1'))
// 兩段掃描（漸進式 JPEG），資料裡有 FF00 與 FFD0，不能誤認成結尾
const scans = Buffer.concat([seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 0xff, 0, 4, 0xff, 0xd0, 5]), seg(0xc4, Buffer.from([9])), seg(0xda, Buffer.from([1, 1, 0, 1, 5, 0])), Buffer.from([7, 8])])
const photo = (little = false) => Buffer.concat([SOI, jfif, Buffer.from([0xff, 0xff]), seg(0xe1, exif(little)), seg(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x>GPS-xmp</x>')),
  seg(0xe2, Buffer.from('MPF\0GPS-mpf')), seg(0xeb, Buffer.from('JP GPS-c2pa')), scans, EOI])

test('JPEG：位置拿掉，影像資料與直拍方向保留（大端、小端）', async () => {
  for (const little of [false, true]) {
    const { status, saved } = await upload(photo(little), 'image/jpeg')
    assert.equal(status, 201)
    assert.ok(!saved!.includes('GPS'), '還有位置資料')
    assert.ok(saved!.includes(scans) && saved!.includes(jfif), '影像資料要原封不動')
    assert.equal(saved!.readUInt16BE(saved!.indexOf('Exif\0\0') + 6 + 18), 6)
  }
})

test('JPEG 後面又接一張帶位置的圖（多圖格式）：只留第一張', async () => {
  const { status, saved } = await upload(Buffer.concat([photo(), photo()]), 'image/jpeg')
  assert.equal(status, 201)
  assert.ok(!saved!.includes('GPS'))
  assert.ok(saved!.subarray(-2).equals(EOI))
})

test('PNG、WebP：位置拿掉，影像資料保留', async () => {
  const chunk = (kind: string, data: Buffer) => { const h = Buffer.alloc(4); h.writeUInt32BE(data.length); return Buffer.concat([h, Buffer.from(kind), data, Buffer.alloc(4)]) }
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('eXIf', Buffer.from('GPS1')), chunk('iTXt', Buffer.from('GPS2')), chunk('zzZz', Buffer.from('GPS9')), chunk('IDAT', Buffer.from('PIXELS')), chunk('IEND', Buffer.alloc(0)), Buffer.from('GPS3')])
  const p = await upload(png, 'image/png')
  assert.equal(p.status, 201)
  assert.ok(!p.saved!.includes('GPS') && p.saved!.includes('PIXELS'))

  const riff = (kind: string, data: Buffer) => { const h = Buffer.alloc(4); h.writeUInt32LE(data.length); return Buffer.concat([Buffer.from(kind), h, data, Buffer.alloc(data.length % 2)]) }
  const body = Buffer.concat([Buffer.from('WEBP'), riff('VP8X', Buffer.from([0x0c, 0, 0, 0, 1, 0, 0, 1, 0, 0])), riff('VP8 ', Buffer.from('PIXELS!')), riff('EXIF', Buffer.from('GPS45')), riff('XMP ', Buffer.from('GPS6'))])
  const size = Buffer.alloc(4); size.writeUInt32LE(body.length)
  const w = await upload(Buffer.concat([Buffer.from('RIFF'), size, body]), 'image/webp')
  assert.equal(w.status, 201)
  assert.ok(!w.saved!.includes('GPS') && w.saved!.includes('PIXELS!'))
  assert.equal(w.saved!.readUInt32LE(4), w.saved!.length - 8)
  assert.equal(w.saved![20], 0)
})

test('PNG 的方向保留、位置拿掉', async () => {
  const chunk = (kind: string, data: Buffer) => { const h = Buffer.alloc(4); h.writeUInt32BE(data.length); return Buffer.concat([h, Buffer.from(kind), data, Buffer.alloc(4)]) }
  const { saved } = await upload(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('eXIf', exif(true).subarray(6)), chunk('IDAT', Buffer.from('P')), chunk('IEND', Buffer.alloc(0))]), 'image/png')
  assert.ok(!saved!.includes('GPS'))
  assert.equal(saved!.readUInt16BE(saved!.indexOf('eXIf') + 4 + 18), 6)
})

test('拆不開的檔不收，不會原樣公開', async () => {
  const { status, saved } = await upload(photo().subarray(0, 60), 'image/jpeg')
  assert.equal(status, 400)
  assert.equal(saved, null)
})

test('WebP 直拍：只留方向', async () => {
  const riff = (kind: string, data: Buffer) => { const h = Buffer.alloc(4); h.writeUInt32LE(data.length); return Buffer.concat([Buffer.from(kind), h, data, Buffer.alloc(data.length % 2)]) }
  const body = Buffer.concat([Buffer.from('WEBP'), riff('VP8X', Buffer.from([0x08, 0, 0, 0, 1, 0, 0, 1, 0, 0])), riff('VP8 ', Buffer.from('PIXELS!')), riff('EXIF', exif(true))])
  const size = Buffer.alloc(4); size.writeUInt32LE(body.length)
  const { status, saved } = await upload(Buffer.concat([Buffer.from('RIFF'), size, body]), 'image/webp')
  assert.equal(status, 201)
  assert.ok(!saved!.includes('GPS') && saved!.includes('PIXELS!'))
  assert.equal(saved![20], 0x08)
  assert.equal(saved!.readUInt16BE(saved!.indexOf('EXIF') + 8 + 18), 6)
  assert.equal(saved!.readUInt32LE(4), saved!.length - 8)
})
