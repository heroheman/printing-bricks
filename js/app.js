/** The editor: the open design, its history and saving, the stage, and the panels around it. */
import { btn, field, ground, h, ink, live, row, scope, seg, slider, sync, toggle, when } from './controls.js'
import { decode, draw, fitOf, fontsChanged, forget, isMissing, ready, whenLoaded } from './draw.js'
import { EMBLEMS, emblemSvg } from './emblems.js'
import { save, withDpi, zip } from './files.js'
import { cleanFont, FONTS, loadFont, PLASTICFOLK, quoteFonts, STAND_IN } from './fonts.js'
import { icon } from './icons.js'
import { baseName, autoName, clamp, clean, fileNames, fresh, gridOf, isDark, isStrip, LIMITS, MAX_GRID, newId, PRINT_DPI, PX_MM, round, sizeOf, SIZES, sizesOf, uploadsOf, wholeScale } from './layout.js'
import * as store from './store.js'

const $ = id => document.getElementById(id)
const KINDS = { image: 'Bild', quote: 'Zitat' }
const copy = x => structuredClone(x)
const isImage = () => cur.kind === 'image'

/* ---- the open design, saving, history ---- */
let designs = []
let cur = start('image')
let sel = null // the part last pressed: 'pic', 'text', 'logo', 'word', 'title', 'note', 'limit', 'emblem'
let past = [] // snapshots of the open design, `now` the one on screen
let now = 0
let saveTimer
let noteTimer
let saveState = ''

/** a new design, with the logo and wordmark used last */
function start(kind) {
  const d = fresh(kind)
  const brand = store.note.get('brand')
  if (typeof brand?.logo === 'string') d.logo.img = brand.logo
  if (typeof brand?.word === 'string') d.word.img = brand.word
  return d
}
/** after every change to the open design; the first one puts a new design on the shelf */
function changed() {
  cur.changed = Date.now()
  if (!designs.includes(cur)) {
    cur.pos = Math.min(0, ...designs.map(d => d.pos)) - 1
    designs.unshift(cur)
    store.note.set('open', cur.id)
    drawShelf()
  }
  saveState = 'Speichert …'
  clearTimeout(saveTimer)
  saveTimer = setTimeout(flush, 300)
  clearTimeout(noteTimer)
  noteTimer = setTimeout(remember, 350)
  refresh()
}
async function put(d) {
  try {
    await store.putDesign(copy(d))
    return true
  } catch {
    toast('Speichern fehlgeschlagen. Ist der Speicher voll? Eine Sicherung hilft.', null, true)
    return false
  }
}
async function flush() {
  clearTimeout(saveTimer)
  saveTimer = undefined
  if (!designs.includes(cur)) return
  const ok = await put(cur)
  if (saveTimer) return
  saveState = ok ? 'Gespeichert' : 'Nicht gespeichert'
  sync()
}
function remember() {
  clearTimeout(noteTimer)
  noteTimer = undefined
  const shot = JSON.stringify({ ...cur, changed: 0 })
  if (past[now] === shot) return
  past = [...past.slice(Math.max(0, now - 98), now + 1), shot]
  now = past.length - 1
  sync()
}
function step(n) {
  if (noteTimer) remember()
  if (!past[now + n]) return
  now += n
  const back = JSON.parse(past[now])
  for (const k of Object.keys(cur)) delete cur[k]
  Object.assign(cur, back)
  changed()
  clearTimeout(noteTimer)
  noteTimer = undefined
  fonts(cur)
}
function show(d) {
  if (saveTimer) void flush()
  clearTimeout(noteTimer)
  noteTimer = undefined
  cur = d
  sel = null
  view = 1
  past = [JSON.stringify({ ...d, changed: 0 })]
  now = 0
  saveState = designs.includes(d) ? 'Gespeichert' : ''
  if (designs.includes(d)) store.note.set('open', d.id)
  fonts(d)
  pickTab(d.kind === 'image' ? 'picture' : 'text')
  drawTabs()
  drawShelf()
  closeShelf()
  refresh()
}
const set = (o, k) => (v) => { o()[k] = v; changed() }

/* ---- messages ---- */
function toast(text, undo, bad) {
  const el = h('div', { class: `toast ${bad ? 'is-bad' : ''}` }, h('span', {}, text),
    undo && btn({ text: 'Rückgängig', class: 'is-ghost', onclick: () => { el.remove(); undo() } }),
    btn({ icon: 'x', label: 'Schließen', class: 'is-ghost', onclick: () => el.remove() }))
  $('toasts').append(el)
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove()
  setTimeout(() => el.remove(), undo || bad ? 9000 : 4000)
}

/* ---- fonts ---- */
async function fonts(d) {
  const [text, by] = d.kind === 'quote' ? quoteFonts(d) : []
  const all = await Promise.all([loadFont(text, d.text), loadFont(by, d.by), loadFont(d.title?.font, d.title?.text), loadFont(d.note?.on ? d.note.font : '', d.note?.text)])
  fontsChanged()
  refresh()
  drawThumbs()
  return all.every(Boolean)
}
document.fonts.addEventListener('loadingdone', () => { fontsChanged(); refresh(); drawThumbs() })

function fontPicker(o, k = 'font', label = 'Schriftart', none = 'Standard', standIn = '') {
  const own = h('option', {}, '')
  const base = h('option', { value: '' }, none)
  const pick = h('select', { class: 'field', 'aria-label': label },
    base, own,
    Object.entries(FONTS).map(([name, list]) => h('optgroup', { label: name }, list.map(f => h('option', { value: f }, f)))),
    h('option', { value: '?' }, 'Andere Google-Schrift …'))
  const known = Object.values(FONTS).flat()
  const name = h('input', { class: 'field', 'aria-label': 'Name der Google-Schrift', placeholder: 'Name bei Google Fonts', autocomplete: 'off' })
  const use = async (font) => {
    const [d, old] = [cur, o()[k]]
    o()[k] = font
    changed()
    const [ok] = await Promise.all([loadFont(font), fonts(d)])
    if (ok || cur !== d || o()[k] !== font) return
    toast(navigator.onLine ? `„${font}“ gibt es bei Google Fonts nicht` : 'Ohne Internet lassen sich keine Schriften laden', null, true)
    o()[k] = old
    changed()
  }
  const more = h('form', { class: 'pair', hidden: true, onsubmit: (e) => {
    e.preventDefault()
    const font = cleanFont(name.value)
    if (font) { more.hidden = true; name.value = ''; void use(font) }
  } }, name, h('button', { class: 'btn', type: 'submit' }, 'Laden'))
  pick.addEventListener('change', () => {
    more.hidden = pick.value !== '?'
    if (more.hidden) void use(pick.value)
    else name.focus()
  })
  live(() => {
    const f = o()[k] || standIn
    base.hidden = base.disabled = !!standIn
    own.hidden = own.disabled = !f || known.includes(f)
    own.value = own.textContent = own.hidden ? '' : f
    if (more.hidden) pick.value = f
  })
  return h('div', { class: 'stack' }, pick, more)
}

/* ---- pictures ---- */
/** An SVG without a size of its own is drawn small or not at all: it gets one off its viewBox. */
async function sized(file) {
  if (file.type !== 'image/svg+xml') return file
  const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml')
  const svg = doc.documentElement
  const box = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  const [w, ht] = box?.length === 4 ? box.slice(2) : [Number.parseFloat(svg.getAttribute('width')), Number.parseFloat(svg.getAttribute('height'))]
  if (!(w > 0 && ht > 0)) throw new Error('no size')
  if (box?.length !== 4) svg.setAttribute('viewBox', `0 0 ${w} ${ht}`)
  svg.setAttribute('width', w / Math.max(w, ht) * 2000)
  svg.setAttribute('height', ht / Math.max(w, ht) * 2000)
  return new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' })
}
async function keepUpload(file) {
  try {
    const blob = await sized(file)
    const url = URL.createObjectURL(blob)
    try { await decode(url) } finally { URL.revokeObjectURL(url) }
    const key = newId()
    await store.putUpload(key, blob)
    void navigator.storage?.persist?.()
    return key
  } catch (e) {
    toast(e?.name === 'QuotaExceededError' ? 'Kein Platz mehr im Browser-Speicher' : 'Das Bild lässt sich nicht lesen', null, true)
    return null
  }
}
function choose(accept, done) {
  const input = h('input', { type: 'file', accept, onchange: () => { if (input.files[0]) void done(input.files[0]) } })
  input.click()
}
async function setPicture(file) {
  const key = await keepUpload(file)
  if (!key) return
  if (!isImage()) show(start('image'))
  Object.assign(cur.image, { upload: key, x: 0, y: 0, zoom: 1, flipX: false, flipY: false })
  if (cur.name === 'Bild' && file.name) cur.name = file.name.replace(/\.\w+$/, '').slice(0, 60)
  changed()
}
const choosePicture = () => choose('image/*', setPicture)
async function pastePicture() {
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find(t => t.startsWith('image/'))
      if (type) return void setPicture(await item.getType(type))
    }
    toast('Kein Bild in der Zwischenablage')
  } catch {
    toast('Der Browser gibt die Zwischenablage nicht frei. Strg+V geht trotzdem.', null, true)
  }
}
const imageIn = list => [...(list ?? [])].find(f => f.type.startsWith('image/'))
document.addEventListener('paste', (e) => {
  const file = imageIn(e.clipboardData?.files)
  if (file) { e.preventDefault(); void setPicture(file) }
})
document.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() })
document.addEventListener('drop', (e) => {
  if (!e.dataTransfer.types.includes('Files')) return
  e.preventDefault()
  const file = imageIn(e.dataTransfer.files)
  if (file) void setPicture(file)
})

/* ---- moving and scaling a part ---- */
/** what holds a part's place and size, and under which names */
const HOLD = {
  pic: () => ({ o: cur.image, x: 'x', y: 'y', z: 'zoom', range: LIMITS.zoom }),
  text: () => ({ o: cur, x: 'dx', y: 'dy', z: 'textSize', range: LIMITS.text, size: fitOf(cur)?.size }),
  title: () => ({ o: cur.title, x: 'dx', y: 'dy', z: 'size', range: LIMITS.text }),
  note: () => ({ o: cur.note, x: 'dx', y: 'dy', z: 'size', range: LIMITS.text }),
}
const hold = part => HOLD[part]?.() ?? { o: cur[part], x: 'dx', y: 'dy', z: 'scale', range: LIMITS.scale }
const target = () => sel ?? (isImage() ? cur.image.upload && 'pic' : 'text')
const sizeNow = (part) => { const p = hold(part); return p.o[p.z] ?? p.size ?? 1 }
function moveTo(part, x, y) {
  const p = hold(part)
  p.o[p.x] = round(clamp(x, ...LIMITS.shift))
  p.o[p.y] = round(clamp(y, ...LIMITS.shift))
  changed()
}
const moveBy = (part, dx, dy) => { const p = hold(part); moveTo(part, p.o[p.x] + dx, p.o[p.y] + dy) }
function scaleTo(part, n) {
  const p = hold(part)
  p.o[p.z] = round(clamp(n, ...p.range))
  changed()
}
const nudges = part => h('div', { class: 'pair' },
  h('div', { class: 'seg', role: 'group', 'aria-label': 'Verschieben' }, [['left', -1, 0, 'Nach links'], ['up', 0, -1, 'Nach oben'], ['down', 0, 1, 'Nach unten'], ['right', 1, 0, 'Nach rechts']].map(([way, x, y, label]) =>
    btn({ icon: `arrow-${way}`, label, onclick: () => moveBy(part(), x * (part() === 'pic' ? 1 : 0.25), y * (part() === 'pic' ? 1 : 0.25)) }))),
  when(() => { const p = hold(part()); return p.o[p.x] || p.o[p.y] }, btn({ icon: 'rotate-ccw', label: 'Zurück an seinen Platz', class: 'is-ghost', onclick: () => moveTo(part(), 0, 0) })))
function select(part) {
  sel = part
  if (part === 'logo' || part === 'word') plateTab = part
  const tab = { pic: 'picture', word: 'logo' }[part] ?? part
  if (tab) pickTab(tab)
  refresh()
}

/* ---- the stage ---- */
let view = 1
let k = 10 // CSS px per mm
let drawn = { list: [] }
const VIEW_MAX = 8
const canvas = h('canvas', { role: 'img' })
const ctx = canvas.getContext('2d')
const grip = h('span', { class: 'grip', title: 'Größe ziehen' })
const ring = h('div', { class: 'ring', hidden: true }, grip)
const guides = { x: h('i', { class: 'guide is-x', hidden: true }), y: h('i', { class: 'guide is-y', hidden: true }) }
const design = h('div', { class: 'design' }, canvas, guides.x, guides.y, ring)
const area = h('div', { class: 'area', tabindex: 0, 'aria-label': 'Entwurf. Pfeiltasten verschieben, Plus und Minus ändern die Größe.' })

function buildStage() {
  const SIDES = { top: ['oben', 'rows'], left: ['links', 'cols'], right: ['rechts', 'cols'], bottom: ['unten', 'rows'] }
  const adders = Object.entries(SIDES).map(([side, [where, axis]]) => when(isImage, h('div', { class: `adder at-${side}` },
    h('button', { type: 'button', class: 'plus', title: `Fliesen ${where} anfügen`, 'aria-label': `Fliesen ${where} anfügen`, onclick: () => { cur[axis] = Math.min(MAX_GRID, cur[axis] + 1); changed() } }, '+'),
    when(() => cur[axis] > 1, h('button', { type: 'button', class: 'less', title: `Fliesen ${where} entfernen`, 'aria-label': `Fliesen ${where} entfernen`, onclick: () => { cur[axis]--; changed() } }, '−')))))
  live(() => adders.forEach((el, i) => { el.firstChild.disabled = cur[Object.values(SIDES)[i][1]] >= MAX_GRID }))
  const ruler = h('span', { class: 'ruler' })
  live(() => {
    const g = gridOf(cur)
    ruler.textContent = `${g.at.length > 1 ? `${g.cols} × ${g.rows} · ` : ''}${sizeOf(cur.size).label} · ${g.w.toFixed(1)} × ${g.h.toFixed(1)} mm`.replaceAll('.', ',')
  })
  const warn = h('span', { class: 'warn', role: 'status' })
  live(() => {
    const text = isImage() ? (isMissing(cur.image.upload) ? 'Bild fehlt' : '') : fitOf(cur)?.ok === false ? 'Text zu groß' : ''
    if (warn.textContent !== text) warn.textContent = text
  })
  const pct = btn({ text: '100 %', class: 'viewnum', title: 'Ganz zeigen', 'aria-label': 'Ganz zeigen', onclick: () => { view = 1; refresh() } })
  live(() => { pct.textContent = `${Math.round(view * 100)} %` })
  area.append(
    h('div', { class: 'scroll' }, h('div', { class: 'frame' }, adders, design)),
    // a text on the bare tile is a design too, the button would lie on it
    when(() => isImage() && (cur.image.upload ? isMissing(cur.image.upload) : !(cur.note.on && cur.note.text.trim())), h('div', { class: 'empty' }, btn({ text: 'Bild hochladen', icon: 'image-up', class: 'is-main', onclick: choosePicture }))))
  const status = h('div', { class: 'status' }, ruler, warn, h('div', { class: 'seg' },
      btn({ icon: 'minus', label: 'Ansicht verkleinern', disabled: () => view <= 1, onclick: () => viewBy(1 / 1.25) }), pct,
      btn({ icon: 'plus', label: 'Ansicht vergrößern', disabled: () => view >= VIEW_MAX, onclick: () => viewBy(1.25) })))
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Fliesengröße' }, SIZES.map(s =>
    when(() => sizesOf(cur.kind).includes(s), btn({ text: s.label, pressed: () => cur.size === s.key, onclick: () => { cur.size = s.key; changed() } }))))
  $('stage').append(area, status, h('div', { class: 'under' }, chips,
    when(isImage, btn({ text: 'Drehen', icon: 'rotate-cw', class: 'turn', pressed: () => cur.rot, onclick: () => { cur.rot = !cur.rot; changed() } }))))

  // the row scrolls sideways, so the size in use is brought into sight when it changes
  let seen
  live(() => {
    const at = `${cur.id} ${cur.size}`
    if (seen === at) return
    seen = at
    const chip = chips.querySelector('[aria-pressed="true"]')
    if (chip) chips.scrollTo({ left: chip.offsetLeft - chips.offsetLeft - (chips.clientWidth - chip.offsetWidth) / 2 })
  })

  new ResizeObserver(refresh).observe(area)
  const scroll = area.firstChild
  scroll.addEventListener('wheel', (e) => {
    // a pinched trackpad arrives as a wheel with ctrl held: that zooms the view
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); viewBy(e.deltaY < 0 ? 1.08 : 1 / 1.08); return }
    if (view > 1 || !isImage() || !cur.image.upload || !e.target.closest('.design')) return
    e.preventDefault()
    scaleTo('pic', cur.image.zoom * (e.deltaY < 0 ? 1.05 : 1 / 1.05))
  }, { passive: false })
  scroll.addEventListener('pointerdown', (e) => { if (!e.target.closest('.design, .adder')) { sel = null; refresh() } })
  area.addEventListener('keydown', onKey)
  gestures()
}
const viewBy = (f) => { view = clamp(view * f, 1, VIEW_MAX); refresh() }

function onKey(e) {
  if (e.target !== area || e.metaKey || e.ctrlKey || e.altKey) return
  if (e.key === 'Escape') { sel = null; refresh(); return }
  const part = target()
  if (!part) return
  const n = part === 'pic' ? (e.shiftKey ? 2 : 0.5) : (e.shiftKey ? 1 : 0.25)
  const act = {
    'ArrowLeft': () => moveBy(part, -n, 0), 'ArrowRight': () => moveBy(part, n, 0), 'ArrowUp': () => moveBy(part, 0, -n), 'ArrowDown': () => moveBy(part, 0, n),
    '+': () => scaleTo(part, sizeNow(part) * 1.05), '-': () => scaleTo(part, sizeNow(part) / 1.05),
  }[e.key]
  if (act) { e.preventDefault(); act() }
}

/** one finger or the mouse moves a part, two fingers or the grip scale it */
function gestures() {
  const fingers = new Map()
  let drag = null
  let pinch = null
  const mm = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / k, (e.clientY - r.top) / k] }
  const span = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1 }
  design.addEventListener('pointerdown', (e) => {
    if (e.button) return
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    design.setPointerCapture(e.pointerId)
    if (fingers.size === 2) {
      const part = target()
      drag = null
      if (part) pinch = { part, span: span(), size: sizeNow(part) }
      return
    }
    const [x, y] = mm(e)
    if (e.target === grip && sel) {
      const r = ringBox()
      const mid = [r.x + r.w / 2, r.y + r.h / 2]
      pinch = { part: sel, mid, span: Math.hypot(x - mid[0], y - mid[1]) || 1, size: sizeNow(sel) }
      return
    }
    const slack = (e.pointerType === 'touch' ? 12 : 4) / k
    const hit = drawn.list.findLast(p => x >= p.x - slack && x <= p.x + p.w + slack && y >= p.y - slack && y <= p.y + p.h + slack)
    const part = hit?.part ?? (cur.image?.upload ? 'pic' : null)
    select(part)
    if (!part) return
    const p = hold(part)
    drag = { part, x, y, ox: p.o[p.x], oy: p.o[p.y], mid: hit && [hit.x + hit.w / 2, hit.y + hit.h / 2] }
  })
  design.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const [x, y] = mm(e)
    if (pinch) {
      const d = pinch.mid ? Math.hypot(x - pinch.mid[0], y - pinch.mid[1]) : fingers.size === 2 ? span() : null
      if (d) scaleTo(pinch.part, pinch.size * d / pinch.span)
      return
    }
    if (!drag) return
    let [dx, dy] = [x - drag.x, y - drag.y]
    if (Math.hypot(dx, dy) * k < 3 && !drag.moved) return // a click is not a move
    drag.moved = true
    if (drag.mid) {
      // a part catches on the middle of the design
      const g = gridOf(cur)
      const near = (n, mid) => Math.abs(n - mid) * k < 6
      const [cx, cy] = [near(drag.mid[0] + dx, g.w / 2), near(drag.mid[1] + dy, g.h / 2)]
      if (cx) dx = g.w / 2 - drag.mid[0]
      if (cy) dy = g.h / 2 - drag.mid[1]
      guides.x.hidden = !cx
      guides.y.hidden = !cy
    }
    moveTo(drag.part, drag.ox + dx, drag.oy + dy)
  })
  const end = (e) => {
    fingers.delete(e.pointerId)
    drag = pinch = null
    guides.x.hidden = guides.y.hidden = true
  }
  design.addEventListener('pointerup', end)
  design.addEventListener('pointercancel', end)
}
/** the selected part's box, cut to the design so its grip stays in reach */
function ringBox() {
  const p = sel === 'pic' ? drawn.box : drawn.list.findLast(x => x.part === sel)
  if (!p) return null
  const g = gridOf(cur)
  const [x, y] = [clamp(p.x, 0, g.w), clamp(p.y, 0, g.h)]
  const [w, ht] = [clamp(p.x + p.w, 0, g.w) - x, clamp(p.y + p.h, 0, g.h) - y]
  return w > 0 && ht > 0 ? { x, y, w, h: ht } : null
}

let frame = 0
const refresh = () => { frame ||= requestAnimationFrame(paint) }
function paint() {
  frame = 0
  const g = gridOf(cur)
  // the room for the adders, or just some air
  const room = phone.matches ? (isImage() ? 88 : 28) : isImage() ? 128 : 56
  const fit = Math.min(40, Math.max(60, area.clientWidth - room) / g.w, Math.max(60, area.clientHeight - room) / g.h)
  k = fit * view
  const [w, ht] = [g.w * k, g.h * k]
  // ponytail: one canvas for the whole view, held to 12 megapixels (iOS stops at 16), so it softens
  // far zoomed in; draw only the visible part if that ever matters
  const ratio = Math.min(devicePixelRatio || 1, Math.sqrt(12e6 / (w * ht)))
  canvas.width = Math.round(w * ratio)
  canvas.height = Math.round(ht * ratio)
  design.style.width = `${w}px`
  design.style.height = `${ht}px`
  ctx.setTransform(canvas.width / g.w, 0, 0, canvas.height / g.h, 0, 0)
  drawn = draw(ctx, cur, { chequer: 10 / k })
  const r = sel && ringBox()
  ring.hidden = !r
  if (r) Object.assign(ring.style, { left: `${r.x * k}px`, top: `${r.y * k}px`, width: `${r.w * k}px`, height: `${r.h * k}px` })
  design.classList.toggle('can-move', !!target())
  canvas.setAttribute('aria-label', `${KINDS[cur.kind]} auf ${sizeOf(cur.size).label}`)
  sync()
  thumb(cur)
}
whenLoaded(() => { refresh(); drawThumbs() })

/* ---- the shelf ---- */
const thumbs = new Map()
function thumb(d) {
  const el = thumbs.get(d.id)
  if (!el) return
  const g = gridOf(d)
  el.nextSibling.lastChild.textContent = `${KINDS[d.kind]} · ${g.at.length > 1 ? `${g.cols} × ${g.rows} · ` : ''}${sizeOf(d.size).label}`
  const z = Math.min(el.width / g.w, el.height / g.h)
  const c = el.getContext('2d')
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.clearRect(0, 0, el.width, el.height)
  c.setTransform(z, 0, 0, z, (el.width - g.w * z) / 2, (el.height - g.h * z) / 2)
  draw(c, d, { chequer: 10 / z })
}
let thumbFrame = 0
const drawThumbs = () => { thumbFrame ||= requestAnimationFrame(() => { thumbFrame = 0; designs.forEach(thumb) }) }
const list = h('ul', { class: 'saved' })
function buildShelf() {
  let from = null
  $('shelf').append(
    h('div', { class: 'shelfhead' }, h('h2', {}, 'Neu'), btn({ icon: 'x', label: 'Projekte schließen', class: 'is-ghost shelfclose', onclick: closeShelf })),
    h('div', { class: 'kinds' }, btn({ text: 'Bild', icon: 'image', onclick: () => show(start('image')) }), btn({ text: 'Zitat', icon: 'quote', onclick: () => show(start('quote')) })),
    h('h2', {}, 'Projekte'), list,
    h('div', { class: 'io' },
      btn({ text: 'Sichern', icon: 'download', class: 'is-ghost', title: 'Alle Projekte als Datei sichern', disabled: () => !designs.length, onclick: exportAll }),
      btn({ text: 'Einlesen', icon: 'upload', class: 'is-ghost', title: 'Projekte aus einer Sicherung einlesen', onclick: () => choose('application/json,.json', importAll) })))
  // ponytail: sorted with the mouse only, touch keeps the newest first
  const item = e => e.target.closest('li[data-id]')
  list.addEventListener('dragstart', (e) => { from = item(e)?.dataset.id; e.dataTransfer.effectAllowed = 'move' })
  list.addEventListener('dragover', (e) => {
    if (!from) return
    e.preventDefault()
    for (const li of list.children) li.classList.toggle('is-over', li === item(e) && li.dataset.id !== from)
  })
  list.addEventListener('dragend', () => { from = null; for (const li of list.children) li.classList.remove('is-over') })
  list.addEventListener('drop', (e) => {
    const to = item(e)?.dataset.id
    if (!from || !to || from === to) return
    e.preventDefault()
    const at = id => designs.findIndex(d => d.id === id)
    const target = at(to)
    designs.splice(target, 0, ...designs.splice(at(from), 1))
    designs.forEach((d, i) => { if (d.pos !== i) { d.pos = i; void put(d) } })
    drawShelf()
  })
}
function drawShelf() {
  thumbs.clear()
  list.replaceChildren(...designs.map((d) => {
    const pic = h('canvas', { width: 104, height: 84 })
    thumbs.set(d.id, pic)
    return h('li', { 'data-id': d.id, draggable: true, class: d === cur ? 'is-on' : '' },
      h('button', { type: 'button', class: 'open', 'aria-current': d === cur ? 'true' : null, onclick: () => show(d) }, pic,
        h('span', { class: 'meta' }, h('strong', {}, d.name || 'Ohne Namen'), h('small'))),
      btn({ icon: 'copy', label: `${d.name} duplizieren`, class: 'is-ghost', onclick: () => duplicate(d) }),
      btn({ icon: 'trash-2', label: `${d.name} löschen`, class: 'is-ghost', onclick: () => remove(d) }))
  }))
  if (!designs.length) list.append(h('li', { class: 'none' }, 'Noch keine Projekte'))
  drawThumbs()
}
function duplicate(d) {
  const twin = { ...copy(d), id: newId(), name: `${d.name} (Kopie)`, fileName: '', pos: Math.min(...designs.map(x => x.pos)) - 1 }
  designs.unshift(twin)
  void put(twin)
  show(twin)
}
async function remove(d) {
  if (saveTimer) await flush()
  const at = designs.indexOf(d)
  designs.splice(at, 1)
  try { await store.deleteDesign(d.id) } catch { toast('Löschen fehlgeschlagen', null, true) }
  if (d === cur) show(designs[Math.min(at, designs.length - 1)] ?? start('image'))
  else drawShelf()
  sync()
  toast(`„${d.name}“ gelöscht`, () => { designs.splice(at, 0, d); void put(d); show(d) })
}
const wide = matchMedia('(min-width: 1100px)')
const phone = matchMedia('(max-width: 760px)')
let shelfFrom = null
function openShelf() {
  shelfFrom = document.activeElement
  $('shelf').classList.add('is-open')
  $('scrim').hidden = false
  $('shelf').querySelector('.shelfclose').focus()
  for (const id of ['bar', 'stage', 'insp', 'tabs']) $(id).inert = true
}
function closeShelf() {
  if (!$('shelf').classList.contains('is-open')) return
  $('shelf').classList.remove('is-open')
  $('scrim').hidden = true
  for (const id of ['bar', 'stage', 'insp', 'tabs']) $(id).inert = false
  shelfFrom?.focus()
}
$('scrim').addEventListener('click', closeShelf)
wide.addEventListener('change', closeShelf)

/* ---- backup ---- */
const dataUrl = blob => new Promise((ok, no) => {
  const r = new FileReader()
  r.onload = () => ok(r.result)
  r.onerror = () => no(r.error)
  r.readAsDataURL(blob)
})
async function exportAll() {
  try {
    if (saveTimer) await flush()
    const uploads = {}
    for (const key of new Set(designs.flatMap(uploadsOf))) {
      const blob = await store.getUpload(key)
      if (blob) uploads[key] = await dataUrl(blob)
    }
    save(new Blob([JSON.stringify({ designs, uploads })], { type: 'application/json' }), `fliesen-projekte-${new Date().toISOString().slice(0, 10)}.json`)
  } catch { toast('Die Sicherung ist fehlgeschlagen', null, true) }
}
/** a backup back in; the Plasticfolk print editor's own export opens as well */
async function importAll(file) {
  let raw
  try { raw = JSON.parse(await file.text()) } catch { /* said below */ }
  const got = Array.isArray(raw?.designs) ? raw.designs.map(clean).filter(Boolean) : []
  if (!got.length) { toast('In dieser Datei sind keine Projekte', null, true); return }
  let n = 0
  try {
    const keys = {}
    for (const [key, url] of Object.entries(raw.uploads ?? {})) {
      if (typeof url !== 'string' || !url.startsWith('data:image/')) continue
      keys[key] = newId()
      await store.putUpload(keys[key], await (await fetch(url)).blob())
    }
    const moved = key => keys[key] ?? null
    for (const d of got) {
      const twin = designs.find(x => x.id === d.id)
      if (twin && twin.changed === d.changed) continue // here already
      if (twin) d.id = newId() // changed since: both are kept
      if (d.image) d.image.upload = moved(d.image.upload)
      if (d.emblem) d.emblem.img = moved(d.emblem.img)
      for (const p of [d.logo, d.word]) p.img = moved(p.img)
      if (!await put(d)) return
      designs.push(d)
      n++
    }
  } catch { toast('Das Einlesen ist fehlgeschlagen', null, true) }
  designs.sort((a, b) => a.pos - b.pos)
  if (n) show(got.find(d => designs.includes(d)))
  toast(n ? `${n} ${n === 1 ? 'Projekt' : 'Projekte'} eingelesen` : 'Alle Projekte sind schon da')
}

/* ---- the files ---- */
let saving = false
/** a sheet of `w` × `h` mm from `x`/`y` on as a PNG; null where the browser's canvas is too small for it */
async function sheetPng(d, { x, y, w, h: ht }, scale, whole) {
  const sheet = h('canvas', { width: Math.round(w * scale), height: Math.round(ht * scale) })
  const c = sheet.getContext('2d')
  try {
    // past its limit a browser hands out a canvas that draws nothing, or refuses
    c.fillRect(0, 0, 1, 1)
    if (!c.getImageData(0, 0, 1, 1).data[3]) return null
    c.clearRect(0, 0, 1, 1)
    c.setTransform(sheet.width / w, 0, 0, sheet.height / ht, -x * sheet.width / w, -y * sheet.height / ht)
    draw(c, d, { whole })
    const png = await new Promise(ok => sheet.toBlob(ok, 'image/png'))
    return png && withDpi(new Uint8Array(await png.arrayBuffer()), scale * 25.4)
  } catch {
    return null
  } finally {
    sheet.width = sheet.height = 0 // iOS frees the memory only then
  }
}
/** the design's files: a PNG per tile, or with `whole` the grid as one picture */
async function download(whole = false) {
  if (saving) return
  saving = true
  sync()
  try {
    const d = copy(cur)
    const known = await fonts(cur)
    await ready(d)
    if (!known) toast('Eine Schrift fehlt, der Text steht in der Ersatzschrift', null, true)
    const g = gridOf(d)
    if (whole && g.at.length > 1) {
      let scale = wholeScale(g)
      let png = await sheetPng(d, { x: 0, y: 0, w: g.w, h: g.h }, scale, true)
      // a phone takes less than a desktop: smaller until it does, true to size all the same
      while (!png && scale > PX_MM / 8) png = await sheetPng(d, { x: 0, y: 0, w: g.w, h: g.h }, scale *= 0.7, true)
      if (!png) throw new Error('no picture')
      save(new Blob([png], { type: 'image/png' }), `${baseName(d)}_gesamt.png`)
      if (scale < PX_MM) toast(`Für ein Bild sehr groß, deshalb ${Math.round(scale * 25.4)} statt ${PRINT_DPI} dpi`)
      return
    }
    const names = fileNames(d)
    const out = []
    for (const [i, c] of g.at.entries()) {
      const png = await sheetPng(d, { x: c.x, y: c.y, w: g.tile.w, h: g.tile.h }, PX_MM)
      if (!png) throw new Error('no picture')
      out.push([names[i], png])
    }
    if (out.length === 1) save(new Blob([out[0][1]], { type: 'image/png' }), out[0][0])
    else save(new Blob([zip(out)], { type: 'application/zip' }), `${baseName(d)}.zip`)
  } catch {
    toast('Die Druckdatei ließ sich nicht erzeugen. Große Fliesen brauchen einen Rechner.', null, true)
  } finally {
    saving = false
    sync()
  }
}
const many = () => gridOf(cur).at.length > 1

/* ---- the top bar ---- */
function buildBar() {
  const name = field('Name des Projekts', () => cur.name, (v) => { cur.name = v; changed(); const el = list.querySelector('.is-on strong'); if (el) el.textContent = v || 'Ohne Namen' }, { class: 'field name', maxlength: 80 })
  const state = h('span', { class: 'state' })
  live(() => { state.textContent = saveState; state.classList.toggle('is-ok', saveState === 'Gespeichert') })
  const dl = btn({ text: ' ', icon: 'download', class: 'is-main dl', disabled: () => saving, onclick: () => download() })
  const one = when(many, btn({ text: 'Ein Bild', icon: 'image', class: 'one', title: 'Alle Fliesen als ein Bild laden', disabled: () => saving, onclick: () => download(true) }))
  live(() => {
    const n = gridOf(cur).at.length
    const text = saving ? 'Erzeugt …' : n > 1 ? `${n} PNG als ZIP` : 'PNG laden'
    dl.lastChild.textContent = text
    dl.setAttribute('aria-label', text)
  })
  $('bar').append(
    btn({ icon: 'menu', label: 'Projekte', class: 'is-ghost menu', onclick: openShelf }),
    h('img', { src: 'img/marke.svg', alt: '', class: 'mark', width: 28, height: 28 }), h('h1', {}, 'Fliesen-Editor'), name, state, h('span', { class: 'grow' }),
    h('div', { class: 'seg' }, btn({ icon: 'undo-2', label: 'Rückgängig', disabled: () => !now && !noteTimer, onclick: () => step(-1) }), btn({ icon: 'redo-2', label: 'Wiederholen', disabled: () => now >= past.length - 1, onclick: () => step(1) })), one, dl)
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeShelf()
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return
  const key = e.key.toLowerCase()
  if (key === 'z' || key === 'y') { e.preventDefault(); step(key === 'y' || e.shiftKey ? 1 : -1) }
  if (key === 's') { e.preventDefault(); void download() }
})

/* ---- the inspector ---- */
const sections = []
let tab = 'picture'
let plateTab = 'logo'
const folded = new Set(store.note.get('folded') ?? [])
/** a section folds by its title and stays as it was left; on a phone the tabs show one at a time */
function section(id, name, title, kind, build, on) {
  scope(() => !kind || cur.kind === kind, () => {
    const body = h('div', { class: 'body', id: `sec-${id}` })
    const head = h('button', { type: 'button', class: 'fold', 'aria-controls': body.id, onclick: () => {
      if (phone.matches) return
      folded.has(id) ? folded.delete(id) : folded.add(id)
      store.note.set('folded', [...folded])
      sync()
    } }, title)
    const el = h('section', { class: 'sec', 'data-sec': id }, h('h3', {}, head, on && toggle(title, on.get, (v) => { on.set(v); folded.delete(id); changed() })), body)
    body.append(...build().filter(Boolean))
    live(() => {
      const open = phone.matches || !folded.has(id)
      head.setAttribute('aria-expanded', open)
      body.hidden = !open || (on && !on.get())
    })
    sections.push({ id, name, title, kind, el })
    $('insp').append(el)
  })
}
function pickTab(id) {
  tab = id
  for (const s of sections) s.el.classList.toggle('is-tab', s.id === id)
  for (const b of $('tabs').children) b.setAttribute('aria-current', b.dataset.tab === id)
}
function drawTabs() {
  const here = sections.filter(s => !s.kind || s.kind === cur.kind)
  for (const s of sections) s.el.hidden = !here.includes(s)
  $('tabs').replaceChildren(...here.map((s) => {
    const el = h('button', { type: 'button', class: 'tab', 'data-tab': s.id, onclick: () => {
      // the tab in use folds its panel away and leaves the room to the design
      document.body.classList.toggle('is-low', tab === s.id && !document.body.classList.contains('is-low'))
      pickTab(s.id)
      $('insp').scrollTop = 0
    } })
    el.innerHTML = icon(s.name)
    el.append(h('span', {}, s.title))
    return el
  }))
  pickTab(tab)
}

const SPOTS = [['left', 'Links'], ['center', 'Mitte'], ['right', 'Rechts']]
const ENDS = [['top', 'Oben'], ['bottom', 'Unten']]
/** picking a place puts a part there, whatever it was shifted by before */
const places = (o, spots, k) => h('div', { class: 'stack' },
  seg('Platz', spots, () => o()[k], (v) => { Object.assign(o(), { [k]: v, dx: 0 }); changed() }),
  when(() => !isStrip(cur), seg('Höhe', ENDS, () => o().at, (v) => { Object.assign(o(), { at: v, dy: 0 }); changed() })))
const scaleRow = (label, part) => row(label, slider(label, { min: LIMITS.scale[0], max: LIMITS.scale[1], view: 100, unit: '%', log: true, reset: 1 }, () => cur[part()].scale, n => scaleTo(part(), n)))

/** a textarea that takes Markdown, with buttons for those who do not know it by heart */
function editor(label, o, k) {
  const area = field(label, () => o()[k], (v) => { o()[k] = v; changed(); fontsSoon() }, { rows: 4, maxlength: 2000, class: 'field md' })
  const wrap = (mark) => {
    const { selectionStart: a, selectionEnd: b, value: v } = area
    const n = mark.length
    const has = v.slice(a - n, a) === mark && v.slice(b, b + n) === mark && (n > 1 || v[a - 2] !== '*' || v[a - 3] === '*')
    if (has) { area.setRangeText(v.slice(a, b), a - n, b + n, 'select') }
    else {
      // marks sit on the words, not on the spaces around them
      const s = v.slice(a, b)
      const [l, r] = [s.length - s.trimStart().length, s.trim() ? s.length - s.trimEnd().length : 0]
      area.setRangeText(mark + s.slice(l, s.length - r) + mark, a + l, b - r)
      area.setSelectionRange(a + l + n, b - r + n)
    }
    done()
  }
  const head = () => {
    const at = area.value.lastIndexOf('\n', area.selectionStart - 1) + 1
    const m = /^#{1,2} /.exec(area.value.slice(at))
    // none, small, large, none
    area.setRangeText(!m ? '## ' : m[0] === '## ' ? '# ' : '', at, at + (m?.[0].length ?? 0), 'end')
    done()
  }
  const done = () => { area.dispatchEvent(new Event('input')); area.focus() }
  area.addEventListener('keydown', (e) => {
    const mark = (e.metaKey || e.ctrlKey) && { b: '**', i: '*' }[e.key.toLowerCase()]
    if (mark) { e.preventDefault(); wrap(mark) }
  })
  return h('div', { class: 'mdbox' }, h('div', { class: 'mdbar', role: 'group', 'aria-label': 'Auszeichnung' },
    btn({ icon: 'bold', label: 'Fett (**Text**)', class: 'is-ghost', onclick: () => wrap('**') }),
    btn({ icon: 'italic', label: 'Kursiv (*Text*)', class: 'is-ghost', onclick: () => wrap('*') }),
    btn({ icon: 'strikethrough', label: 'Durchgestrichen (~~Text~~)', class: 'is-ghost', onclick: () => wrap('~~') }),
    btn({ icon: 'heading', label: 'Große Zeile (# Text)', class: 'is-ghost', onclick: head })), area)
}
let fontTimer
const fontsSoon = () => { clearTimeout(fontTimer); fontTimer = setTimeout(() => fonts(cur), 500) }

/** an upload of its own in place of a default; `after` hears of the new key */
function slot(label, get, set, preview) {
  const pic = h('img', { alt: '', class: 'slotpic' })
  let shown
  live(() => {
    const key = get()
    pic.hidden = !key && !preview
    if (shown === (key ?? '')) return
    shown = key ?? ''
    if (!key) { if (preview) pic.src = preview; return }
    store.getUpload(key).then((blob) => {
      if (blob && shown === key) { URL.revokeObjectURL(pic.src); pic.src = URL.createObjectURL(blob) }
    }, () => {})
  })
  return h('div', { class: 'slot' }, pic,
    btn({ text: label, icon: 'image-up', onclick: () => choose('image/*', async (f) => { const d = cur; const key = await keepUpload(f); if (key && d === cur) set(key) }) }),
    when(get, btn({ icon: 'rotate-ccw', label: 'Zurück zum Standard', class: 'is-ghost', onclick: () => set(null) })))
}
const brand = part => (key) => {
  cur[part].img = key
  store.note.set('brand', { logo: cur.logo.img, word: cur.word.img })
  changed()
}

const aligns = (label, o, k) => seg(label, [['left', 'Linksbündig', 'align-left'], ['center', 'Zentriert', 'align-center'], ['right', 'Rechtsbündig', 'align-right']], () => o()[k], set(o, k))
/** a size in mm that is null while it follows the room */
const textSize = (label, k, now, to) => row('Größe', slider(label, { min: LIMITS.text[0], max: LIMITS.text[1], unit: 'mm', digits: 1, log: true,
  auto: btn({ text: 'Auto', 'aria-label': `${label} automatisch`, pressed: () => cur[k] === null, onclick: () => { cur[k] = cur[k] === null ? round(now()) : null; changed() } }) }, () => cur[k] ?? now(), to))

function buildInspector() {
  const im = () => cur.image
  section('picture', 'image', 'Bild', 'image', () => [
    h('div', { class: 'pair' }, btn({ text: 'Hochladen', icon: 'image-up', onclick: choosePicture }), btn({ text: 'Einfügen', icon: 'clipboard-paste', onclick: pastePicture })),
    when(() => im().upload, h('div', { class: 'stack' },
      row('Größe', slider('Bildgröße', { min: LIMITS.zoom[0], max: LIMITS.zoom[1], view: 100, unit: '%', log: true, reset: 1 }, () => im().zoom, n => scaleTo('pic', n))),
      row('Versatz', nudges(() => 'pic')),
      row('Spiegeln', h('div', { class: 'seg', role: 'group', 'aria-label': 'Spiegeln' },
        btn({ icon: 'flip-horizontal-2', label: 'Horizontal spiegeln', pressed: () => im().flipX, onclick: () => { im().flipX = !im().flipX; changed() } }),
        btn({ icon: 'flip-vertical-2', label: 'Vertikal spiegeln', pressed: () => im().flipY, onclick: () => { im().flipY = !im().flipY; changed() } }))))),
  ])

  const n = () => cur.note
  section('note', 'align-center', 'Text', 'image', () => [
    editor('Text auf dem Bild', n, 'text'),
    row('Schriftart', fontPicker(n, 'font', 'Schriftart des Textes')),
    row('Größe', slider('Schriftgröße des Textes', { min: LIMITS.text[0], max: LIMITS.text[1], unit: 'mm', digits: 1, log: true, reset: 5 }, () => n().size, v => scaleTo('note', v))),
    row('Satz', aligns('Ausrichtung des Textes', n, 'align')),
    row('Versatz', nudges(() => 'note')),
    ground(n, (g) => { Object.assign(n(), g); changed() }, { fade: true, follow: () => cur.ink }),
    when(() => n().bg, row('Form', seg('Form des Textfelds', [['pill', 'Rund'], ['box', 'Eckig']], () => n().shape, set(n, 'shape')))),
  ], { get: () => n().on, set: (v) => {
    n().on = v
    // something to see and to drag from the start
    if (v && !n().text) {
      const { w, h: ht } = gridOf(cur).tile
      Object.assign(n(), { text: '**Dein Text**', size: round(clamp(Math.min(w / 7, ht * 0.4), LIMITS.text[0], 6)) })
    }
    sel = v ? 'note' : null
    void fonts(cur)
  } })

  section('text', 'type', 'Text', 'quote', () => [
    editor('Zitat', () => cur, 'text'),
    row('Schriftart', fontPicker(() => cur, 'font', 'Schriftart', 'System, schmal', STAND_IN.font)),
    textSize('Schriftgröße', 'textSize', () => fitOf(cur)?.size ?? 4, n => scaleTo('text', n)),
    when(() => !isStrip(cur), row('Satz', aligns('Ausrichtung', () => cur, 'align'))),
    row('Zeichen', seg('Anführungszeichen', [['en', '“ ”'], ['de', '„ “'], ['none', 'Ohne']], () => cur.lang, set(() => cur, 'lang'))),
    row('Versatz', nudges(() => 'text')),
    h('label', { class: 'labelled' }, 'Sprecher', field('Sprecher', () => cur.by, (v) => { cur.by = v; changed(); fontsSoon() }, { maxlength: 120 }),
      when(() => isStrip(cur) && cur.by.trim(), h('small', {}, 'Steht erst ab zwei Noppen Höhe auf der Fliese'))),
    row('Schriftart', fontPicker(() => cur, 'byFont', 'Schriftart des Sprechers', 'System, schmal', STAND_IN.byFont)),
    when(() => !isStrip(cur) && cur.by.trim(), h('div', { class: 'stack' },
      textSize('Schriftgröße des Sprechers', 'bySize', () => fitOf(cur)?.bySize || 2.5, (n) => { cur.bySize = round(clamp(n, ...LIMITS.text)); changed() }),
      row('Satz', aligns('Ausrichtung des Sprechers', () => cur, 'byAlign')))),
  ])

  const e = () => cur.emblem
  const hasEmblem = () => e().key || e().img
  section('emblem', 'sparkles', 'Emblem', 'quote', () => [
    h('div', { class: 'emblems', role: 'group', 'aria-label': 'Emblem' },
      [null, ...Object.keys(EMBLEMS)].map((key) => {
        const el = h('button', { type: 'button', class: 'emb', title: key ? EMBLEMS[key].label : 'Kein Emblem', 'aria-label': key ? EMBLEMS[key].label : 'Kein Emblem', onclick: () => { Object.assign(e(), { key, img: null }); changed() } })
        if (key) el.append(h('img', { alt: '', src: `data:image/svg+xml,${encodeURIComponent(emblemSvg(key, '#4a4a3c'))}` }))
        else el.innerHTML = icon('x')
        live(() => {
          const on = !e().img && e().key === key
          el.setAttribute('aria-pressed', on)
          el.hidden = !(PLASTICFOLK || on || !key || key === 'strawhat')
        })
        return el
      })),
    slot('Eigenes', () => e().img, (img) => { Object.assign(e(), { img, key: null }); changed() }),
    when(hasEmblem, h('div', { class: 'stack' },
      row('Stärke', slider('Stärke', { min: 0.02, max: 1, view: 100, unit: '%', reset: 0.14 }, () => e().alpha, set(e, 'alpha'))),
      scaleRow('Größe', () => 'emblem'),
      row('Lage', seg('Lage', [[false, 'Ganz'], [true, 'Füllend']], () => e().cover, set(e, 'cover'))),
      row('Versatz', nudges(() => 'emblem')),
      when(() => !e().img, ink('Farbe', () => e().ink, set(e, 'ink'), () => cur.ink)))),
  ])

  const part = () => cur.split ? plateTab : 'logo'
  const p = () => cur[part()]
  section('logo', 'badge', 'Logo', null, () => [
    h('div', { class: 'brand' },
      h('span', {}, 'Logo'), slot('Hochladen', () => cur.logo.img, brand('logo'), 'img/marke.svg'), toggle('Logo zeigen', () => cur.logo.on, set(() => cur.logo, 'on')),
      h('span', {}, 'Wortmarke'), slot('Hochladen', () => cur.word.img, brand('word')), toggle('Wortmarke zeigen', () => cur.word.on, set(() => cur.word, 'on'))),
    when(() => cur.word.on && cur.logo.on, h('label', { class: 'check' }, 'Getrennt platzieren', toggle('Logo und Wortmarke getrennt platzieren', () => cur.split, (v) => {
      cur.split = v
      // the wordmark starts out on the plate it was on
      if (v) for (const k of ['shape', 'pos', 'at', 'scale', 'dx', 'dy', 'alpha', 'ground', 'bg', 'ink']) cur.word[k] = cur.logo[k]
      sel = null
      changed()
    }))),
    when(() => cur.split, seg('Einstellungen für', [['logo', 'Logo'], ['word', 'Wortmarke']], () => plateTab, (v) => { plateTab = v; sel = v; refresh() })),
    when(() => cur.split ? p().on : cur.logo.on || cur.word.on, h('div', { class: 'stack' },
      scaleRow('Größe', part),
      row('Platz', places(p, SPOTS, 'pos')),
      row('Versatz', nudges(part)),
      row('Form', seg('Form', [['pill', 'Pille'], ['box', 'Eckig'], ['band', 'Band']], () => p().shape, v => { p().shape = v; changed() })),
      ground(p, (g) => { Object.assign(p(), g); changed() }, { fade: true, follow: () => cur.ink }),
      when(() => cur.word.on && (!cur.split || plateTab === 'word'), h('div', { class: 'stack' },
        row('Zusatz', field('Zusatz', () => cur.word.more, set(() => cur.word, 'more'), { maxlength: 60 })),
        when(() => cur.word.more.trim(), row('', seg('Platz des Zusatzes', [['before', 'Davor'], ['after', 'Dahinter']], () => cur.word.moreAt, set(() => cur.word, 'moreAt')))),
        h('div', { class: 'inks' },
          when(() => !cur.word.img, ink('.app', () => cur.word.tld, set(() => cur.word, 'tld'), () => isDark(p().bg ?? (isImage() ? null : cur.bg)) ? '#9c9ca6' : '#8a8474')),
          when(() => cur.word.more.trim(), ink('Zusatz', () => cur.word.moreInk, set(() => cur.word, 'moreInk'), () => p().ink ?? cur.ink))))))),
  ], { get: () => cur.brand, set: (v) => { cur.brand = v; if (!v && (sel === 'logo' || sel === 'word')) sel = null } })

  const t = () => cur.title
  section('title', 'type', 'Titel', 'image', () => [
    field('Titel', () => t().text, (v) => { t().text = v; changed(); fontsSoon() }, { maxlength: 120, placeholder: 'Titel' }),
    row('Schriftart', fontPicker(t)),
    row('Größe', slider('Titelgröße', { min: LIMITS.text[0], max: LIMITS.text[1], unit: 'mm', digits: 1, log: true, reset: 3 }, () => t().size, n => scaleTo('title', n))),
    row('Versatz', nudges(() => 'title')),
    ground(t, (g) => { Object.assign(t(), g); changed() }, { fade: true, follow: () => cur.ink }),
  ], { get: () => t().on, set: (v) => { t().on = v; if (v && !t().text) Object.assign(t(), { ground: cur.logo.ground, bg: cur.logo.bg, ink: cur.logo.ink }) } })

  const m = () => cur.limit
  const total = h('input', { type: 'number', class: 'field num', min: 1, max: 9999, step: 1, inputmode: 'numeric', 'aria-label': 'Auflage gesamt', onchange: () => { m().total = clamp(Math.trunc(Number(total.value)) || 1, ...LIMITS.total); changed() } })
  section('limit', 'hash', 'Auflage', 'image', () => {
    live(() => { if (document.activeElement !== total) total.value = m().total })
    return [
      row('Gesamt', h('label', { class: 'numbox is-lead' }, h('span', {}, '/'), total)),
      row('Platz', places(m, [SPOTS[0], SPOTS[2]], 'side')),
      scaleRow('Größe', () => 'limit'),
      row('Versatz', nudges(() => 'limit')),
      ground(m, (g) => { Object.assign(m(), g); changed() }, { fade: true, follow: () => cur.ink }),
    ]
  }, { get: () => m().on, set: (v) => { m().on = v } })

  section('tile', 'grid-2x2', 'Fliese', null, () => [ground(() => cur, (g) => { Object.assign(cur, g); changed() })])

  section('file', 'file-down', 'Datei', null, () => {
    const name = field('Dateiname', () => cur.fileName, set(() => cur, 'fileName'), { maxlength: 120 })
    const parts = btn({ text: ' ', icon: 'download', disabled: () => saving, onclick: () => download() })
    const [info, wholeInfo] = [h('p', { class: 'info' }), h('p', { class: 'info' })]
    live(() => {
      const g = gridOf(cur)
      name.placeholder = autoName(cur)
      info.textContent = `${Math.round(g.tile.w * PX_MM)} × ${Math.round(g.tile.h * PX_MM)} px${g.at.length > 1 ? ' je Fliese' : ''}, ${PRINT_DPI} dpi`
      parts.lastChild.textContent = g.at.length > 1 ? 'Einzeln als ZIP' : 'PNG laden'
      const z = wholeScale(g)
      wholeInfo.textContent = `${Math.round(g.w * z)} × ${Math.round(g.h * z)} px, ${Math.round(z * 25.4)} dpi`
    })
    return [h('label', { class: 'labelled' }, 'Dateiname', name),
      h('div', { class: 'out' }, parts, info),
      when(many, h('div', { class: 'out' }, btn({ text: 'Ein Bild', icon: 'image', disabled: () => saving, onclick: () => download(true) }), wholeInfo))]
  })
  phone.addEventListener('change', sync)
}

/* ---- start ---- */
async function init() {
  buildBar()
  buildShelf()
  buildStage()
  buildInspector()
  try {
    // cleaned on the way in: a later version of the app may add fields
    designs = (await store.allDesigns()).map(clean).filter(Boolean).sort((a, b) => a.pos - b.pos)
  } catch {
    toast('Dieser Browser lässt kein Speichern zu, etwa im privaten Modus. Projekte gehen beim Schließen verloren.', null, true)
  }
  const open = store.note.get('open')
  show(designs.find(d => d.id === open) ?? designs[0] ?? start('image'))
  for (const d of designs) if (d.kind === 'quote' || d.title?.font || d.note?.on) void fonts(d)
  void sweep()
}
/** uploads no design uses any more; a day's grace for the undo and for another tab */
async function sweep() {
  try {
    const brandNow = store.note.get('brand')
    const used = new Set([...designs, cur].flatMap(uploadsOf).concat(brandNow?.logo ?? [], brandNow?.word ?? []))
    for (const key of await store.uploadKeys()) {
      if (used.has(key) || Date.now() - Number.parseInt(key.slice(0, 8), 36) < 864e5) continue
      await store.deleteUpload(key)
      forget(key)
    }
  } catch { /* next time */ }
}
addEventListener('pagehide', () => { if (saveTimer) void flush() })
document.addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) void flush() })
void init()
