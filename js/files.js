/** PNG resolution and a ZIP without compression, both byte by byte: PNGs do not get smaller. */
const TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
export function crc32(bytes) {
  let c = 0xFFFFFFFF
  for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}

/** the PNG with its resolution written in (pHYs), so it opens at its size in mm */
export function withDpi(src, dpi) {
  const chunk = new Uint8Array(21)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, 9)
  chunk.set([0x70, 0x48, 0x59, 0x73], 4)
  view.setUint32(8, Math.round(dpi / 0.0254))
  view.setUint32(12, Math.round(dpi / 0.0254))
  chunk[16] = 1 // per metre
  view.setUint32(17, crc32(chunk.subarray(4, 17)))
  const parts = [src.subarray(0, 33), chunk]
  const at = new DataView(src.buffer, src.byteOffset, src.byteLength)
  for (let i = 33; i + 8 <= src.length;) {
    const end = i + 12 + at.getUint32(i)
    // a browser may have written its own; a reader takes the last one
    if (String.fromCharCode(...src.subarray(i + 4, i + 8)) !== 'pHYs') parts.push(src.subarray(i, end))
    i = end
  }
  return join(parts)
}
function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of parts) { out.set(p, i); i += p.length }
  return out
}

/** `files`: [name, bytes]. ponytail: stored, no ZIP64, so 4 GB in all; six by six tiles stay far below */
export function zip(files) {
  const now = new Date()
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1
  const date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate()
  const [body, index] = [[], []]
  let at = 0
  for (const [name, bytes] of files) {
    const label = new TextEncoder().encode(name)
    // what the local header and the directory share: version, UTF-8 names, stored, time, crc, sizes
    const common = new DataView(new ArrayBuffer(26))
    ;[[0, 20], [2, 0x800], [4, 0], [6, time], [8, date]].forEach(([i, n]) => common.setUint16(i, n, true))
    ;[[10, crc32(bytes)], [14, bytes.length], [18, bytes.length]].forEach(([i, n]) => common.setUint32(i, n, true))
    common.setUint16(22, label.length, true)
    const shared = new Uint8Array(common.buffer)
    body.push(Uint8Array.of(0x50, 0x4B, 3, 4), shared, label, bytes)
    const tail = new DataView(new ArrayBuffer(14))
    tail.setUint32(10, at, true)
    index.push(Uint8Array.of(0x50, 0x4B, 1, 2, 20, 0), shared, new Uint8Array(tail.buffer), label)
    at += 30 + label.length + bytes.length
  }
  const size = index.reduce((n, p) => n + p.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054B50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, at, true)
  return join([...body, ...index, new Uint8Array(end.buffer)])
}

export function save(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
