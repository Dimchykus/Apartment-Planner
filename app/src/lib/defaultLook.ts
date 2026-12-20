// The look of the bundled flat 48, taken from the developer's own 3D tour of it: open brick loggia with a railing, oak and walnut,
// dark curtains. It is applied once to a saved copy made before it existed (`look` in the save says which steps it has had):
// things are added, recoloured or (the bathroom vanity, the toilet) replaced in their place, and no wall or room changes.
import { isWallMounted, sizeOf, type Furn } from '../catalog'
import { CEILING, insetRoom, openingsOf, type FlatDef, type Opening, type Pt, type Wall } from '../plan'
import { inRoom, misplacedReason } from '../autofurnish'
import { inPoly } from './library'
import { type HeatZone } from './floorHeat'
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

/** Non-destructively modernize any flat to the full flat-48 look (walnut kitchen, open-shelf bathroom vanity, brick loggia with railing + lounge chair & monstera, dark drapes, TV slat wall, flowers, wall clock, painting, hall lamps, and upgraded furniture styles). */
export function modernizeFlatData(
  def: FlatDef,
  nodes: Record<string, Pt>,
  customWalls: Wall[],
  furniture: Furn[],
  roomStyle: Record<string, RoomStyle>,
  openings: Record<string, Opening[]>,
): { furniture: Furn[]; roomStyle: Record<string, RoomStyle>; openings: Record<string, Opening[]>; floorHeatZones: HeatZone[] } {
  const pxm = def.pxPerM
  const toM = (p: Pt): Pt => [p[0] / pxm, p[1] / pxm]
  const paint = (q: Furn, color: string): Furn => (q.color ? q : { ...q, color })

  // 1. Upgrade existing furniture palette & styles (same palette & upgrades as flat 48)
  let nextFurn: Furn[] = furniture.map((q) => {
    if (q.type === 'kitchen' && !q.style && !q.color) return { ...q, style: 'walnut' }
    if (q.type === 'fridge') return paint(q, '#3a3c40')
    if (q.type === 'sofa') return paint(q, '#6d715f')
    if (q.type === 'chair') return paint(q, '#958d80')
    if (q.type === 'vanity' && !q.style) return { ...q, style: 'shelves' }
    if (q.type === 'wc' && !q.style) return { ...q, style: 'wall' }
    if (q.type === 'roundTable' && !q.style) return { ...q, style: 'legs' }
    if (q.type === 'wardrobe' && !q.style) return { ...q, style: 'sliding' }
    if (q.type === 'radiator' && !q.style) return { ...q, style: 'column' }
    if (q.type === 'sideboard' && !q.style) return { ...q, style: 'drawers' }
    if (q.type === 'rug' && !q.style) return { ...q, style: 'round' }
    return { ...q }
  })

  // 2. Room finishes (non-destructive: keeps user overrides)
  const nextStyle: Record<string, RoomStyle> = { ...roomStyle }
  const applyStyle = (id: string, p: RoomStyle) => { nextStyle[id] = { ...p, ...nextStyle[id] } }
  for (const r of def.rooms) {
    if (r.skip) continue
    if (r.floor === 'loggia') applyStyle(r.id, { finish: 'brick', floor: 'laminate' })
    else if (r.floor === 'tile' || r.name.toLowerCase().includes('bath')) applyStyle(r.id, { finish: 'tile' })
    else applyStyle(r.id, { wall: '#e9e7e3' })
  }

  // 3. Open brick loggia railing on exterior glazed walls
  const nextOpenings: Record<string, Opening[]> = { ...openings }
  const edgeKey = (a: string, b: string) => (a < b ? a + ':' + b : b + ':' + a)
  const roomEdges = (r: { nodes: string[] }) => {
    const s = new Set<string>()
    for (let i = 0; i < r.nodes.length; i++) s.add(edgeKey(r.nodes[i], r.nodes[(i + 1) % r.nodes.length]))
    return s
  }
  const loggiaRooms = def.rooms.filter((r) => !r.skip && r.floor === 'loggia')
  const loggiaEdgeSets = loggiaRooms.map(roomEdges)
  const otherEdgeSets = def.rooms.filter((r) => !r.skip && r.floor !== 'loggia').map(roomEdges)
  if (loggiaEdgeSets.length) {
    for (const w of def.walls) {
      const k = edgeKey(w.a, w.b)
      if (!loggiaEdgeSets.some((e) => e.has(k)) || otherEdgeSets.some((e) => e.has(k))) continue
      if (nextOpenings[w.id]) continue
      if (!w.openings?.some((o) => o.kind === 'window' && !o.rail)) continue
      const A = nodes[w.a], B = nodes[w.b]
      if (!A || !B) continue
      const L = Math.hypot(B[0] - A[0], B[1] - A[1])
      if (L > 0) nextOpenings[w.id] = [{ kind: 'window', from: 0, to: L, sill: 0, top: CEILING, rail: true }]
    }
  }

  // Helper: only add a decor item if no similar item is nearby and it fits cleanly without collisions
  const tryAdd = (item: Furn, minDist = 0.8, checkFit = true): boolean => {
    if (nextFurn.some((q) => q.id === item.id || (q.type === item.type && near(q, item, minDist)))) return false
    if (checkFit && misplacedReason(item, nodes, customWalls, nextFurn)) return false
    nextFurn = [...nextFurn, item]
    return true
  }

  // 4. Ergonomic office chair for gaming/work desks
  for (const desk of [...nextFurn].filter((q) => q.type === 'gamingDesk')) {
    if (!nextFurn.some((q) => (q.type === 'officeChair' || q.type === 'gamingChair') && near(q, desk, 1.3))) {
      tryAdd(deskChair(desk), 0.6)
    }
  }

  // 5. Flowers on dining / round table
  for (const tbl of [...nextFurn].filter((q) => q.type === 'roundTable' || q.type === 'diningTable')) {
    tryAdd({ id: 'lkFlow_' + tbl.id, type: 'flowers', x: tbl.x, z: tbl.z, rot: 0, y: 0.75 }, 0.8, false)
  }

  // 6. Slat wood wall panel behind living-room TV (+ bedroom painting & wall clock beside bedroom TV)
  const bedRoomIds = new Set(def.rooms.filter((r) => !r.skip && r.name.toLowerCase().includes('bed')).map((r) => r.id))
  for (const tv of [...nextFurn].filter((q) => q.type === 'tv')) {
    const inBed = [...bedRoomIds].some((rid) => inRoom(tv, rid, nodes))
    const fx = Math.sin(tv.rot), fz = Math.cos(tv.rot)
    const tx = Math.cos(tv.rot), tz = -Math.sin(tv.rot)
    if (!inBed) {
      const sz = sizeOf(tv)
      const panel: Furn = {
        id: 'lkSlat_' + tv.id,
        type: 'wallPanel',
        x: tv.x - fx * (sz.d / 2 + 0.015),
        z: tv.z - fz * (sz.d / 2 + 0.015),
        rot: tv.rot,
        y: 0.02,
        w: Math.max(1.8, sz.w + 0.45),
        d: 0.03,
        h: 2.6,
      }
      if (!nextFurn.some((q) => q.type === 'wallPanel' && near(q, panel, 1.2)) && !misplacedReason(panel, nodes, customWalls, [])) {
        nextFurn = nextFurn.map((q) => {
          if (q.id === tv.id || (q.type === 'floatingConsole' && near(q, tv, 0.7))) {
            return { ...q, x: q.x + fx * 0.03, z: q.z + fz * 0.03 }
          }
          return q
        })
        nextFurn = [...nextFurn, panel]
      }
    } else {
      const side = (sizeOf(tv).w / 2) + 0.55
      tryAdd({ id: 'lkPaint_' + tv.id, type: 'painting', style: 'gold', x: tv.x + tx * side, z: tv.z + tz * side, rot: tv.rot, y: 1.0, w: 0.75, d: 0.04, h: 1.05 }, 0.9)
      tryAdd({ id: 'lkClkB_' + tv.id, type: 'wallClock', color: '#1d1e20', x: tv.x - tx * side, z: tv.z - tz * side, rot: tv.rot, y: 1.62, w: 0.3, d: 0.05, h: 0.3 }, 0.9)
    }
  }

  // 7. Dark drapes / curtains at large interior windows (non-loggia, non-bath)
  for (const r of def.rooms) {
    if (r.skip || r.floor === 'loggia' || r.floor === 'tile' || r.name.toLowerCase().includes('bath')) continue
    const edges = roomEdges(r)
    const poly = insetRoom(r, nodes).map(toM)
    for (const w of def.walls) {
      if (!edges.has(edgeKey(w.a, w.b))) continue
      const A = nodes[w.a], B = nodes[w.b]
      if (!A || !B) continue
      const L = Math.hypot(B[0] - A[0], B[1] - A[1])
      if (L < 1) continue
      const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L
      const midPx: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]
      const probe = (s: number): Pt => [(midPx[0] - uz * s) / pxm, (midPx[1] + ux * s) / pxm]
      const step = w.thick / 2 + 12
      const sign = inPoly(probe(step), poly) ? 1 : inPoly(probe(-step), poly) ? -1 : 0
      if (!sign) continue
      const nx = -uz * sign, nz = ux * sign
      const rot = Math.atan2(nx, nz)
      const list = nextOpenings[w.id] ?? openingsOf(w, nodes)
      list.forEach((o, idx) => {
        if (o.kind !== 'window' || o.rail) return
        const from = o.end === 'b' ? L - o.to : o.from
        const to = o.end === 'b' ? L - o.from : o.to
        const winW = (to - from) / pxm
        if (winW < 1.1) return
        const t = (from + to) / 2
        const ox = (A[0] + ux * t) / pxm + nx * (w.thick / 2 / pxm + 0.07)
        const oz = (A[1] + uz * t) / pxm + nz * (w.thick / 2 / pxm + 0.07)
        const cw = Math.min(L / pxm - 0.12, winW + 0.2)
        tryAdd({ id: `lkCur_${w.id}_${idx}`, type: 'curtains', style: 'drapes', color: '#6b5d53', x: ox, z: oz, rot, y: 0.02, w: cw, d: 0.12, h: 2.6 }, 0.9)
      })
    }
  }

  // 8. Loggia decor: slat lounge chair + monstera plant
  for (const r of loggiaRooms) {
    const poly = insetRoom(r, nodes).map(toM)
    if (poly.length < 3) continue
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1])
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs)
    const spanX = maxX - minX, spanZ = maxZ - minZ
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2
    const chairCandidates: [number, number, number][] = spanX >= spanZ
      ? [[minX + spanX * 0.28, cz, 0.7], [minX + spanX * 0.72, cz, -2.2], [cx, cz, 0.4]]
      : [[cx, minZ + spanZ * 0.28, 0.7], [cx, minZ + spanZ * 0.72, -2.2], [cx, cz, 0.4]]
    for (const [x, z, rot] of chairCandidates) {
      if (tryAdd({ id: 'lkChair_' + r.id, type: 'loungeChair', style: 'slat', color: '#cfc3b4', x, z, rot }, 0.9)) break
    }
    const plantCandidates: [number, number][] = [
      [maxX - 0.44, maxZ - 0.44], [minX + 0.44, minZ + 0.44],
      [maxX - 0.44, minZ + 0.44], [minX + 0.44, maxZ - 0.44],
      [cx, cz],
    ]
    for (const [x, z] of plantCandidates) {
      if (tryAdd({ id: 'lkMonst_' + r.id, type: 'plant', style: 'monstera', color: '#4d8a4a', x, z, rot: 0.4, w: 0.62, d: 0.62, h: 1.18 }, 0.8)) break
    }
  }

  // 9. Hall wall lamps beside the bathroom door
  const bathRooms = def.rooms.filter((r) => !r.skip && (r.floor === 'tile' || r.name.toLowerCase().includes('bath')))
  const hallRooms = def.rooms.filter((r) => !r.skip && r.floor !== 'loggia' && r.floor !== 'tile' && !r.name.toLowerCase().includes('bath') && !r.name.toLowerCase().includes('bed'))
  for (const br of bathRooms) {
    const bEdges = roomEdges(br)
    for (const hr of hallRooms) {
      const hEdges = roomEdges(hr)
      const hPoly = insetRoom(hr, nodes).map(toM)
      for (const w of def.walls) {
        const k = edgeKey(w.a, w.b)
        if (!bEdges.has(k) || !hEdges.has(k)) continue
        const A = nodes[w.a], B = nodes[w.b]
        if (!A || !B) continue
        const L = Math.hypot(B[0] - A[0], B[1] - A[1])
        if (L < 1) continue
        const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L
        const midPx: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]
        const probe = (s: number): Pt => [(midPx[0] - uz * s) / pxm, (midPx[1] + ux * s) / pxm]
        const step = w.thick / 2 + 10
        const sign = inPoly(probe(step), hPoly) ? 1 : inPoly(probe(-step), hPoly) ? -1 : 0
        if (!sign) continue
        const nx = -uz * sign, nz = ux * sign
        const rot = Math.atan2(nx, nz)
        const list = nextOpenings[w.id] ?? openingsOf(w, nodes)
        for (const o of list) {
          if (o.kind !== 'door') continue
          const from = o.end === 'b' ? L - o.to : o.from
          const to = o.end === 'b' ? L - o.from : o.to
          const mid = (from + to) / 2
          const halfDoor = (to - from) / 2 / pxm
          const off = halfDoor + 0.28
          for (const dir of [-1, 1]) {
            const dPx = mid + dir * off * pxm
            if (dPx < 0.2 * pxm || dPx > L - 0.2 * pxm) continue
            const lx = (A[0] + ux * dPx) / pxm + nx * (w.thick / 2 / pxm + 0.08)
            const lz = (A[1] + uz * dPx) / pxm + nz * (w.thick / 2 / pxm + 0.08)
            tryAdd({ id: `lkLmp_${w.id}_${dir > 0 ? 1 : 2}`, type: 'wallLamp', style: 'drum', x: lx, z: lz, rot, y: 1.6 }, 0.5)
          }
        }
      }
    }
  }

  // 10. Bathroom upgrades from latest main: electric towel dryer (e43d730) & water heater/boiler (468b890)
  for (const br of bathRooms) {
    const bEdges = roomEdges(br)
    const bPoly = insetRoom(br, nodes).map(toM)
    const bathFurn = nextFurn.filter((f) => inRoom(f, br.id, nodes))

    // Boiler over washer (preferred) or on a free bathroom wall
    if (!bathFurn.some((f) => f.type === 'boiler')) {
      const washer = bathFurn.find((f) => f.type === 'washer')
      let placedBoiler = false
      if (washer) {
        const k = sizeOf(washer).d / 2 - 0.451 / 2
        placedBoiler = tryAdd({ id: 'lkBoil_' + br.id, type: 'boiler', x: washer.x - Math.sin(washer.rot) * k, z: washer.z - Math.cos(washer.rot) * k, rot: washer.rot, y: 1.35 }, 0.6)
      }
      if (!placedBoiler) {
        for (const w of def.walls) {
          if (!bEdges.has(edgeKey(w.a, w.b))) continue
          const A = nodes[w.a], B = nodes[w.b]
          if (!A || !B) continue
          const L = Math.hypot(B[0] - A[0], B[1] - A[1])
          if (L < 0.7 * pxm) continue
          const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L
          const midPx: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]
          const step = w.thick / 2 + 12
          const sign = inPoly([(midPx[0] - uz * step) / pxm, (midPx[1] + ux * step) / pxm], bPoly) ? 1
            : inPoly([(midPx[0] + uz * step) / pxm, (midPx[1] - ux * step) / pxm], bPoly) ? -1 : 0
          if (!sign) continue
          const nx = -uz * sign, nz = ux * sign, rot = Math.atan2(nx, nz)
          for (const frac of [0.25, 0.75, 0.5]) {
            const x = (A[0] + ux * L * frac) / pxm + nx * (w.thick / 2 / pxm + 0.24)
            const z = (A[1] + uz * L * frac) / pxm + nz * (w.thick / 2 / pxm + 0.24)
            if (tryAdd({ id: 'lkBoil_' + br.id, type: 'boiler', x, z, rot, y: 1.35 }, 0.6)) { placedBoiler = true; break }
          }
          if (placedBoiler) break
        }
      }
    }

    // Electric towel warmer on a free bathroom wall
    if (!bathFurn.some((f) => f.type === 'towelWarmer')) {
      let placedDryer = false
      for (const w of def.walls) {
        if (!bEdges.has(edgeKey(w.a, w.b))) continue
        const A = nodes[w.a], B = nodes[w.b]
        if (!A || !B) continue
        const L = Math.hypot(B[0] - A[0], B[1] - A[1])
        if (L < 0.8 * pxm) continue
        const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L
        const midPx: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]
        const step = w.thick / 2 + 12
        const sign = inPoly([(midPx[0] - uz * step) / pxm, (midPx[1] + ux * step) / pxm], bPoly) ? 1
          : inPoly([(midPx[0] + uz * step) / pxm, (midPx[1] - ux * step) / pxm], bPoly) ? -1 : 0
        if (!sign) continue
        const nx = -uz * sign, nz = ux * sign, rot = Math.atan2(nx, nz)
        for (const frac of [0.5, 0.3, 0.7, 0.2, 0.8]) {
          const x = (A[0] + ux * L * frac) / pxm + nx * (w.thick / 2 / pxm + 0.06)
          const z = (A[1] + uz * L * frac) / pxm + nz * (w.thick / 2 / pxm + 0.06)
          if (tryAdd({ id: 'lkTowel_' + br.id, type: 'towelWarmer', x, z, rot, y: 0.9 }, 0.6)) { placedDryer = true; break }
        }
        if (placedDryer) break
      }
    }
  }

  // 11. Climate simulation units (a8b1459): AC unit + electric radiators on free walls in living & bedroom
  for (const r of def.rooms) {
    if (r.skip || r.floor === 'loggia' || r.floor === 'tile' || r.name.toLowerCase().includes('bath') || r.name.toLowerCase().includes('dress')) continue
    const rEdges = roomEdges(r)
    const rPoly = insetRoom(r, nodes).map(toM)
    const roomFurn = nextFurn.filter((f) => inRoom(f, r.id, nodes))

    // AC unit high on a free wall (y = 2.25)
    if (!roomFurn.some((f) => f.type === 'ac')) {
      let placedAc = false
      for (const w of def.walls) {
        if (!rEdges.has(edgeKey(w.a, w.b))) continue
        const A = nodes[w.a], B = nodes[w.b]
        if (!A || !B) continue
        const L = Math.hypot(B[0] - A[0], B[1] - A[1])
        if (L < 1.2 * pxm) continue
        const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L
        const midPx: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]
        const step = w.thick / 2 + 14
        const sign = inPoly([(midPx[0] - uz * step) / pxm, (midPx[1] + ux * step) / pxm], rPoly) ? 1
          : inPoly([(midPx[0] + uz * step) / pxm, (midPx[1] - ux * step) / pxm], rPoly) ? -1 : 0
        if (!sign) continue
        const nx = -uz * sign, nz = ux * sign, rot = Math.atan2(nx, nz)
        for (const frac of [0.5, 0.3, 0.7, 0.2, 0.8]) {
          const x = (A[0] + ux * L * frac) / pxm + nx * (w.thick / 2 / pxm + 0.12)
          const z = (A[1] + uz * L * frac) / pxm + nz * (w.thick / 2 / pxm + 0.12)
          if (tryAdd({ id: 'lkAc_' + r.id, type: 'ac', x, z, rot, y: 2.25 }, 1.2)) { placedAc = true; break }
        }
        if (placedAc) break
      }
    }

    // Electric radiator (style: 'column', y = 0.14) under a window or on a free wall
    if (!roomFurn.some((f) => f.type === 'radiator')) {
      let placedRad = false
      for (const w of def.walls) {
        if (!rEdges.has(edgeKey(w.a, w.b))) continue
        const A = nodes[w.a], B = nodes[w.b]
        if (!A || !B) continue
        const L = Math.hypot(B[0] - A[0], B[1] - A[1])
        if (L < 1.0 * pxm) continue
        const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L
        const midPx: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]
        const step = w.thick / 2 + 12
        const sign = inPoly([(midPx[0] - uz * step) / pxm, (midPx[1] + ux * step) / pxm], rPoly) ? 1
          : inPoly([(midPx[0] + uz * step) / pxm, (midPx[1] - ux * step) / pxm], rPoly) ? -1 : 0
        if (!sign) continue
        const nx = -uz * sign, nz = ux * sign, rot = Math.atan2(nx, nz)
        // First try centered under any standard-sill window on this wall
        for (const o of nextOpenings[w.id] ?? openingsOf(w, nodes)) {
          if (o.kind !== 'window' || o.rail || o.sill < 0.35) continue
          const from = o.end === 'b' ? L - o.to : o.from, to = o.end === 'b' ? L - o.from : o.to
          const mid = (from + to) / 2
          const x = (A[0] + ux * mid) / pxm + nx * (w.thick / 2 / pxm + 0.06)
          const z = (A[1] + uz * mid) / pxm + nz * (w.thick / 2 / pxm + 0.06)
          if (tryAdd({ id: 'lkRad_' + r.id, type: 'radiator', style: 'column', x, z, rot, y: 0.14 }, 1.0)) { placedRad = true; break }
        }
        if (placedRad) break
      }
      // Fallback: free spot on any room wall
      if (!placedRad) {
        for (const w of def.walls) {
          if (!rEdges.has(edgeKey(w.a, w.b))) continue
          const A = nodes[w.a], B = nodes[w.b]
          if (!A || !B) continue
          const L = Math.hypot(B[0] - A[0], B[1] - A[1])
          if (L < 1.1 * pxm) continue
          const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L
          const midPx: Pt = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]
          const step = w.thick / 2 + 12
          const sign = inPoly([(midPx[0] - uz * step) / pxm, (midPx[1] + ux * step) / pxm], rPoly) ? 1
            : inPoly([(midPx[0] + uz * step) / pxm, (midPx[1] - ux * step) / pxm], rPoly) ? -1 : 0
          if (!sign) continue
          const nx = -uz * sign, nz = ux * sign, rot = Math.atan2(nx, nz)
          for (const frac of [0.5, 0.25, 0.75]) {
            const x = (A[0] + ux * L * frac) / pxm + nx * (w.thick / 2 / pxm + 0.06)
            const z = (A[1] + uz * L * frac) / pxm + nz * (w.thick / 2 / pxm + 0.06)
            if (tryAdd({ id: 'lkRad_' + r.id, type: 'radiator', style: 'column', x, z, rot, y: 0.14 }, 1.0)) { placedRad = true; break }
          }
          if (placedRad) break
        }
      }
    }
  }

  // 12. Electric floor heating zones (18fecba): Bathroom (150 W/m²) + Kitchen-living (130 W/m²)
  const floorHeatZones: HeatZone[] = []
  for (const r of def.rooms) {
    if (r.skip || r.floor === 'loggia') continue
    const isBath = r.floor === 'tile' || r.name.toLowerCase().includes('bath')
    const isKitchenLiving = r.name.toLowerCase().includes('kitchen') || r.name.toLowerCase().includes('hall')
    if (!isBath && !isKitchenLiving) continue
    const pts = insetRoom(r, nodes).map(toM)
    if (pts.length >= 3) floorHeatZones.push({ id: 'fh_' + r.id, pts, w: isBath ? 150 : 130 })
  }

  return { furniture: nextFurn, roomStyle: nextStyle, openings: nextOpenings, floorHeatZones }
}
