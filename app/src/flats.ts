import type { FlatDef } from './plan'
import { buildFlat, loadUserFlats, readUserFlats, writeUserFlats, type UserFlat } from './lib/library'
import { EXAMPLE_FLATS } from '../scripts/fixtures/exampleFlats'
import image from './assets/flat48.jpg?inline'
import data from './assets/flat48.json'

/** The flat the app ships with. It is put into "My flats" on first start (so it can be edited like any other) and is always there. */
const bundled = { ...(data.flat as unknown as Omit<UserFlat, 'image'>), image }
export const DEFAULT_FLAT_ID = bundled.id
/** Its furniture, layouts and settings as they are before the first change (the shape of a saved flat, see store.ts). */
export const DEFAULT_SAVE: unknown = data.save

if (!readUserFlats().some((f) => f.id === DEFAULT_FLAT_ID)) writeUserFlats([bundled, ...readUserFlats()])
const stored = loadUserFlats()
const mine = stored.find((f) => f.rec.id === DEFAULT_FLAT_ID)?.def
const fallback = buildFlat(bundled) // used when the browser cannot store anything, or the stored copy no longer builds
if (!mine && 'error' in fallback) throw new Error('The bundled flat does not build: ' + fallback.error)

function legacySavedIds(): Set<string> {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('planner-v2') : null
    const flats = raw ? JSON.parse(raw)?.flats : null
    return new Set(flats && typeof flats === 'object' ? Object.keys(flats) : [])
  } catch { return new Set() }
}
const savedIds = legacySavedIds()
const restored = EXAMPLE_FLATS.filter((f) => savedIds.has(f.id))

/** The default flat first, then the user's other flats, plus any legacy built-in flats that still have saved data in localStorage. */
export const FLATS: FlatDef[] = [mine ?? (fallback as { def: FlatDef }).def, ...stored.filter((f) => f.rec.id !== DEFAULT_FLAT_ID).map((f) => f.def), ...restored]
/** Read-only flats that are not in "My flats" (legacy examples with saved data, plus examples registered by tests). */
export const BUILTIN_IDS = new Set<string>(restored.map((f) => f.id))
