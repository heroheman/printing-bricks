/** The faces on offer: this machine's own, and Google Fonts, loaded only once a design uses one. */
export const CONDENSED = '"Avenir Next Condensed", "DIN Condensed", "Bahnschrift SemiCondensed", "Roboto Condensed", "Arial Narrow", sans-serif'
export const SYSTEM = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, Roboto, sans-serif'
/** `?mode=plasticfolk` offers the condensed face and every emblem */
export const PLASTICFOLK = new URLSearchParams(location.search).get('mode') === 'plasticfolk'
/**
 * A quote's two faces, text and speaker. One set in the condensed face ('') is shown in these
 * outside the mode; the design itself keeps what it holds, so in the mode it looks as it did.
 */
export const STAND_IN = PLASTICFOLK ? { font: '', byFont: '' } : { font: 'Roboto', byFont: 'Nunito' }
export const quoteFonts = d => [d.font || STAND_IN.font, d.byFont || STAND_IN.byFont]
export const FONTS = {
  'Schmal': ['Roboto Condensed', 'Barlow Condensed', 'Oswald', 'Bebas Neue', 'Anton', 'Fjalla One', 'Archivo Narrow'],
  'Serifenlos': ['Roboto', 'Open Sans', 'Inter', 'Montserrat', 'Poppins', 'Lato', 'Nunito', 'Raleway', 'Work Sans'],
  'Serifen': ['Playfair Display', 'Merriweather', 'Lora', 'EB Garamond', 'Libre Baskerville', 'Roboto Slab'],
  'Hand und Schmuck': ['Caveat', 'Pacifico', 'Permanent Marker', 'Lobster', 'Bangers', 'Press Start 2P', 'Special Elite'],
}
/** a family's name made safe for a request and for CSS */
export const cleanFont = s => s.replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60)
export const familyOf = (font, fallback) => font ? `"${cleanFont(font)}", ${fallback}` : fallback

const sheets = new Map()
/**
 * Loads a family and what `text` needs of it; false where Google has no such font or is out of
 * reach. The older `css` endpoint on purpose: asked for a weight a family lacks it leaves it
 * out, where `css2` refuses the whole request.
 */
export async function loadFont(font, text = '') {
  const name = cleanFont(font ?? '')
  if (!name) return true
  if (!sheets.has(name)) {
    sheets.set(name, new Promise((ok) => {
      const link = Object.assign(document.createElement('link'), {
        rel: 'stylesheet', href: `https://fonts.googleapis.com/css?family=${encodeURIComponent(name)}:400,700,400i,700i&display=swap`,
      })
      link.onload = () => ok(true)
      link.onerror = () => { link.remove(); sheets.delete(name); ok(false) }
      document.head.append(link)
    }))
  }
  if (!await sheets.get(name)) return false
  const faces = ['400', '700', 'italic 400', 'italic 700'].map(f => document.fonts.load(`${f} 20px "${name}"`, text + 'Aa„“”–•'))
  return (await Promise.allSettled(faces)).some(r => r.status === 'fulfilled' && r.value.length)
}
