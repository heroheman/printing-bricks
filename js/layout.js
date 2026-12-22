/**
 * Sizes, grid, Markdown and text fit. No DOM in here, so `node --test` can run it.
 * Everything is in mm. A tile is its studs times 8 mm, less the 0.2 mm LEGO leaves between parts.
 */
export const PRINT_DPI = 1270 // an even 50 px/mm
export const PX_MM = PRINT_DPI / 25.4
export const JOINT_MM = 0.2
export const MAX_GRID = 6
export const MIN_MM = 1.8
export const WORD_MM = 3.6
export const LOCKUP = { mark: 2, text: 1.35, gap: 0.5, foot: 1.3 }

const tile = (short, long) => ({ key: `${short}x${long}`, label: `${short}×${long}`, w: long * 8 - 0.2, h: short * 8 - 0.2 })
export const SIZES = [
  tile(1, 1), tile(1, 2), tile(1, 3), tile(1, 4), tile(1, 6), tile(1, 8),
  // the smooth strip in front of the studs of part 88646; assumed half a stud, measure the real one
  { key: 'stand', label: 'Standplatte 3×4', w: 31.8, h: 3.9 },
  tile(2, 2), tile(2, 3), tile(2, 4), tile(2, 6), tile(2, 8), tile(4, 4), tile(4, 6), tile(4, 8), tile(6, 6), tile(6, 8), tile(8, 16),
]
export const QUOTE_SIZES = ['1x4', '1x6', '1x8', '2x4', '2x6', '2x8', '4x4']
export const sizesOf = kind => kind === 'quote' ? SIZES.filter(s => QUOTE_SIZES.includes(s.key)) : SIZES
export const sizeOf = key => SIZES.find(s => s.key === key) ?? SIZES.find(s => s.key === '4x4')

export const GROUNDS = [
  { key: 'clear', label: 'Transparent', bg: null, ink: '#23200f' },
  { key: 'white', label: 'Weiß', bg: '#f4f3ee', ink: '#23200f' },
  { key: 'yellow', label: 'Gelb', bg: '#f2cd37', ink: '#23200f' },
  { key: 'blue', label: 'Blau', bg: '#0a3463', ink: '#ffffff' },
  { key: 'black', label: 'Schwarz', bg: '#1b1b1d', ink: '#ffffff' },
]
export const groundOf = (key) => {
  const g = GROUNDS.find(x => x.key === key)
  return { ground: g.key, bg: g.bg, ink: g.ink }
}
/** whether a ground is dark; no ground counts as light */
export const isDark = (bg) => {
  if (!bg) return false
  const [r, g, b] = [1, 3, 5].map(i => Number.parseInt(bg.slice(i, i + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b < 140
}
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
export const round = n => Math.round(n * 100) / 100

/* ---- grid ---- */
export function gridOf(d) {
  const s = sizeOf(d.size)
  const t = d.kind === 'image' && d.rot ? { ...s, w: s.h, h: s.w } : s
  const [cols, rows] = d.kind === 'image' ? [d.cols, d.rows] : [1, 1]
  const at = Array.from({ length: cols * rows }, (_, i) => {
    const [row, col] = [Math.floor(i / cols), i % cols]
    return { row, col, x: col * (t.w + JOINT_MM), y: row * (t.h + JOINT_MM) }
  })
  return { tile: t, cols, rows, at, w: cols * t.w + JOINT_MM * (cols - 1), h: rows * t.h + JOINT_MM * (rows - 1) }
}
/**
 * px a mm for the whole grid as one picture: print resolution, or less where a browser's canvas
 * would be too large (16384 px a side, and 100 megapixels are 400 MB of memory already)
 */
export const wholeScale = g => Math.min(PX_MM, 16384 / Math.max(g.w, g.h), Math.sqrt(1e8 / (g.w * g.h)))
/** where the picture lies: it covers the grid, then its zoom about the middle and its shift */
export function pictureBox(g, aspect, im) {
  const w = Math.max(g.w, g.h * aspect) * im.zoom
  const h = w / aspect
  return { w, h, x: (g.w - w) / 2 + im.x, y: (g.h - h) / 2 + im.y }
}
export const isStrip = d => d.kind === 'quote' && sizeOf(d.size).h <= 7.8

/* ---- Markdown: **bold**, *italic*, ~~struck~~, # and ## for larger lines, - for lists ---- */
const ESC = '*_~#-\\'
const hide = s => s.replace(/\\([*_~#\-\\])/g, (_, c) => String.fromCharCode(0xE000 + ESC.indexOf(c)))
const show = s => s.replace(/[\uE000-\uE005]/g, c => ESC[c.charCodeAt(0) - 0xE000])
const INLINE = /(\*\*\*|\*\*|\*|~~|(?<![\p{L}\p{N}])_)(?=\S)(.+?)(?<=\S)\1(?!\*)/u
function inline(s, style, out) {
  const m = INLINE.exec(s)
  if (!m) { if (s) out.push({ t: show(s), ...style }); return out }
  inline(s.slice(0, m.index), style, out)
  const mark = m[1]
  inline(m[2], {
    b: style.b || mark === '**' || mark === '***',
    i: style.i || mark === '*' || mark === '_' || mark === '***',
    s: style.s || mark === '~~',
  }, out)
  return inline(s.slice(m.index + m[0].length), style, out)
}
/** a text as lines of styled runs */
export function parseMd(text) {
  return text.split('\n').map((raw) => {
    let s = hide(raw.trim())
    let scale = 1
    const head = /^(#{1,2})\s+/.exec(s)
    if (head) { scale = head[1].length === 1 ? 1.5 : 1.25; s = s.slice(head[0].length) }
    s = s.replace(/^[-*]\s+/, '• ')
    return { scale, runs: inline(s, { b: false, i: false, s: false }, []) }
  })
}
export const plain = text => parseMd(text).map(l => l.runs.map(r => r.t).join('')).join('\n')

/* ---- text fit ---- */
export const MARKS = { en: ['“', '”'], de: ['„', '“'], none: ['', ''] }

/** the text with its quotation marks, as paragraphs of words measured in em */
function wordsOf(text, lang, measure) {
  const paras = parseMd(text.trim())
  const [open, close] = MARKS[lang] ?? MARKS.none
  const filled = paras.filter(p => p.runs.length)
  if (filled.length) {
    filled[0].runs[0].t = open + filled[0].runs[0].t
    const last = filled.at(-1).runs.at(-1)
    last.t += close
  }
  return paras.map(({ scale, runs }) => {
    const words = [[]]
    for (const r of runs) {
      r.t.split(/\s+/).forEach((t, i) => {
        if (i) words.push([])
        if (t) words.at(-1).push({ ...r, t, w: measure(t, r) * scale })
      })
    }
    return { scale, words: words.filter(w => w.length).map(pieces => ({ pieces, w: pieces.reduce((n, p) => n + p.w, 0) })) }
  })
}
/** greedy wrap at `width`, all in em; an empty paragraph stays an empty line */
function wrap(paras, width, space) {
  const lines = []
  for (const { scale, words } of paras) {
    let line = { scale, words: [], w: 0 }
    lines.push(line)
    for (const word of words) {
      const w = line.w + (line.words.length ? space * scale : 0) + word.w
      if (line.words.length && w > width) {
        line = { scale, words: [word], w: word.w }
        lines.push(line)
      } else {
        line.words.push(word)
        line.w = w
      }
    }
  }
  return lines
}
/** the narrowest measure that still takes as few lines, so the last is not a word left over */
function balanced(paras, width, space) {
  let best = wrap(paras, width, space)
  const step = width / 60
  for (let w = width - step; w > step; w -= step) {
    const next = wrap(paras, w, space)
    if (next.length > best.length || next.some(l => l.w > w)) break
    best = next
  }
  return best
}
const textOf = l => l.words.map(w => w.pieces.map(p => p.t).join('')).join(' ')
/** a short word alone on a line, or a line that ends on a one-letter word, is a bad break */
function lonely(lines, paras) {
  if (lines.length === paras.length) return false // only breaks the author typed
  const t = lines.map(textOf)
  return t.some(l => l && !l.includes(' ') && l.length < 6) || t.slice(0, -1).some(l => /(?:^|\s)[\p{L}\d]$/u.test(l))
}

/**
 * A quote in a room of `room.w` × `room.h` mm: as large as fits, capped at twice the word size,
 * or at `size` where one is set; the speaker goes along with it, or stays at `bySize`. `ok` is false where it does not fit; it is drawn all the same.
 * `measure(text, run)` gives a text's width in em.
 */
export function fitQuote({ text, by = '', lang = 'en', size: set = null, bySize: bySet = null }, room, measure) {
  if (!text.trim()) return null
  const paras = wordsOf(text, lang, measure)
  const space = measure(' ', {})
  const byEm = s => measure(s, { by: true })
  by = by.trim()
  const speaker = (size) => {
    if (!by) return { lines: [], k: 0.55, ok: true }
    const one = `– ${by}`
    const most = bySet ? bySet / size : 0.55
    const k = Math.min(most, room.w / (byEm(one) * size))
    if (k >= (bySet ? most : 0.4)) return { lines: [one], k, ok: true }
    // broken only between the name and the role, never inside a name
    const comma = by.indexOf(', ')
    const lines = comma > 0 ? [`– ${by.slice(0, comma + 1)}`, by.slice(comma + 2)] : [one]
    return { lines, k: most, ok: lines.every(l => byEm(l) * size * most <= room.w) }
  }
  const at = (size) => {
    const lines = balanced(paras, room.w / size, space)
    const who = speaker(size)
    const height = lines.reduce((h, l) => h + l.scale * size * 1.15, 0) + (by ? size * 0.35 + who.lines.length * size * who.k * 1.15 : 0)
    const fits = who.ok && height <= room.h && lines.every(l => l.w * size <= room.w + 1e-6)
    return { size, lines, space, byLines: who.lines, bySize: size * who.k, ok: fits }
  }
  if (set) return at(set)
  for (const strict of [true, false]) {
    for (let size = WORD_MM * 2; size >= MIN_MM; size -= 0.05) {
      const fit = at(size)
      if (!fit.ok || (strict && lonely(fit.lines, paras))) continue
      // fewer, fuller lines read better: take them if at most 12 % smaller
      for (let s = size - 0.05; s >= Math.max(MIN_MM, size * 0.88); s -= 0.05) {
        const fewer = at(s)
        if (fewer.lines.length < fit.lines.length && fewer.ok && !lonely(fewer.lines, paras)) return fewer
      }
      return fit
    }
  }
  return at(MIN_MM)
}
/** a quote on a one-stud tile: one line, no speaker */
export function fitStrip({ text, lang = 'en', size: set = null }, room, measure) {
  if (!text.trim()) return null
  const paras = wordsOf(text, lang, measure)
  const space = measure(' ', {})
  const words = paras.flatMap(p => p.words.map(w => ({ w: w.w / p.scale, pieces: w.pieces.map(x => ({ ...x, w: x.w / p.scale })) })))
  const w = words.reduce((n, x) => n + x.w, 0) + space * (words.length - 1)
  const auto = Math.min(WORD_MM, room.h * 0.62, room.w / w)
  const size = set ?? Math.max(auto, MIN_MM * 0.6)
  return { size, lines: [{ scale: 1, words, w }], space, byLines: [], bySize: 0, ok: w * size <= room.w + 1e-6 && size <= room.h }
}

/* ---- designs ---- */
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
export const LIMITS = { zoom: [0.1, 10], scale: [0.3, 8], text: [1, 40], shift: [-500, 500], total: [1, 9999] }
const plate = more => ({ on: true, img: null, shape: 'pill', pos: 'center', at: 'bottom', scale: 1, dx: 0, dy: 0, alpha: 1, ...more })
const word = more => ({ ...plate(more), more: '', moreAt: 'after', moreInk: null, tld: null })

export function fresh(kind, id = newId()) {
  const base = { id, kind, name: kind === 'image' ? 'Bild' : 'Zitat', fileName: '', pos: 0, changed: 0, rot: false, cols: 1, rows: 1, brand: true, split: false, ...groundOf('white') }
  return kind === 'image'
    ? {
        ...base, size: '4x4', image: { upload: null, x: 0, y: 0, zoom: 1, flipX: false, flipY: false },
        logo: plate(groundOf('yellow')), word: word(groundOf('yellow')),
        title: { on: false, text: '', font: '', size: 3, dx: 0, dy: 0, alpha: 1, ...groundOf('yellow') },
        note: { on: false, text: '', font: 'Roboto', size: 5, align: 'center', shape: 'box', dx: 0, dy: 0, alpha: 1, ...groundOf('clear'), ink: null },
        limit: { on: false, total: 6, side: 'right', at: 'bottom', scale: 1, dx: 0, dy: 0, alpha: 1, ...groundOf('yellow') },
      }
    : {
        ...base, size: '2x8', text: '**It’s a trap!**', by: 'Ackbar, Admiral', lang: 'en', font: 'Roboto', byFont: 'Nunito', textSize: null, align: 'center', bySize: null, byAlign: 'center', dx: 0, dy: 0,
        // ink null: the plate has no ground of its own and follows the tile's ink
        logo: plate({ ...groundOf('clear'), ink: null }), word: word({ ...groundOf('clear'), ink: null }),
        emblem: { key: null, img: null, alpha: 0.14, scale: 1, cover: false, dx: 0, dy: 0, ink: null },
      }
}

const HEX = /^#[0-9a-f]{6}$/i
const RANGES = { zoom: LIMITS.zoom, scale: LIMITS.scale, size: LIMITS.text, textSize: LIMITS.text, bySize: LIMITS.text, x: LIMITS.shift, y: LIMITS.shift, dx: LIMITS.shift, dy: LIMITS.shift, alpha: [0, 1], cols: [1, MAX_GRID], rows: [1, MAX_GRID], total: LIMITS.total }
const PICKS = { shape: ['pill', 'box', 'band'], pos: ['left', 'center', 'right'], at: ['top', 'bottom'], side: ['left', 'right'], moreAt: ['before', 'after'], lang: ['en', 'de', 'none'], align: ['left', 'center', 'right'], byAlign: ['left', 'center', 'right'], ground: [...GROUNDS.map(g => g.key), 'custom'] }
const LONG = { text: 2000 }
/** `raw` laid over a fresh design, field by field, and only where it is what the field holds */
function over(base, raw) {
  if (!raw || typeof raw !== 'object') return base
  for (const [k, was] of Object.entries(base)) {
    const v = raw[k]
    if (v === undefined || k === 'kind') continue
    if (was && typeof was === 'object') over(was, v)
    else if (['bg', 'ink', 'moreInk', 'tld'].includes(k)) { if (v === null || HEX.test(v)) base[k] = v }
    else if (typeof was === 'number' || k === 'textSize' || k === 'bySize') {
      if (!Number.isFinite(v)) continue
      const [lo, hi] = RANGES[k] ?? [-Infinity, Infinity]
      base[k] = clamp(['cols', 'rows', 'total'].includes(k) ? Math.trunc(v) : v, lo, hi)
    } else if (typeof was === 'boolean') { if (typeof v === 'boolean') base[k] = v }
    else if (PICKS[k] && !PICKS[k].includes(v)) continue
    else if (typeof v === 'string') base[k] = v.slice(0, LONG[k] ?? 200)
  }
  return base
}
/** A design out of a file, made safe; null if it is none. Takes the admin editor's export too. */
export function clean(raw) {
  if (!raw || !['image', 'quote'].includes(raw.kind)) return null
  const d = fresh(raw.kind, typeof raw.id === 'string' && /^[\w-]{1,40}$/.test(raw.id) ? raw.id : newId())
  const old = !raw.word // the admin editor keeps logo and wordmark in one
  over(d, { ...raw, id: d.id })
  if (!SIZES.some(s => s.key === raw.size) || (d.kind === 'quote' && !QUOTE_SIZES.includes(d.size))) d.size = fresh(d.kind).size
  if (d.ink === null) d.ink = '#23200f'
  // from before the speaker had a face of their own: both stay in the one it was set in
  if (d.kind === 'quote' && raw.byFont === undefined) d.byFont = d.font = typeof raw.font === 'string' ? d.font : ''
  if (d.kind === 'quote' && raw.byAlign === undefined) d.byAlign = d.align
  if (old && d.kind === 'image') {
    if (raw.logo) over(d.word, raw.logo)
    d.brand = !!raw.logo?.on
    d.logo.on = d.word.on = true
    if (raw.limit) {
      d.limit.on = !!raw.limit.shown
      if (!raw.limit.ink) Object.assign(d.limit, { ground: d.logo.ground, bg: d.logo.bg, ink: d.logo.ink })
      if (!raw.limit.scale) d.limit.scale = d.logo.scale
    }
  }
  if (old && d.kind === 'quote') d.text = d.text.split('\n').map(l => l.trim() ? `**${l.trim().replace(/([*_~])/g, '\\$1')}**` : '').join('\n')
  if (d.emblem?.key && !/^\w+$/.test(d.emblem.key)) d.emblem.key = null
  return d
}
/** every upload a design uses */
export const uploadsOf = d => [d.image?.upload, d.logo.img, d.word.img, d.emblem?.img].filter(Boolean)

/* ---- file names ---- */
export const slug = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const typed = d => d.fileName.trim().replace(/\.(png|zip)$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^\.+/, '').trim()
export const autoName = d => `${d.size}${d.kind === 'image' && d.rot ? '-hoch' : ''}_${slug(d.name) || 'entwurf'}_${d.ground === 'custom' ? 'farbe' : d.ground}`
export const baseName = d => typed(d) || autoName(d)
/** a file per tile, `_row-column` where there is more than one */
export function fileNames(d) {
  const g = gridOf(d)
  return g.at.map(c => `${baseName(d)}${g.at.length > 1 ? `_${c.row + 1}-${c.col + 1}` : ''}.png`)
}
