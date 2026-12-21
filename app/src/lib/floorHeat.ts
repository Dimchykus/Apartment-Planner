// Electric floor heating: which part of a room is warm, and how the heating cable lies there. Pure geometry in metres, used by lib/nets.ts (the plan) and FloorHeat.tsx (the editor).
// The user draws a shape; the cable only goes where it may: inside one room, off the walls, and not under things that stand flat on the floor (the heat could not get out and the cable would burn).
import { sizeOf, type FType, type Furn } from '../catalog'

type V = [number, number]
/** One heated area. `w`: power in W/m². `under`: also heat under the furniture. */
export type HeatZone = { id: string; pts: V[]; w?: number; under?: boolean }
export type HeatRoom = { id: string; poly: V[] }
export type HeatLayout = {
  room: string | null
  area: number       // warm floor, m²
  watts: number
  step: number       // distance between the loops, m
  cable: number      // metres of heating cable
  loops: V[][]       // the cable, as it lies; the first point is where the cold lead comes in
  starts: V[]        // one for every piece that does not touch the others: each is a mat of its own with its own cold lead
  warm: V[]          // the middle of every 5 × 5 cm of it
  cut: boolean       // furniture takes a part of the drawn shape
}

export const DENSITY = 150, DENSITIES = [80, 100, 130, 150, 180, 200]
/** A wall thermostat switches 16 A at most. */
export const THERMO_W = 16 * 230
const PER_METRE = 17 // W per metre of a twin heating cable in a thin mat
const MARGIN = 0.1 // off the walls
const CELL = 0.05

/** Stands flat on the floor, or is too low for air to pass under it. */
const FLAT = new Set<FType>(['wardrobe', 'kitchen', 'kitchenIsland', 'fridge', 'washer', 'dryer', 'washerDryer', 'bathtub', 'shower', 'bookcase', 'dresser', 'shoeCabinet', 'cubeShelf', 'tvUnit', 'sideboard', 'drawerUnit', 'bed', 'bunkBed', 'sofa', 'lSofa', 'fireplace', 'piano', 'vanity', 'wc', 'closetShelves', 'toyBox', 'petBed', 'beanBag'])
export const blocksHeat = (f: Furn) => FLAT.has(f.type) && (f.y ?? 0) < 0.08 && !(f.type === 'wc' && f.style === 'wall')

export const inside = (x: number, z: number, p: V[]) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, zi] = p[i], [xj, zj] = p[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c } return c }
export const areaOf = (p: V[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1] }, 0)) / 2
const toEdge = (x: number, z: number, p: V[]) => Math.min(...p.map((a, i) => { const b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) }))

/** The room most of the shape is in. */
export function roomOfZone(pts: V[], rooms: HeatRoom[]): HeatRoom | null {
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), n = new Map<HeatRoom, number>()
  for (let x = Math.min(...xs) + CELL; x < Math.max(...xs); x += 2 * CELL) for (let z = Math.min(...zs) + CELL; z < Math.max(...zs); z += 2 * CELL) if (inside(x, z, pts)) { const r = rooms.find((q) => inside(x, z, q.poly)); if (r) n.set(r, (n.get(r) ?? 0) + 1) }
  return [...n].reduce<[HeatRoom, number] | null>((b, q) => (!b || q[1] > b[1] ? q : b), null)?.[0] ?? null
}

/** `from`: where the thermostat is; the cable starts at that end. `others`: areas drawn before this one, which keep their floor. */
export function layHeat(zone: HeatZone, rooms: HeatRoom[], furniture: Furn[], from?: V, others: V[][] = []): HeatLayout {
  const room = roomOfZone(zone.pts, rooms), w = zone.w ?? DENSITY, step = PER_METRE / w
  const none: HeatLayout = { room: room?.id ?? null, area: 0, watts: 0, step, cable: 0, loops: [], starts: [], warm: [], cut: false }
  if (!room) return none
  const xs = zone.pts.map((p) => p[0]), zs = zone.pts.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), nx = Math.ceil((Math.max(...xs) - x0) / CELL), nz = Math.ceil((Math.max(...zs) - z0) / CELL)
  if (nx < 1 || nz < 1 || nx * nz > 400000) return none
  const things = zone.under ? [] : furniture.filter(blocksHeat).map((f) => { const s = sizeOf(f); return { x: f.x, z: f.z, c: Math.cos(f.rot), s: Math.sin(f.rot), hw: s.w / 2 + 0.03, hd: s.d / 2 + 0.03 } })
  const drawn = (x: number, z: number) => inside(x, z, zone.pts) && inside(x, z, room.poly) && toEdge(x, z, room.poly) >= MARGIN - 1e-6 && !others.some((o) => inside(x, z, o))
  const covered = (x: number, z: number) => things.some((t) => { const dx = x - t.x, dz = z - t.z; return Math.abs(dx * t.c - dz * t.s) < t.hw && Math.abs(dx * t.s + dz * t.c) < t.hd })
  // the warm floor as small squares, in pieces that touch
  const cell = new Int32Array(nx * nz).fill(-1)
  let want = 0
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL; if (!drawn(x, z)) continue; want++; if (!covered(x, z)) cell[j * nx + i] = 0 }
  const sizes = [0]
  for (let k = 0; k < cell.length; k++) {
    if (cell[k] !== 0) continue
    const id = sizes.length, todo = [k]
    cell[k] = id; sizes.push(0)
    while (todo.length) { const q = todo.pop()!, i = q % nx; sizes[id]++; for (const t of [i > 0 ? q - 1 : -1, i < nx - 1 ? q + 1 : -1, q - nx, q + nx]) if (t >= 0 && t < cell.length && cell[t] === 0) { cell[t] = id; todo.push(t) } }
  }
  const keep = sizes.map((n, i) => i > 0 && n * CELL * CELL >= 0.15) // a scrap behind the toilet is not worth a mat
  const total = sizes.reduce((s, n, i) => s + (keep[i] ? n : 0), 0)
  if (!total) return { ...none, cut: want > 0 }
  // loops run along the longer side
  const long = nx >= nz, U = long ? nx : nz, Vn = long ? nz : nx, at = (u: number, v: number) => cell[long ? v * nx + u : u * nx + v], pos = (u: number, v: number): V => (long ? [x0 + u, z0 + v] : [x0 + v, z0 + u])
  type Row = { part: number; row: number; a: number; b: number; v: number; used: boolean }
  const rows: Row[][] = [], lines = Math.max(1, Math.floor((Vn * CELL) / step)), off = (Vn * CELL - (lines - 1) * step) / 2
  for (let r = 0; r < lines; r++) {
    const v = off + r * step, vi = Math.min(Vn - 1, Math.floor(v / CELL)), out: Row[] = []
    for (let u = 0; u < U; ) { const p = at(u, vi); let e = u; while (e < U && at(e, vi) === p) e++; if (p > 0 && keep[p] && e - u >= 3) out.push({ part: p, row: r, a: u * CELL + 0.03, b: e * CELL - 0.03, v, used: false }); u = e }
    rows.push(out)
  }
  // start from the corner nearest to the thermostat
  const all = rows.flat(), f = from && (long ? [from[0] - x0, from[1] - z0] : [from[1] - z0, from[0] - x0]), down = !f || f[1] <= (Vn * CELL) / 2, left = !f || f[0] <= (U * CELL) / 2
  const order = [...all].sort((p, q) => p.part - q.part || (down ? p.row - q.row : q.row - p.row) || (left ? p.a - q.a : q.b - p.b)), dir = down ? 1 : -1, loops: V[][] = [], starts = new Map<number, V>()
  for (const first of order) {
    if (first.used) continue
    const pts: V[] = []
    let cur: Row | undefined = first, right = left
    while (cur) {
      const c: Row = cur
      c.used = true
      pts.push(pos(right ? c.a : c.b, c.v), pos(right ? c.b : c.a, c.v))
      const next: Row | undefined = rows[c.row + dir]?.filter((q) => !q.used && q.part === c.part && Math.min(q.b, c.b) - Math.max(q.a, c.a) > 0.1).sort((p, q) => Math.min(q.b, c.b) - Math.max(q.a, c.a) - Math.min(p.b, c.b) + Math.max(p.a, c.a))[0]
      if (next) { const mid = (c.v + next.v) / 2, e = right ? c.b : c.a, n = right ? next.b : next.a; if (Math.abs(e - n) > 0.02) pts.push(pos(e, mid), pos(n, mid)) }
      right = !right; cur = next
    }
    loops.push(pts)
    if (!starts.has(first.part)) starts.set(first.part, pts[0])
  }
  const warm: V[] = []
  cell.forEach((id, q) => { if (id > 0 && keep[id]) warm.push([x0 + ((q % nx) + 0.5) * CELL, z0 + (Math.floor(q / nx) + 0.5) * CELL]) })
  const area = total * CELL * CELL, watts = Math.round((area * w) / 5) * 5
  return { room: room.id, area, watts, step, cable: watts / PER_METRE, loops, starts: [...starts.values()], warm, cut: total < want * 0.97 }
}

// ───────────── editing a shape
const same = (a: number, b: number) => Math.abs(a - b) < 0.011
const r5 = (v: number) => Math.round(v * 20) / 20
/** Moves a corner. Sides that run straight along the plan stay straight, so a rectangle stays a rectangle. */
export function moveCorner(pts: V[], i: number, x: number, z: number): V[] {
  const n = pts.length, [ox, oz] = pts[i], out = pts.map((p) => [...p] as V), to: V = [r5(x), r5(z)]
  for (const k of [(i + n - 1) % n, (i + 1) % n]) { if (same(pts[k][0], ox)) out[k][0] = to[0]; else if (same(pts[k][1], oz)) out[k][1] = to[1] }
  out[i] = to
  return valid(out) ? out : pts
}
/** Moves the side between corner i and the next one, square to itself. */
export function moveSide(pts: V[], i: number, dx: number, dz: number): V[] {
  const n = pts.length, j = (i + 1) % n, [a, b] = [pts[i], pts[j]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, k = r5(dx * nx + dz * nz), out = pts.map((p) => [...p] as V)
  for (const q of [i, j]) out[q] = [pts[q][0] + nx * k, pts[q][1] + nz * k]
  return valid(out) ? out : pts
}
export const moveZone = (pts: V[], dx: number, dz: number): V[] => pts.map(([x, z]) => [x + r5(dx), z + r5(dz)])
/** Big enough, and no side crosses another. */
export function valid(p: V[]): boolean {
  if (p.length < 3 || areaOf(p) < 0.1) return false
  const o = (a: V, b: V, c: V) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  for (let i = 0; i < p.length; i++) for (let j = i + 2; j < p.length; j++) {
    if (!i && j === p.length - 1) continue
    const [a, b, c, d] = [p[i], p[i + 1], p[j], p[(j + 1) % p.length]]
    if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) return false
  }
  return true
}
export const rect = (a: V, b: V): V[] => { const x0 = r5(Math.min(a[0], b[0])), x1 = r5(Math.max(a[0], b[0])), z0 = r5(Math.min(a[1], b[1])), z1 = r5(Math.max(a[1], b[1])); return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] }
export const heatId = () => 'heat' + Math.random().toString(36).slice(2, 7)
