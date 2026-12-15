// The look of the bundled flat 48, taken from the developer's own 3D tour of it: open brick loggia with a railing, oak and walnut,
// dark curtains. It is applied once to a saved copy made before it existed (`look` in the save says which steps it has had):
// things are added, recoloured or (the bathroom vanity, the toilet) replaced in their place, and no wall or room changes.
import { isWallMounted, sizeOf, type Furn } from '../catalog'
import type { FlatDef, Opening } from '../plan'
import type { RoomStyle } from '../store'

export const LOOK = 6
type Save = { furniture?: Furn[]; versions?: { furniture: Furn[] }[]; openings?: Record<string, Opening[]>; roomStyle?: Record<string, RoomStyle>; look?: number }

/** The ergonomic chair of a work desk, pushed under the top. */
export const deskChair = (d: Furn): Furn => ({ id: d.id + 'c', type: 'officeChair', style: 'ergo', color: '#5b6067', x: d.x + Math.sin(d.rot) * 0.26, z: d.z + Math.cos(d.rot) * 0.26, rot: d.rot + Math.PI, group: d.id })

const S = -Math.PI, E = Math.PI / 2
const NEW: Furn[] = [
  // loggia
  { id: 'lkChair', type: 'loungeChair', style: 'slat', color: '#cfc3b4', x: 7.88, z: 4.7, rot: -2.21 },
  { id: 'lkMonst', type: 'plant', style: 'monstera', color: '#4d8a4a', x: 6.66, z: 2.82, rot: 0.4, w: 0.62, d: 0.62, h: 1.18 },
  // dark curtains at both large windows
  { id: 'lkCurL', type: 'curtains', style: 'drapes', color: '#6b5d53', x: 8.768, z: 3.285, rot: E, y: 0.02, w: 1.98, d: 0.12, h: 2.6 },
  { id: 'lkCurB', type: 'curtains', style: 'drapes', color: '#6b5d53', x: 7.478, z: 8.44, rot: E, y: 0.02, w: 2.14, d: 0.12, h: 2.6 },
  // living room: slat wall behind the TV, clock, flowers on the table
  { id: 'lkSlat', type: 'wallPanel', x: 10.72, z: 5.869, rot: S, y: 0.02, w: 2.0, d: 0.03, h: 2.6 },
  { id: 'lkClkL', type: 'wallClock', color: '#22302c', x: 12.15, z: 2.258, rot: 0, y: 1.6, w: 0.38, d: 0.05, h: 0.38 },
  { id: 'lkFlow', type: 'flowers', x: 12.13, z: 3.75, rot: 0, y: 0.75 },
  // bedroom: painting and clock on both sides of the TV
  { id: 'lkPaint', type: 'painting', style: 'gold', x: 10.28, z: 6.075, rot: 0, y: 1.0, w: 0.75, d: 0.04, h: 1.05 },
  { id: 'lkClkB', type: 'wallClock', color: '#1d1e20', x: 7.82, z: 6.08, rot: 0, y: 1.62, w: 0.3, d: 0.05, h: 0.3 },
  // hall: lamps on both sides of the bathroom door
  { id: 'lkLmp1', type: 'wallLamp', style: 'drum', x: 12.35, z: 7.545, rot: S, y: 1.6 },
  { id: 'lkLmp2', type: 'wallLamp', style: 'drum', x: 13.707, z: 7.545, rot: S, y: 1.6 },
]
const near = (a: Furn, b: Furn, d: number) => Math.hypot(a.x - b.x, a.z - b.z) < d

/** Step 3, bathroom: a wooden table with open shelves in place of the 80 cm vanity, filling the wall from the shower to the corner. */
const BATH = { x0: 11.86, x1: 14.495, z: 9.25 } // faces of the side walls and the line of the vanity along the back wall
function wideVanity(fs: Furn[]): Furn[] {
  const v = fs.find((q) => q.type === 'vanity' && q.x > BATH.x0 && q.x < BATH.x1 && Math.abs(q.z - BATH.z) < 0.15 && Math.abs(Math.cos(q.rot) + 1) < 0.01)
  if (!v) return fs // moved to another wall: leave it alone
  let { x0, x1 } = BATH
  for (const q of fs) {
    if (q === v || isWallMounted(q.type)) continue
    const s = sizeOf(q), c = Math.abs(Math.cos(q.rot)), n = Math.abs(Math.sin(q.rot)), hw = (s.w * c + s.d * n) / 2, hd = (s.w * n + s.d * c) / 2
    if (q.x + hw < BATH.x0 || q.x - hw > BATH.x1 || Math.abs(q.z - v.z) > hd + sizeOf(v).d / 2) continue
    if (q.x < v.x) x0 = Math.max(x0, q.x + hw + 0.01); else x1 = Math.min(x1, q.x - hw - 0.01)
  }
  const w = Math.floor((x1 - x0) * 100) / 100
  return w <= sizeOf(v).w ? fs : fs.map((q) => (q === v ? { ...v, x: (x0 + x1) / 2, w, style: 'shelves' } : q))
}

/** Step 4, bathroom: a wall-hung toilet in place of the floor-standing one. Still where it was drawn, its box also gets 10 cm wider, away from the corner. */
function wallToilet(fs: Furn[]): Furn[] {
  return fs.map((q) => {
    if (q.type !== 'wc' || q.style || q.x < BATH.x0 || q.x > BATH.x1 || Math.abs(q.z - 8.7) > 0.95) return q
    const asDrawn = Math.hypot(q.x - 14.104, q.z - 8.047) < 0.02 && sizeOf(q).w === 0.4
    return { ...q, style: 'wall', ...(asDrawn && { w: 0.5, z: q.z + 0.05 }) }
  })
}

/** Step 5, bathroom: an electric towel dryer on the free wall between the toilet and the washbasin. */
const DRYER: Furn = { id: 'lkTowel', type: 'towelWarmer', x: 14.435, z: 8.68, rot: -1.5427, y: 0.9 }
const towelDryer = (fs: Furn[]): Furn[] => (fs.some((q) => q.id === DRYER.id || (q.type === DRYER.type && near(q, DRYER, 3))) ? fs : [...fs, { ...DRYER }]) // one anywhere in the bathroom is enough

/** Step 6, bathroom: only cold water comes into the flat, so a water heater hangs over the washing machine. */
function waterHeater(fs: Furn[]): Furn[] {
  if (fs.some((q) => q.type === 'boiler')) return fs
  const w = fs.find((q) => q.type === 'washer' && q.x > BATH.x0 && q.x < BATH.x1 && Math.abs(q.z - 8.7) < 0.95)
  if (!w) return fs
  const k = sizeOf(w).d / 2 - 0.451 / 2 // its back goes to the same wall as the back of the washing machine
  return [...fs, { id: 'lkBoil', type: 'boiler', x: w.x - Math.sin(w.rot) * k, z: w.z - Math.cos(w.rot) * k, rot: w.rot, y: 1.35 }]
}

function furnish(list: Furn[], look: number): Furn[] {
  let fs = list
  if (look < 2) fs = furnishRooms(fs, look)
  if (look < 3) fs = wideVanity(fs)
  if (look < 4) fs = wallToilet(fs)
  if (look < 5) fs = towelDryer(fs)
  return waterHeater(fs)
}
function furnishRooms(list: Furn[], look: number): Furn[] {
  let fs = list
  const desk = fs.find((q) => q.type === 'gamingDesk')
  if (look < 1 && desk && !fs.some((q) => (q.type === 'officeChair' || q.type === 'gamingChair') && near(q, desk, 1.3))) fs = [...fs, deskChair(desk)]
  const paint = (q: Furn, color: string): Furn => (q.color ? q : { ...q, color })
  fs = fs.map((q) => {
    if (q.type === 'kitchen' && !q.style && !q.color) return { ...q, style: 'walnut' }
    if (q.type === 'fridge') return paint(q, '#3a3c40')
    if (q.type === 'sofa') return paint(q, '#6d715f')
    if (q.type === 'chair') return paint(q, '#958d80')
    // the slat panel is 3 cm thick: the TV and the console on that wall come forward by as much
    if ((q.type === 'tv' || q.type === 'floatingConsole') && Math.abs(q.x - 10.72) < 0.15 && q.z > 5.6 && q.z < 5.87) return { ...q, z: q.z - 0.03, rot: S }
    return q
  })
  // skip what the user has already put there
  return [...fs, ...NEW.filter((n) => !fs.some((q) => q.id === n.id || (q.type === n.type && near(q, n, 0.8))))]
}

export function upgradeLook(sv: Save, def: FlatDef) {
  const look = sv.look ?? 0
  if (look >= LOOK || !sv.furniture) return
  sv.furniture = furnish(sv.furniture, look)
  sv.versions = sv.versions?.map((v) => ({ ...v, furniture: furnish(v.furniture, look) }))
  sv.look = LOOK
  if (look >= 2) return
  // loggia: no glazing, a railing along the front and round both corners
  const len = (id: string) => { const w = def.walls.find((q) => q.id === id); if (!w) return 0; const a = def.nodes[w.a], b = def.nodes[w.b]; return Math.hypot(b[0] - a[0], b[1] - a[1]) }
  const rail = (from: number, to: number): Opening => ({ kind: 'window', from, to, sill: 0, top: 2.7, rail: true })
  const side = 0.55 * def.pxPerM, front = len('w21'), south = len('w20')
  const loggia = def.rooms.find((r) => r.floor === 'loggia')
  if (loggia && front && south && len('w22') && !sv.openings?.w21) sv.openings = { w20: [rail(south - side, south)], w22: [rail(0, side)], ...sv.openings, w21: [rail(0, front)] }
  const st = { ...sv.roomStyle }
  const style = (id: string | undefined, p: RoomStyle) => { if (id) st[id] = { ...p, ...st[id] } }
  style(loggia?.id, { finish: 'brick', floor: 'laminate' })
  style(def.rooms.find((r) => r.name === 'Bathroom')?.id, { finish: 'tile' })
  for (const r of def.rooms) if (['Bedroom', 'Hall', 'Kitchen-living'].includes(r.name)) style(r.id, { wall: '#e9e7e3' })
  sv.roomStyle = st
}
