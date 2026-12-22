/**
 * The controls, built once. Each registers how it reads the open design, and `sync` runs those
 * after every change, so nothing is rebuilt and no field loses its focus.
 */
import { icon } from './icons.js'
import { clamp, GROUNDS, groundOf, round } from './layout.js'

const groups = [{ when: () => true, list: [] }]
let bucket = groups[0].list
export const live = (fn) => { bucket.push(fn) }
/** controls built in `build` are read only while `when` holds */
export function scope(when, build) {
  const outer = bucket
  const group = { when, list: [] }
  groups.push(group)
  bucket = group.list
  try { return build() } finally { bucket = outer }
}
export const sync = () => { for (const g of groups) if (g.when()) for (const fn of g.list) fn() }

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'class') el.className = v
    else if (k === 'value') el.value = v
    else if (v === true) el.setAttribute(k, '')
    else if (v !== false && v != null) el.setAttribute(k, v)
  }
  el.append(...kids.flat().filter(x => x != null && x !== false))
  return el
}
export const when = (fn, el) => { live(() => { el.hidden = !fn() }); return el }

/** `text` or `icon` or both; `label` names a button that shows only its icon */
export function btn({ text, icon: name, label, class: cls = '', pressed, disabled, ...rest }) {
  const el = h('button', { type: 'button', class: `btn ${text ? '' : 'is-icon'} ${cls}`, 'aria-label': text ? null : label, title: text ? null : label, ...rest })
  if (name) el.insertAdjacentHTML('beforeend', icon(name))
  if (text) el.append(h('span', {}, text))
  if (pressed) live(() => el.setAttribute('aria-pressed', !!pressed()))
  if (disabled) live(() => { el.disabled = !!disabled() })
  return el
}
export const row = (label, ...kids) => h('div', { class: 'row' }, h('span', { class: 'lab' }, label), h('div', { class: 'ctl' }, kids))

export function seg(label, options, get, set) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': label }, options.map(([value, text, name]) =>
    btn({ text: name ? undefined : text, icon: name, label: text, pressed: () => get() === value, onclick: () => set(value) })))
}
export function toggle(label, get, set) {
  const el = h('input', { type: 'checkbox', role: 'switch', class: 'switch', 'aria-label': label, onchange: () => set(el.checked) })
  live(() => { el.checked = !!get() })
  return el
}
export function field(label, get, set, more = {}) {
  const el = h(more.rows ? 'textarea' : 'input', { class: 'field', 'aria-label': label, autocomplete: 'off', ...more, oninput: () => set(el.value) })
  live(() => { const v = get() ?? ''; if (el.value !== v) el.value = v })
  return el
}
/** a slider with its number beside it; `view` is what one unit shows as (100 for per cent) */
export function slider(label, { min, max, view = 1, unit = '', digits = 0, log = false, reset, auto }, get, set) {
  const to = n => log ? Math.log(n / min) / Math.log(max / min) * 1000 : (n - min) / (max - min) * 1000
  const from = p => log ? min * (max / min) ** (p / 1000) : min + (max - min) * p / 1000
  const apply = (n) => { if (Number.isFinite(n)) set(round(clamp(n, min, max))) }
  const range = h('input', { type: 'range', min: 0, max: 1000, step: log ? 1 : 'any', 'aria-label': label, oninput: () => apply(from(Number(range.value))) })
  const num = h('input', { type: 'number', class: 'field num', min: min * view, max: max * view, step: 10 ** -digits, inputmode: 'decimal', 'aria-label': `${label} in ${unit}`, onchange: () => { apply(Number(num.value) / view); sync() } })
  live(() => {
    range.value = to(get())
    range.setAttribute('aria-valuetext', `${(get() * view).toFixed(digits)} ${unit}`)
    if (document.activeElement !== num) num.value = (get() * view).toFixed(digits)
  })
  num.addEventListener('blur', () => { num.value = (get() * view).toFixed(digits) })
  const back = auto ?? (reset !== undefined && when(() => get() !== reset, btn({ icon: 'rotate-ccw', label: `${label} zurücksetzen`, class: 'is-ghost', onclick: () => set(reset) })))
  return h('div', { class: 'slider' }, range, h('label', { class: 'numbox' }, num, h('span', {}, unit)), h('span', { class: 'back' }, back))
}
const swatch = (label, get, onpick) => {
  const input = h('input', { type: 'color', 'aria-label': label, oninput: () => onpick(input.value) })
  const dot = h('i', { class: 'dot' }, input)
  live(() => { const v = get(); dot.style.background = v ?? ''; dot.classList.toggle('is-any', !v); input.value = v ?? '#ffffff' })
  return dot
}
/** one colour that has a default: picking makes it its own, the arrow gives the default back */
export const ink = (label, get, set, fallback, normal = () => null) => h('div', { class: 'ink' }, h('label', {}, swatch(label, () => get() ?? fallback?.(), set), h('span', {}, label)),
  fallback && when(() => get() !== normal(), btn({ icon: 'rotate-ccw', label: `${label} zurücksetzen`, class: 'is-ghost', onclick: () => set(normal()) })))

/** a ground and the ink on it; `part` gives what holds them, `follow` the ink a part without its own takes */
export function ground(part, set, { fade = false, follow } = {}) {
  const pick = key => set({ ...groundOf(key), ...(follow && key === 'clear' ? { ink: null } : {}) })
  // the ink that comes with the ground; one of one's own keeps what it was given
  const normal = () => part().ground === 'custom' ? (follow ? null : part().ink) : follow && part().ground === 'clear' ? null : groundOf(part().ground).ink
  return h('div', { class: 'ground' },
    h('div', { class: 'grounds', role: 'group', 'aria-label': 'Grund' },
      GROUNDS.map((g) => {
        const el = h('button', { type: 'button', class: 'gopt', onclick: () => pick(g.key) }, h('i', { class: `dot ${g.bg ? '' : 'is-clear'}`, style: g.bg ? `background:${g.bg}` : null }), g.label)
        live(() => el.setAttribute('aria-pressed', part().ground === g.key))
        return el
      }),
      (() => {
        const own = () => part().ground === 'custom'
        const el = h('label', { class: 'gopt' }, swatch('Eigener Grund', () => own() ? part().bg : null, bg => set({ ground: 'custom', bg })), 'Eigene')
        live(() => el.classList.toggle('is-on', own()))
        return el
      })()),
    fade && when(() => part().bg, row('Deckkraft', slider('Deckkraft', { min: 0, max: 1, view: 100, unit: '%' }, () => part().alpha, alpha => set({ alpha })))),
    ink('Schrift', () => part().ink, v => set({ ink: v }), follow ?? (() => part().ink), normal))
}
