import { useStore } from './store'
import { useUI } from './ui/uiStore'
import { rooms } from './plan'
import { changeHeat } from './lib/nets'
import { DENSITY, heatId, roomOfZone, type HeatRoom, type HeatZone } from './lib/floorHeat'
import { defaultFloor } from './materials'

/** Saves the areas; a panel of the user's own gets (or loses) the breakers they need, in the same step of undo. */
export function saveHeat(heat: HeatZone[]) { const s = useStore.getState(); s.setNets(changeHeat(s, heat)) }
const now = () => useStore.getState().nets.heat ?? []
export const patchZone = (id: string, p: Partial<HeatZone>) => saveHeat(now().map((z) => (z.id === id ? { ...z, ...p } : z)))
export function removeZone(id: string) { saveHeat(now().filter((z) => z.id !== id)); useUI.getState().setNet({ zone: null }) }

const SOFT = ['parquet', 'herringbone', 'laminate', 'darkwood', 'carpet']
/** Wood, laminate and carpet: not warmer than 27 °C, so less power and a limit in the thermostat. */
export const softFloor = (room: string | null) => { const r = rooms.find((q) => q.id === room); return !!r && SOFT.includes(useStore.getState().roomStyle[r.id]?.floor ?? defaultFloor(r.floor)) }

/** Adds an area and selects it. False when it is not in any room. */
export function addZone(pts: [number, number][], list: HeatRoom[]): boolean {
  const room = roomOfZone(pts, list)
  if (!room) { useUI.getState().showToast('Draw the area inside a room'); return false }
  const id = heatId()
  saveHeat([...now(), { id, pts, w: softFloor(room.id) ? 100 : rooms.find((r) => r.id === room.id)?.floor === 'loggia' ? 180 : DENSITY }])
  useUI.getState().setNet({ zone: id, edit: 'select' })
  return true
}
