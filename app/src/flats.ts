import type { FlatDef } from './plan'
import { buildFlat, loadUserFlats, readUserFlats, writeUserFlats, type UserFlat } from './lib/library'
import { EXAMPLE_FLATS } from '../scripts/fixtures/exampleFlats'
import image48 from './assets/flat48.jpg?inline'
import data48 from './assets/flat48.json'
import image29 from './assets/plan2.png?inline'
import data29 from './assets/flat29.json'

/** The flats the app ships with. They are put into "My flats" on first start (so they can be edited like any other) and are always there. */
const bundled48: UserFlat = { ...(data48.flat as unknown as Omit<UserFlat, 'image'>), image: image48 }
const bundled29: UserFlat = { ...(data29.flat as unknown as Omit<UserFlat, 'image'>), image: image29 }
const BUNDLED: UserFlat[] = [bundled48, bundled29]

export const DEFAULT_FLAT_ID = bundled48.id
export const DEFAULT_FLAT_IDS = new Set<string>(BUNDLED.map((f) => f.id))
/** Initial furniture, layouts and settings for each bundled flat before the first user edit. */
export const DEFAULT_SAVE: unknown = data48.save
export const DEFAULT_SAVES: Record<string, unknown> = {
  [bundled48.id]: data48.save,
  [bundled29.id]: data29.save,
}

const existing = readUserFlats()
const missing = BUNDLED.filter((b) => !existing.some((f) => f.id === b.id))
if (missing.length) writeUserFlats([...missing, ...existing])
const stored = loadUserFlats()

const bundledDefs: FlatDef[] = BUNDLED.map((b) => {
  const mine = stored.find((f) => f.rec.id === b.id)?.def
  if (mine) return mine
  const fallback = buildFlat(b)
  if ('error' in fallback) throw new Error(`The bundled flat "${b.name}" does not build: ` + fallback.error)
  return fallback.def
})

function legacySavedIds(): Set<string> {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('planner-v2') : null
    const flats = raw ? JSON.parse(raw)?.flats : null
    return new Set(flats && typeof flats === 'object' ? Object.keys(flats) : [])
  } catch { return new Set() }
}
const savedIds = legacySavedIds()
const restored = EXAMPLE_FLATS.filter((f) => savedIds.has(f.id))

/** The bundled default flats first, then the user's other flats, plus any legacy built-in flats that still have saved data in localStorage. */
export const FLATS: FlatDef[] = [...bundledDefs, ...stored.filter((f) => !DEFAULT_FLAT_IDS.has(f.rec.id)).map((f) => f.def), ...restored]
/** Read-only flats that are not in "My flats" (legacy examples with saved data, plus examples registered by tests). */
export const BUILTIN_IDS = new Set<string>(restored.map((f) => f.id))
