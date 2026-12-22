/**
 * Draws a design on a canvas, in mm: the stage, the thumbnails and the printed files all come
 * from `draw`, so what is on screen is what is printed.
 */
import { EMBLEMS, emblemSvg } from './emblems.js'
import { CONDENSED, familyOf, PLASTICFOLK, quoteFonts, SYSTEM } from './fonts.js'
import { fitQuote, fitStrip, gridOf, isDark, isStrip, LOCKUP, parseMd, pictureBox } from './layout.js'
import { getUpload } from './store.js'

/* ---- pictures ---- */
const pics = new Map()
let onLoad = () => {}
export const whenLoaded = (fn) => { onLoad = fn }
export const decode = src => new Promise((ok, no) => {
  const i = new Image()
  i.onload = () => i.naturalWidth ? ok(i) : no(new Error('empty picture'))
  i.onerror = () => no(new Error('no picture'))
  i.src = src
})
/** a picture by key, or null while it loads or where there is none */
function pic(key, from) {
  if (!key) return null
  if (!pics.has(key)) {
    const slot = { img: null }
    slot.ready = from().then(async (src) => { slot.img = await decode(src) }).catch(() => { slot.failed = true }).finally(() => onLoad())
    pics.set(key, slot)
  }
  return pics.get(key).img
}
export const upload = key => pic(key, async () => {
  const blob = await getUpload(key)
  if (!blob) throw new Error('no upload')
  return URL.createObjectURL(blob)
})
export const isMissing = key => !!pics.get(key)?.failed
export const forget = key => pics.delete(key)
const mark = () => pic('mark', async () => 'img/marke.svg')
const emblemPic = (key, color) => Object.hasOwn(EMBLEMS, key)
  ? pic(`emblem:${key}:${color}`, async () => `data:image/svg+xml,${encodeURIComponent(emblemSvg(key, color))}`)
  : null
/** starts every picture of a design and waits for them */
export async function ready(d) {
  draw(document.createElement('canvas').getContext('2d'), d)
  await Promise.all([...pics.values()].map(p => p.ready))
}

/* ---- text ---- */
const EM = 100
const ruler = document.createElement('canvas').getContext('2d')
const hasSpacing = 'letterSpacing' in ruler
const fontOf = (size, family, { b, i, by } = {}) => `${i ? 'italic ' : ''}${b ? 700 : by ? 500 : 400} ${size}px ${family}`
function widthOf(text, font, spacing = 0) {
  ruler.font = font
  if (hasSpacing) ruler.letterSpacing = `${spacing * EM}px`
  return ruler.measureText(text).width / EM
}
const measurer = (family, byFamily) => (text, run) => widthOf(text, fontOf(EM, run?.by ? byFamily : family, run))
const facesOf = d => quoteFonts(d).map(f => familyOf(f, PLASTICFOLK ? CONDENSED : SYSTEM))
/** the baseline below a line's middle, in em, as a browser centres a line in its box */
function baseline(font) {
  ruler.font = font
  const m = ruler.measureText('x')
  return (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 / EM
}
/** `size` in mm; set at 100 px and scaled, since browsers round and floor small type */
function type(ctx, text, x, mid, size, family, run, color, spacing = 0) {
  const font = fontOf(EM, family, run)
  ctx.save()
  ctx.translate(x, mid + baseline(font) * size)
  ctx.scale(size / EM, size / EM)
  ctx.font = font
  if (hasSpacing) ctx.letterSpacing = `${spacing * EM}px`
  ctx.fillStyle = color
  ctx.fillText(text, 0, 0)
  if (run?.s) ctx.fillRect(0, -EM * 0.3, widthOf(text, font, spacing) * EM, EM * 0.06)
  ctx.restore()
}
const last = new Map()
/** a fit is the same until its words, room or face change; dragging asks sixty times a second */
export function fitOf(d) {
  const strip = isStrip(d)
  const room = roomOf(d)
  const key = JSON.stringify([d.text, d.by, d.lang, d.font, d.byFont, d.textSize, d.bySize, room, strip, fontRound])
  if (last.get(d.id)?.key !== key) {
    const q = { text: d.text, by: d.by, lang: d.lang, size: d.textSize, bySize: d.bySize }
    last.set(d.id, { key, fit: (strip ? fitStrip : fitQuote)(q, room, measurer(...facesOf(d))) })
  }
  return last.get(d.id).fit
}
let fontRound = 0
/** a font came in: everything measured without it is stale */
export const fontsChanged = () => { fontRound++ }

/* ---- logo, wordmark, title, edition ---- */
const TLD = { light: '#8a8474', dark: '#9c9ca6' }
const PAD = { pill: { y: 0.6, l: 0.9, r: 1.5 }, box: { y: 0.4, l: 0.45, r: 0.9 }, band: { y: 0.4, l: 0.45, r: 0.9 } }
const TRACK = -0.034

/** the logo and the wordmark as plates: one together, or one each */
function plates(d, unit) {
  if (!d.brand) return []
  const items = { logo: d.logo.on, word: d.word.on }
  if (d.split) return ['logo', 'word'].filter(p => items[p]).map(p => plateOf(d, p, [p], unit))
  const both = ['logo', 'word'].filter(p => items[p] && !(isStrip(d) && p === 'word' && items.logo))
  return both.length ? [plateOf(d, 'logo', both, unit)] : []
}
function plateOf(d, part, has, unit) {
  const p = d[part]
  const z = p.scale * unit
  const ink = p.ink ?? d.ink
  const ground = p.bg ?? (d.kind === 'quote' ? d.bg : null)
  const bits = []
  if (has.includes('logo')) {
    const img = d.logo.img ? upload(d.logo.img) : mark()
    const h = LOCKUP.mark * z
    bits.push({ img, w: img ? h * img.naturalWidth / img.naturalHeight : h, h, close: true })
  }
  if (has.includes('word')) {
    const w = d.word
    const size = LOCKUP.text * z
    const text = (t, color, gap = 0) => ({ t, color, size, gap, w: widthOf(t, fontOf(EM, SYSTEM, { b: true }), TRACK) * size, h: size })
    const more = w.more.trim() && text(w.more.trim(), w.moreInk ?? ink, 0.35 * size)
    if (more && w.moreAt === 'before') bits.unshift({ ...more, gap: 0 })
    if (w.img) {
      const img = upload(w.img)
      bits.push({ img, h: LOCKUP.text * 1.2 * z, w: img ? LOCKUP.text * 1.2 * z * img.naturalWidth / img.naturalHeight : 0 })
    } else bits.push(text('Plasticfolk', ink), text('.app', w.tld ?? TLD[isDark(ground) ? 'dark' : 'light'], 0.0001))
    if (more && w.moreAt !== 'before') bits.push(more)
  }
  // `gap` overrules the lockup's own between two bits
  const inner = bits.reduce((n, b, i) => n + b.w + (i ? b.gap || LOCKUP.gap * z : 0), 0)
  const bare = d.kind === 'quote' && !p.bg
  const pad = bare ? { y: 0, l: 0, r: 0 } : PAD[p.shape]
  // the mark sits close to an end, text wants more room there
  const end = b => b.close ? pad.l : pad.r
  const l = end(bits[0])
  return {
    part, bits, z, bg: p.bg, alpha: p.alpha, shape: p.shape, dx: p.dx, dy: p.dy, pos: p.shape === 'band' && !bare ? 'center' : p.pos, at: p.at, band: p.shape === 'band' && !bare,
    pl: l * z, w: inner + (l + end(bits.at(-1))) * z, h: Math.max(...bits.map(b => b.h)) + 2 * pad.y * z,
  }
}
const radius = (shape, h, box) => shape === 'pill' ? h / 2 : shape === 'band' ? 0 : box
function ground(ctx, r, bg, alpha, rad) {
  if (!bg) return
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.roundRect(r.x, r.y, r.w, r.h, Math.min(rad, r.h / 2, r.w / 2))
  ctx.fill()
  ctx.restore()
}
function drawPlate(ctx, p, r) {
  ground(ctx, r, p.bg, p.alpha, radius(p.shape, r.h, 0.5 * p.z))
  const inner = p.bits.reduce((n, b, i) => n + b.w + (i ? b.gap || LOCKUP.gap * p.z : 0), 0)
  let x = p.band ? r.x + (r.w - inner) / 2 : r.x + p.pl
  const mid = r.y + r.h / 2
  p.bits.forEach((b, i) => {
    if (i) x += b.gap || LOCKUP.gap * p.z
    if (b.t) type(ctx, b.t, x, mid, b.size, SYSTEM, { b: true }, b.color, TRACK)
    else if (b.img) ctx.drawImage(b.img, x, mid - b.h / 2, b.w, b.h)
    x += b.w
  })
}
function titleOf(d) {
  const t = d.title
  if (!t?.on || !t.text.trim()) return null
  const family = familyOf(t.font, SYSTEM)
  const track = t.font ? 0 : TRACK
  // the title is bold as it stands; Markdown adds italics and strokes
  const runs = parseMd(t.text)[0].runs.map(r => ({ ...r, b: true }))
  for (const r of runs) r.w = widthOf(r.t, fontOf(EM, family, r), track) * t.size
  const shape = d.logo.shape === 'pill' ? 'pill' : 'box'
  const [py, px] = t.bg ? [t.size * 0.3, t.size * (shape === 'pill' ? 0.7 : 0.45)] : [0, 0]
  return { ...t, part: 'title', runs, family, track, px, shape, w: runs.reduce((n, r) => n + r.w, 0) + 2 * px, h: t.size + 2 * py }
}
function drawTitle(ctx, d, t, r) {
  ground(ctx, r, t.bg, t.alpha, radius(t.shape, r.h, t.size * 0.25))
  let x = r.x + t.px
  for (const run of t.runs) { type(ctx, run.t, x, r.y + r.h / 2, t.size, t.family, run, t.ink ?? d.ink, t.track); x += run.w }
}

/** the free text on a picture: lines as typed, nothing wraps */
function noteOf(d) {
  const n = d.note
  if (!n?.on || !n.text.trim()) return null
  const family = familyOf(n.font, SYSTEM)
  const lines = parseMd(n.text.trim()).map(({ scale, runs }) => {
    const size = n.size * scale
    const sized = runs.map(r => ({ ...r, w: widthOf(r.t, fontOf(EM, family, r)) * size }))
    return { size, runs: sized, w: sized.reduce((sum, r) => sum + r.w, 0) }
  })
  const [py, px] = n.bg ? [n.size * 0.3, n.size * (n.shape === 'pill' ? 0.7 : 0.45)] : [0, 0]
  return { ...n, part: 'note', family, lines, px, py, w: Math.max(...lines.map(l => l.w)) + 2 * px, h: lines.reduce((sum, l) => sum + l.size * 1.15, 0) + 2 * py }
}
function drawNote(ctx, d, n, r) {
  ground(ctx, r, n.bg, n.alpha, n.size * (n.shape === 'pill' ? 0.9 : 0.25))
  const room = r.w - 2 * n.px
  let y = r.y + n.py
  for (const l of n.lines) {
    let x = r.x + n.px + { left: 0, center: (room - l.w) / 2, right: room - l.w }[n.align]
    for (const run of l.runs) { type(ctx, run.t, x, y + l.size * 0.575, l.size, n.family, run, n.ink ?? d.ink); x += run.w }
    y += l.size * 1.15
  }
}

/** a one-stud quote has its logo at the edge, sized off the tile's height */
const stripUnit = d => 0.4 * gridOf(d).h / LOCKUP.mark
const stripEdge = g => g.h * 0.22
/** the room a quote's text has, clear of what stands at its place */
function roomOf(d) {
  const g = gridOf(d)
  if (isStrip(d)) {
    const widest = Math.max(0, ...plates(d, stripUnit(d)).map(p => p.w))
    return { x: 0, y: 0, h: g.h, w: Math.max(1, g.w - 2 * (stripEdge(g) + (widest ? widest + g.h * 0.3 : 0))) }
  }
  const pad = Math.max(1.6, Math.min(g.w, g.h) * 0.07)
  const held = { top: pad, bottom: pad }
  for (const at of ['top', 'bottom']) {
    const here = plates(d, 1).filter(p => p.at === at)
    // two in one corner stand on each other, side by side they share the height
    const stacks = ['left', 'center', 'right'].map(pos => here.filter(p => p.pos === pos).reduce((n, p) => n + p.h + 0.6, 0))
    const h = Math.max(...stacks)
    if (h) held[at] = LOCKUP.foot + h - 0.6 + LOCKUP.gap * 2
  }
  return { x: pad, y: held.top, w: g.w - 2 * pad, h: Math.max(1, g.h - held.top - held.bottom) }
}

/** what lies on the design, back to front, each with its place in mm */
function parts(d) {
  const g = gridOf(d)
  const out = []
  const add = (p, x, y, w, h, paint) => {
    const r = { part: p.part, x: x + p.dx, y: y + p.dy, w, h }
    out.push({ ...r, paint: ctx => paint(ctx, r) })
  }
  if (d.kind === 'quote') {
    const e = d.emblem
    const img = e.img ? upload(e.img) : e.key ? emblemPic(e.key, e.ink ?? d.ink) : null
    if (img) {
      const aspect = img.naturalWidth / img.naturalHeight
      const h = (e.cover ? Math.max(g.h, g.w / aspect) : Math.min(g.h, g.w / aspect)) * e.scale
      const w = h * aspect
      add({ part: 'emblem', dx: e.dx, dy: e.dy }, (g.w - w) / 2, (g.h - h) / 2, w, h, (ctx, r) => {
        ctx.save()
        ctx.globalAlpha = e.alpha
        ctx.drawImage(img, r.x, r.y, r.w, r.h)
        ctx.restore()
      })
    }
    const fit = fitOf(d)
    if (fit) {
      const room = roomOf(d)
      const [family, byFamily] = facesOf(d)
      const by = s => measurer(family, byFamily)(s, { by: true }) * fit.bySize
      const heights = fit.lines.map(l => l.scale * fit.size * 1.04)
      const gap = fit.byLines.length ? fit.size * 0.35 : 0
      const h = heights.reduce((n, x) => n + x, 0) + gap + fit.byLines.length * fit.bySize * 1.1
      const strip = isStrip(d)
      // set to two sides, the text and the speaker share the whole room
      const apart = fit.byLines.length && d.byAlign !== d.align
      const w = Math.max(...fit.lines.map(l => l.w * fit.size), ...fit.byLines.map(by), apart ? room.w : 0)
      const x0 = strip ? (g.w - w) / 2 : room.x + { left: 0, center: (room.w - w) / 2, right: room.w - w }[d.align]
      add({ part: 'text', dx: d.dx, dy: d.dy }, x0, room.y + (room.h - h) / 2, w, h, (ctx, r) => {
        const from = (lw, align = d.align) => r.x + { left: 0, center: (r.w - lw) / 2, right: r.w - lw }[align]
        let y = r.y
        fit.lines.forEach((l, i) => {
          let x = from(l.w * fit.size)
          for (const word of l.words) {
            for (const p of word.pieces) { type(ctx, p.t, x, y + heights[i] / 2, fit.size * l.scale, family, p, d.ink); x += p.w * fit.size }
            x += fit.space * l.scale * fit.size
          }
          y += heights[i]
        })
        y += gap
        for (const l of fit.byLines) { type(ctx, l, from(by(l), d.byAlign), y + fit.bySize * 0.55, fit.bySize, byFamily, { by: true }, d.ink); y += fit.bySize * 1.1 }
      })
    }
    if (isStrip(d)) {
      const edge = stripEdge(g)
      const used = { left: 0, right: 0 }
      for (const p of plates(d, stripUnit(d))) {
        const side = p.pos === 'left' || (p.part === 'word' && used.right) ? 'left' : 'right'
        const x = side === 'left' ? edge + used.left : g.w - edge - used.right - p.w
        used[side] += p.w + g.h * 0.3
        add(p, x, (g.h - p.h) / 2, p.w, p.h, (ctx, r) => drawPlate(ctx, p, r))
      }
      return out
    }
  }

  const cell = (col, at) => g.at[(at === 'top' ? 0 : g.rows - 1) * g.cols + col]
  const colOf = pos => pos === 'left' ? 0 : pos === 'right' ? g.cols - 1 : Math.floor((g.cols - 1) / 2)
  // what already stands at a place, from the edge inwards
  const stacked = {}
  const dock = (p, paint) => {
    const c = cell(colOf(p.pos), p.at)
    const key = `${p.at}-${p.pos}`
    const off = stacked[key] ?? (p.band ? 0 : LOCKUP.foot)
    const w = p.band ? g.tile.w : p.w
    const x = p.band ? c.x : c.x + { left: 1.6, center: (g.tile.w - w) / 2, right: g.tile.w - 1.6 - w }[p.pos]
    stacked[key] = off + p.h + 0.6
    add(p, x, p.at === 'top' ? c.y + off : c.y + g.tile.h - off - p.h, w, p.h, paint)
  }
  const all = plates(d, 1)
  for (const p of all) dock(p, (ctx, r) => drawPlate(ctx, p, r))
  const t = titleOf(d)
  if (t) {
    // across from the logo in its row, or over it where that stands in the middle
    const l = all[0]
    const pos = !l || l.pos === 'center' ? 'center' : l.pos === 'left' ? 'right' : 'left'
    dock({ ...t, pos, at: l?.at ?? 'bottom' }, (ctx, r) => drawTitle(ctx, d, t, r))
  }
  const m = d.limit
  if (m?.on) {
    const z = m.scale
    const text = `/ ${m.total}`
    const size = LOCKUP.text * z
    // room before the slash for the copy's number by hand
    const w = widthOf(text, fontOf(EM, SYSTEM, { b: true }), TRACK) * size + 4.9 * z
    const h = size + 0.8 * z
    const c = cell(m.side === 'left' ? 0 : g.cols - 1, m.at)
    const band = all.some(p => p.band && p.at === m.at)
    const off = Math.max(stacked[`${m.at}-${m.side}`] ?? LOCKUP.foot, band ? stacked[`${m.at}-center`] : 0)
    add({ part: 'limit', dx: m.dx, dy: m.dy }, m.side === 'left' ? c.x + 1 : c.x + g.tile.w - 1 - w, m.at === 'top' ? c.y + off : c.y + g.tile.h - off - h, w, h, (ctx, r) => {
      ground(ctx, r, m.bg, m.alpha, radius(d.logo.shape, r.h, 0.5 * z))
      type(ctx, text, r.x + 4 * z, r.y + r.h / 2, size, SYSTEM, { b: true }, m.ink ?? d.ink, TRACK)
    })
  }
  const n = noteOf(d)
  if (n) add(n, (g.w - n.w) / 2, (g.h - n.h) / 2, n.w, n.h, (ctx, r) => drawNote(ctx, d, n, r))
  return out
}

/**
 * The design at the context's scale, its top left at 0/0, each tile a window on it. Gives back
 * where its parts lie, back to front. `chequer` shows where there is no ground; never in a file.
 * `whole` draws over the joints, as one picture.
 */
export function draw(ctx, d, { chequer = 0, whole = false } = {}) {
  const g = gridOf(d)
  const img = d.kind === 'image' ? upload(d.image.upload) : null
  const box = img && pictureBox(g, img.naturalWidth / img.naturalHeight, d.image)
  const list = parts(d)
  ctx.imageSmoothingQuality = 'high'
  for (const c of whole ? [{ x: 0, y: 0 }] : g.at) {
    const { w, h } = whole ? g : g.tile
    ctx.save()
    ctx.beginPath()
    ctx.rect(c.x, c.y, w, h)
    ctx.clip()
    if (d.bg) { ctx.fillStyle = d.bg; ctx.fillRect(c.x, c.y, w, h) }
    else if (chequer) {
      ctx.fillStyle = '#f7f5ef'
      ctx.fillRect(c.x, c.y, g.tile.w, g.tile.h)
      ctx.fillStyle = '#e4e0d6'
      for (let y = 0; y * chequer < g.tile.h; y++) for (let x = y % 2; x * chequer < g.tile.w; x += 2) ctx.fillRect(c.x + x * chequer, c.y + y * chequer, chequer, chequer)
    }
    if (img) {
      ctx.save()
      ctx.translate(box.x + box.w / 2, box.y + box.h / 2)
      ctx.scale(d.image.flipX ? -1 : 1, d.image.flipY ? -1 : 1)
      ctx.drawImage(img, -box.w / 2, -box.h / 2, box.w, box.h)
      ctx.restore()
    }
    for (const p of list) p.paint(ctx)
    ctx.restore()
  }
  return { list, box }
}
