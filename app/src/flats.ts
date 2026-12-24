import type { FlatDef } from './plan'
import { buildFlat, loadUserFlats, readUserFlats, writeUserFlats, type UserFlat } from './lib/library'
import { EXAMPLE_FLATS } from '../scripts/fixtures/exampleFlats'
import image48 from './assets/flat48.jpg?inline'
import data48 from './assets/flat48.json'
import image29 from './assets/flat29.jpg?inline'
import data29 from './assets/flat29.json'

/** The flats the app ships with. They are put into "My flats" on the first start (so they can be edited like any other). */
const bundled48: UserFlat = { ...(data48.flat as unknown as Omit<UserFlat, 'image'>), image: image48 }
const bundled29: UserFlat = { ...(data29.flat as unknown as Omit<UserFlat, 'image'>), image: image29 }
const BUNDLED: UserFlat[] = [bundled48, bundled29]

export const DEFAULT_FLAT = bundled48
export const DEFAULT_FLAT_ID = bundled48.id
export const DEFAULT_FLAT_IDS = new Set<string>(BUNDLED.map((f) => f.id))
/** Initial furniture, layouts and settings for each bundled flat before the first user edit. */
export const DEFAULT_SAVE: unknown = data48.save
export const DEFAULT_SAVES: Record<string, unknown> = {
  [bundled48.id]: data48.save,
  [bundled29.id]: data29.save,
}

// The bundled flats are put into "My flats" once, on the very first start. After that they are ordinary flats: they can be deleted and do not come back.
const SEEDED = 'planner-seeded'
const existing = readUserFlats()
try {
  if (!localStorage.getItem(SEEDED)) {
    const missing = BUNDLED.filter((b) => !existing.some((f) => f.id === b.id))
    if (missing.length) writeUserFlats([...missing, ...existing])
    localStorage.setItem(SEEDED, '1')
  }
} catch { /* no storage: the flats below are built from the bundle */ }
// every flat of the user was removed: the default one takes its place, as an ordinary flat that can be edited
try { if (!readUserFlats().length) writeUserFlats([bundled48]) } catch { /* no storage */ }
const stored = loadUserFlats()

/** When the browser cannot store anything the app still needs one flat: the first bundled one. */
const fallbackDef = (): FlatDef => {
  const r = buildFlat(bundled48)
  if ('error' in r) throw new Error('The bundled flat does not build: ' + r.error)
  return r.def
}

function legacySavedIds(): Set<string> {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('planner-v2') : null
    const flats = raw ? JSON.parse(raw)?.flats : null
    return new Set(flats && typeof flats === 'object' ? Object.keys(flats) : [])
  } catch { return new Set() }
}
const savedIds = legacySavedIds()
const restored = EXAMPLE_FLATS.filter((f) => savedIds.has(f.id))

/** The user's flats (the bundled ones among them, unless deleted), plus any legacy built-in flats that still have saved data in localStorage. */
export const FLATS: FlatDef[] = [...(stored.length || restored.length ? stored.map((f) => f.def) : [fallbackDef()]), ...restored]
/** Read-only flats that are not in "My flats" (legacy examples with saved data, plus examples registered by tests). */
export const BUILTIN_IDS = new Set<string>(restored.map((f) => f.id))
