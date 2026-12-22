/**
 * Everything stays in this browser: designs and uploads in IndexedDB, since one picture at print
 * resolution is more than localStorage holds in all. Pages of one GitHub account share an origin,
 * so the database carries the app's name.
 */
const DB = 'printing-bricks'
let opened
const open = () => opened ??= new Promise((ok, no) => {
  const req = indexedDB.open(DB, 1)
  req.onupgradeneeded = () => {
    req.result.createObjectStore('designs', { keyPath: 'id' })
    req.result.createObjectStore('uploads')
  }
  req.onsuccess = () => ok(req.result)
  req.onerror = () => { opened = undefined; no(req.error) }
})
/** settles when the transaction is through, so a full disk is an error and not a silent loss */
const run = async (store, mode, fn) => {
  const tx = (await open()).transaction(store, mode)
  return new Promise((ok, no) => {
    const req = fn(tx.objectStore(store))
    tx.oncomplete = () => ok(req.result)
    tx.onerror = tx.onabort = () => no(tx.error ?? req.error)
  })
}
export const allDesigns = () => run('designs', 'readonly', s => s.getAll())
export const putDesign = d => run('designs', 'readwrite', s => s.put(d))
export const deleteDesign = id => run('designs', 'readwrite', s => s.delete(id))
export const putUpload = (key, blob) => run('uploads', 'readwrite', s => s.put(blob, key))
export const getUpload = key => run('uploads', 'readonly', s => s.get(key))
export const uploadKeys = () => run('uploads', 'readonly', s => s.getAllKeys())
export const deleteUpload = key => run('uploads', 'readwrite', s => s.delete(key))

/** small choices: which design is open, the logo new designs start with */
export const note = {
  get(key) { try { return JSON.parse(localStorage.getItem(`${DB}:${key}`)) } catch { return null } },
  set(key, value) { try { localStorage.setItem(`${DB}:${key}`, JSON.stringify(value)) } catch { /* not kept */ } },
}
