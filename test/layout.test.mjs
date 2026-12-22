import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { crc32, withDpi, zip } from '../js/files.js'
import { clean, fileNames, fitQuote, fitStrip, fresh, gridOf, parseMd, plain, PX_MM, SIZES, wholeScale } from '../js/layout.js'

const measure = t => t.length * 0.5
const lines = f => f.lines.map(l => l.words.map(w => w.pieces.map(p => p.t).join('')).join(' '))

test('every face is a whole number of pixels at print resolution', () => {
  for (const s of SIZES) for (const n of [s.w, s.h]) assert.ok(Math.abs(n * PX_MM - Math.round(n * PX_MM)) < 1e-6, s.key)
})
test('a grid has a joint between its tiles, and a turned tile stands on end', () => {
  const g = gridOf({ ...fresh('image'), size: '2x4', cols: 2, rows: 3, rot: true })
  assert.equal(g.at.length, 6)
  assert.deepEqual([g.tile.w, g.tile.h], [15.8, 31.8])
  assert.ok(Math.abs(g.w - 31.8) < 1e-9 && Math.abs(g.h - 95.8) < 1e-9)
})
test('one picture is at print resolution as long as a canvas takes it', () => {
  assert.equal(wholeScale(gridOf({ ...fresh('image'), cols: 4, rows: 4 })), PX_MM)
  const g = gridOf({ ...fresh('image'), size: '8x16', cols: 6, rows: 6 })
  const z = wholeScale(g)
  assert.ok(z < PX_MM && g.w * z <= 16384 && g.w * z * g.h * z <= 1.0001e8)
})
test('Markdown', () => {
  const [l] = parseMd('a **b *c*** ~~d~~ snake_case_x \\*e\\*')
  assert.deepEqual(l.runs.map(r => [r.t, +r.b, +r.i, +r.s]), [['a ', 0, 0, 0], ['b ', 1, 0, 0], ['c', 1, 1, 0], [' ', 0, 0, 0], ['d', 0, 0, 1], [' snake_case_x *e*', 0, 0, 0]])
  assert.equal(parseMd('# Hi')[0].scale, 1.5)
  assert.equal(plain('2 * 3 * 4'), '2 * 3 * 4')
})
test('a quote fills its room and never leaves it', () => {
  const room = { w: 60, h: 10 }
  const f = fitQuote({ text: 'Tu es oder tu es nicht. Es gibt kein Versuchen.', by: 'Yoda', lang: 'de' }, room, measure)
  assert.ok(f.ok && f.lines.every(l => l.w * f.size <= room.w))
  assert.ok(lines(f)[0].startsWith('„') && lines(f).at(-1).endsWith('“'))
  assert.equal(fitQuote({ text: 'Hi', size: 9 }, room, measure).size, 9)
  const own = fitQuote({ text: 'Hi', by: 'Yoda', bySize: 4 }, room, measure)
  assert.ok(own.ok && Math.abs(own.bySize - 4) < 1e-9 && own.size < fitQuote({ text: 'Hi', by: 'Yoda' }, room, measure).size)
  assert.equal(fitQuote({ text: 'Hi', by: 'Yoda', bySize: 40 }, room, measure).ok, false)
  assert.equal(fitQuote({ text: 'word '.repeat(200) }, room, measure).ok, false)
  assert.equal(fitQuote({ text: 'one two\nthree' }, room, measure).lines.length, 2)
  assert.equal(fitStrip({ text: '**one**\ntwo' }, { w: 20, h: 7.8 }, measure).lines.length, 1)
})
test('a design out of a file is made safe', () => {
  const d = clean({ kind: 'image', id: '<x>', size: '9x9', cols: 99, bg: 'red', logo: { ink: 'url(x)', scale: 50 }, word: {}, image: { zoom: 'a' } })
  assert.match(d.id, /^\w+$/)
  assert.deepEqual([d.size, d.cols, d.bg, d.logo.scale, d.image.zoom], ['4x4', 6, '#f4f3ee', 8, 1])
  assert.equal(d.logo.ink, '#23200f')
  assert.equal(clean({ kind: 'names' }), null)
  assert.equal(d.note.on, false) // a picture from before the free text gets none
  const note = clean({ ...fresh('image'), note: { on: true, text: 'a\nb', size: 999, align: 'x', font: 'Lora' } }).note
  assert.deepEqual([note.text, note.size, note.align, note.font], ['a\nb', 40, 'center', 'Lora'])
  assert.deepEqual(clean(JSON.parse(JSON.stringify(fresh('quote', 'a')))), fresh('quote', 'a'))
  for (const s of SIZES) assert.equal(clean({ ...fresh('image'), size: s.key }).size, s.key)
})
test('the admin editor\'s export opens', () => {
  const q = clean({ id: 'q', name: 'Q', kind: 'quote', size: '2x4', ground: 'yellow', bg: '#f2cd37', ink: '#23200f', text: 'Martha!', by: 'Batman', lang: 'en' })
  assert.equal(q.text, '**Martha!**')
  // set before the speaker had a face of their own: it keeps its look
  assert.deepEqual([q.font, q.byFont], ['', ''])
  const { byFont, byAlign, ...older } = { ...fresh('quote'), font: 'Lora', align: 'left' }
  assert.deepEqual([clean(older).byFont, clean(older).byAlign], ['Lora', 'left'])
  assert.equal(clean({ kind: 'image', logo: { on: false } }).brand, false)
  const i = clean({ id: 'i', name: 'I', kind: 'image', size: '4x4', ground: 'white', bg: '#f4f3ee', ink: '#23200f', image: { upload: 'k', x: 1, y: 2, zoom: 3 }, logo: { on: true, shape: 'box', pos: 'left', more: 'x flrnz', ground: 'blue', bg: '#0a3463', ink: '#ffffff' }, limit: { total: 5, shown: true, side: 'left' } })
  assert.deepEqual([i.logo.shape, i.word.more, i.limit.on, i.limit.bg, i.image.upload], ['box', 'x flrnz', true, '#0a3463', 'k'])
})
test('file names', () => {
  assert.deepEqual(fileNames({ ...fresh('image'), name: 'Größe', cols: 2 }), ['4x4_groesse_white_1-1.png', '4x4_groesse_white_1-2.png'])
  assert.deepEqual(fileNames({ ...fresh('quote'), fileName: 'a/b.png' }), ['a-b.png'])
})
test('crc, resolution and ZIP', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926)
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
  const out = withDpi(withDpi(png, 96), 1270)
  assert.equal(out.length, png.length + 21)
  assert.equal(new DataView(out.buffer).getUint32(41), 50000)
  const file = join(mkdtempSync(join(tmpdir(), 'zip-')), 'a.zip')
  writeFileSync(file, zip([['ä.png', out], ['b.png', png]]))
  assert.match(execFileSync('unzip', ['-t', file]).toString(), /No errors detected/)
})
