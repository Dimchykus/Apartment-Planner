import type { FlatDef } from './plan'
import { buildFlat, loadUserFlats, readUserFlats, writeUserFlats, type UserFlat } from './lib/library'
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

/** The default flat first, then the user's other flats. */
export const FLATS: FlatDef[] = [mine ?? (fallback as { def: FlatDef }).def, ...stored.filter((f) => f.rec.id !== DEFAULT_FLAT_ID).map((f) => f.def)]
/** Read-only flats that are not in "My flats" (none ship with the app now; the tests register their examples here). */
export const BUILTIN_IDS = new Set<string>()
