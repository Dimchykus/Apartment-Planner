// How strong the Wi-Fi is at every point of the flat, and where the router should stand. Pure logic in metres (x = east, z = south, y = up), drawn by Wifi.tsx.
// Received power = the sum of every way the signal takes: straight through the walls, bounced once off a wall, and bent around the edge of a doorway.
// Walls: real thickness and the angle of the ray, with the electrical data of building materials from Recommendation ITU-R P.2040.
// It is an estimate: neighbours' networks, people and small furniture are not in it.
import { CEILING, PX_PER_M, insetRoom, openingsOf, rooms, walls as baseWalls, type Pt, type Wall } from '../plan'
import { CATALOG, sizeOf, type FType, type Furn } from '../catalog'
import { defaultKind, type RoomKind } from '../autofurnish'
import { wallSides } from './wallGeom'

export type Band = '2.4' | '5'
export type Material = 'concrete' | 'brick' | 'block' | 'drywall'
/** What the user set. Everything left out has a default (`withDefaults`). Saved with the flat. */
export type Wifi = {
  x?: number; z?: number; y?: number // where the router stands; without x / z it is next to the internet socket
  rot?: number                      // which way its front looks, radians (0 = +z, as furniture)
  ants?: number[]                   // one entry per outside antenna: degrees from upright, + = to the right seen from the front. [] = antennas inside the case
  power?: number                    // transmit power, %
  width?: Partial<Record<Band, number>> // channel width, MHz
  inner?: Material; outer?: Material // what the walls are made of; left out = guessed from the thickness
  plainGlass?: boolean              // windows without the metal coating that energy-saving glass has
  noItems?: boolean                 // do not count the fridge, washing machine, mirrors …
}
export type Router = Required<Pick<Wifi, 'x' | 'z' | 'y' | 'rot' | 'ants' | 'power'>> & { width: Record<Band, number> }

export const MATERIALS: { id: Material; label: string }[] = [{ id: 'concrete', label: 'Concrete' }, { id: 'brick', label: 'Brick' }, { id: 'block', label: 'Aerated concrete' }, { id: 'drywall', label: 'Drywall' }]
export const DEFAULT_ANTS = [-20, -7, 7, 20]
export const WIDTHS: Record<Band, number[]> = { '2.4': [20, 40], '5': [40, 80, 160] }
export const withDefaults = (w: Wifi, at: { x: number; z: number; rot: number }): Router => ({
  x: w.x ?? at.x, z: w.z ?? at.z, y: w.y ?? 1, rot: w.rot ?? at.rot, ants: w.ants ?? DEFAULT_ANTS, power: w.power ?? 100, width: { '2.4': w.width?.['2.4'] ?? 20, '5': w.width?.['5'] ?? 80 },
})

// ───────────── materials
const GHZ: Record<Band, number> = { '2.4': 2.44, '5': 5.5 }
/** ITU-R P.2040: relative permittivity `e`, conductivity = c · f^d (S/m, f in GHz). Aerated concrete is not in its table: an estimate between brick and plasterboard. */
const STUFF = { concrete: [5.24, 0.0462, 0.7822], brick: [3.91, 0.0238, 0.16], block: [2.2, 0.012, 0.7], drywall: [2.73, 0.0085, 0.9395], chipboard: [2.58, 0.0217, 0.78], glass: [6.31, 0.0036, 1.3394] } as const
type Stuff = keyof typeof STUFF
const dB = (x: number) => 10 * Math.log10(x)

/** Share of the power that bounces off a surface, mean of both polarisations. `cos` = cosine of the angle to the normal. */
function bounce(e: number, cos: number): number {
  const c = Math.max(0.08, cos), t = Math.sqrt(e - 1 + c * c), te = (c - t) / (c + t), tm = (e * c - t) / (e * c + t)
  return (te * te + tm * tm) / 2
}
/** Loss of a ray through a slab, dB. Inside the slab the ray is bent towards the normal, so even a flat ray has a limited way through it. */
export function slabLoss(stuff: Stuff, thick: number, band: Band, cos = 1, faces = 2): number {
  const [e, c, d] = STUFF[stuff], f = GHZ[band], inside = Math.sqrt(1 - (1 - cos * cos) / e)
  return ((1636 * c * f ** d) / Math.sqrt(e)) * (thick / inside) - faces * dB(1 - bounce(e, cos))
}
const PLASTER = 0.03 // brick and block walls: 1.5 cm of cement plaster on both sides, part of their thickness
/** Loss of one wall, dB. A drywall partition is four sheets of 12.5 mm with air between them. */
export const wallLoss = (mat: Material, thick: number, band: Band, cos = 1) => (mat === 'drywall' ? slabLoss('drywall', 0.05, band, cos, 4)
  : mat === 'concrete' ? slabLoss(mat, thick, band, cos) : slabLoss(mat, Math.max(0.03, thick - PLASTER), band, cos) + slabLoss('concrete', PLASTER, band, cos, 0))
/** Without a choice: thick walls carry the house (concrete), thin ones are partitions. */
export const guessMaterial = (thick: number): Material => (thick >= 0.2 ? 'concrete' : thick >= 0.1 ? 'brick' : 'drywall')

type HoleKind = 'air' | 'ajar' | 'door' | 'steel' | 'glass' | 'coated'
const holeLoss = (k: HoleKind, band: Band, cos: number): number => {
  if (k === 'air') return 0
  if (k === 'ajar') return 1.5
  if (k === 'door') return slabLoss('chipboard', 0.04, band, cos)
  if (k === 'steel') return 25
  const glass = slabLoss('glass', 0.008, band, cos, 4) // two panes
  return k === 'glass' ? glass : glass + (band === '5' ? 22 : 18) // a thin layer of metal on the glass
}

// ───────────── the flat as the signal sees it
type Hole = { from: number; to: number; y0: number; y1: number; kind: HoleKind }
type Seg = { id: string; ax: number; az: number; ux: number; uz: number; L: number; t: number; mat: Material; holes: Hole[] }
type Box = { x: number; z: number; c: number; s: number; hw: number; hd: number; y0: number; y1: number; loss: Record<Band, number> }
type Gap = { seg: number; x: number; z: number; y0: number; y1: number } // a doorway between two rooms: the signal bends around its edges
type V = [number, number]
export type WifiRoom = { id: string; name: string; kind: RoomKind; loggia: boolean; poly: V[]; full: V[] }
export type Scene = { segs: Seg[]; boxes: Box[]; gaps: Gap[]; rooms: WifiRoom[]; box: [number, number, number, number] /* x0 z0 x1 z1 */; furniture: Furn[]; sides: Record<string, [string | null, string | null]> }
export type SceneInput = { nodes: Record<string, Pt>; customWalls: Wall[]; furniture: Furn[]; roomKinds: Record<string, RoomKind>; doorState: Record<string, { state?: 0 | 1 | 2 }>; wifi: Wifi }

/** Metal and water stop the signal; the waves that go around a thing this small are why it costs no more. */
const BLOCKS: Partial<Record<FType, [number, number]>> = { fridge: [8, 10], washer: [6, 8], dryer: [6, 8], boiler: [8, 10], mirror: [7, 9], floorMirror: [6, 8], tv: [5, 7], bathtub: [3, 4], radiator: [4, 6], bookcase: [2, 3.5], wardrobe: [2, 3.5] }
const inside = (x: number, z: number, p: V[]) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, zi] = p[i], [xj, zj] = p[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c } return c }

export function wifiScene({ nodes, customWalls, furniture, roomKinds, doorState, wifi }: SceneInput): Scene {
  const walls = [...baseWalls, ...customWalls].filter((w) => nodes[w.a] && nodes[w.b]), sides = wallSides(walls, nodes), px = (p: Pt): V => [p[0] / PX_PER_M, p[1] / PX_PER_M]
  const cold = new Set<string | null>([null, ...rooms.filter((r) => r.floor === 'loggia').map((r) => r.id)])
  const segs: Seg[] = [], gaps: Gap[] = []
  for (const w of walls) {
    const [ax, az] = px(nodes[w.a]), [bx, bz] = px(nodes[w.b]), L = Math.hypot(bx - ax, bz - az), t = w.thick / PX_PER_M
    if (L < 0.03) continue
    const [ra, rb] = sides[w.id] ?? [null, null], ux = (bx - ax) / L, uz = (bz - az) / L
    const holes = openingsOf(w, nodes).map((o): Hole => {
      const set = doorState[w.id + ':' + (o.i ?? 0)]?.state, state = set ?? (t >= 0.21 ? 0 : 1), pane = o.kind === 'window' || o.glass
      const kind: HoleKind = o.rail || (o.kind === 'window' && set === 2) ? 'air' : o.kind === 'door' && state === 2 ? 'air' : o.kind === 'door' && state === 1 ? 'ajar' : pane ? (!wifi.plainGlass && (cold.has(ra) || cold.has(rb)) ? 'coated' : 'glass') : !ra || !rb ? 'steel' : 'door'
      return { from: o.from / PX_PER_M, to: o.to / PX_PER_M, y0: o.sill, y1: o.top, kind }
    })
    for (const h of holes) if (ra && rb && h.kind !== 'steel' && h.to - h.from > 0.4) gaps.push({ seg: segs.length, x: ax + (ux * (h.from + h.to)) / 2, z: az + (uz * (h.from + h.to)) / 2, y0: h.y0 + 0.1, y1: h.y1 - 0.1 })
    segs.push({ id: w.id, ax, az, ux, uz, L, t, mat: (ra && rb ? wifi.inner : wifi.outer) ?? guessMaterial(t), holes })
  }
  const boxes = wifi.noItems ? [] : furniture.flatMap((f): Box[] => {
    const b = BLOCKS[f.type]
    if (!b) return []
    const s = sizeOf(f), y0 = f.y ?? 0
    return [{ x: f.x, z: f.z, c: Math.cos(f.rot), s: Math.sin(f.rot), hw: s.w / 2, hd: Math.max(0.03, s.d / 2), y0, y1: y0 + s.h, loss: { '2.4': b[0], '5': b[1] } }]
  })
  const list = rooms.filter((r) => !r.skip).map((r): WifiRoom => ({ id: r.id, name: r.name, kind: roomKinds[r.id] ?? defaultKind(r), loggia: r.floor === 'loggia', poly: insetRoom(r, nodes).map(px), full: r.nodes.map((id) => px(nodes[id])) }))
  const xs = list.flatMap((r) => r.full.map((p) => p[0])), zs = list.flatMap((r) => r.full.map((p) => p[1]))
  return { segs, boxes, gaps, rooms: list, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], furniture, sides }
}

/** Everything the straight line from A to B has to go through, dB. `skip`: a wall the ray only touches (it bounces off it, or goes through its door). */
function through(sc: Scene, band: Band, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = -1): number {
  const dx = x1 - x0, dz = z1 - z0, h = Math.hypot(dx, dz)
  if (h < 0.02) return 0
  const ux = dx / h, uz = dz / h
  let loss = 0
  for (let i = 0; i < sc.segs.length; i++) {
    if (i === skip) continue
    const s = sc.segs[i], det = uz * s.ux - ux * s.uz
    if (det < 1e-4 && det > -1e-4) continue
    const rx = s.ax - x0, rz = s.az - z0, t = (rz * s.ux - rx * s.uz) / det
    if (t <= 0 || t >= h) continue
    const k = (ux * rz - uz * rx) / det
    if (k < 0 || k > s.L) continue
    const y = y0 + ((y1 - y0) * t) / h, cos = Math.abs(det), o = s.holes.find((q) => k > q.from && k < q.to && y > q.y0 && y < q.y1)
    loss += o ? holeLoss(o.kind, band, cos) : wallLoss(s.mat, s.t, band, cos)
  }
  for (const b of sc.boxes) { // the line in the box's own directions
    const ox = x0 - b.x, oz = z0 - b.z, px = ox * b.c - oz * b.s, pz = ox * b.s + oz * b.c, vx = dx * b.c - dz * b.s, vz = dx * b.s + dz * b.c, vy = y1 - y0
    let a = 0, e = 1
    for (const [p, v, lo, hi] of [[px, vx, -b.hw, b.hw], [pz, vz, -b.hd, b.hd], [y0, vy, b.y0, b.y1]]) {
      if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) { a = 2; break } continue }
      const q = (lo - p) / v, w = (hi - p) / v
      a = Math.max(a, Math.min(q, w)); e = Math.min(e, Math.max(q, w))
    }
    if (e - a > 1e-6) loss += b.loss[band]
  }
  return loss
}

// ───────────── antennas
/** Directions of the antennas in the flat (unit vectors). They lean to the sides of the router. */
export const antennaAxes = (r: Pick<Router, 'rot' | 'ants'>): [number, number, number][] => r.ants.map((a) => { const t = (a * Math.PI) / 180, s = Math.sin(t); return [s * Math.cos(r.rot), Math.cos(t), -s * Math.sin(r.rot)] })
const PEAK = 1.64 // a half-wave antenna at its best, across its length (2.15 dBi)
/** Gain of all antennas together in a direction. Along its length an antenna hardly sends, but walls around it scatter a little there too. */
function gain(axes: [number, number, number][], x: number, y: number, z: number): number {
  if (!axes.length) return 1.2 // antennas inside the case look everywhere
  let sum = 0
  for (const [a, b, c] of axes) {
    const cos = Math.min(1, Math.abs(a * x + b * y + c * z)), sin = Math.sqrt(1 - cos * cos), f = sin < 0.02 ? 0 : Math.cos((Math.PI / 2) * cos) / sin
    sum += Math.max(0.08, f * f)
  }
  return (PEAK * sum) / axes.length
}

// ───────────── power at a point
/** The law limits what a router may radiate: 20 dBm at 2.4 GHz, 23 dBm in the lower 5 GHz channels. */
const EIRP: Record<Band, number> = { '2.4': 20, '5': 23 }
const PHONE = -3 // a phone in a hand hears worse than an ideal antenna, dB
const freeSpace = (band: Band, d: number) => 32.44 + 20 * Math.log10(GHZ[band] * 1000) + 20 * Math.log10(Math.max(0.3, d) / 1000)

/** A function that gives the signal in dBm at any point, for one router and band. */
export function signal(sc: Scene, r: Router, band: Band): (x: number, z: number, y?: number) => number {
  const axes = antennaAxes(r), more = 1.5 * Math.log2(Math.max(1, r.ants.length)) // several antennas fill each other's weak spots
  const tx = EIRP[band] - dB(PEAK) + dB(Math.max(1, r.power) / 100) + more + PHONE, at1 = freeSpace(band, 1)
  const free = (d: number) => at1 + 20 * Math.log10(Math.max(0.3, d))
  const gaps = sc.gaps.map((g) => {
    const y = Math.max(g.y0, Math.min(g.y1, r.y)), dx = g.x - r.x, dy = y - r.y, dz = g.z - r.z, d = Math.hypot(dx, dy, dz) || 0.01
    return { ...g, y, d, ux: dx / d, uz: dz / d, in: dB(gain(axes, dx / d, dy / d, dz / d)) - through(sc, band, r.x, r.y, r.z, g.x, y, g.z, g.seg) }
  })
  const mirrors = sc.segs.map((s) => { const off = (r.x - s.ax) * -s.uz + (r.z - s.az) * s.ux; return { off, x: r.x + 2 * off * s.uz, z: r.z - 2 * off * s.ux } })
  return (x, z, y = 1) => {
    const dx = x - r.x, dy = y - r.y, dz = z - r.z, d = Math.hypot(dx, dy, dz) || 0.01
    let sum = 10 ** ((tx + dB(gain(axes, dx / d, dy / d, dz / d)) - free(d) - through(sc, band, r.x, r.y, r.z, x, y, z)) / 10)
    for (let i = 0; i < mirrors.length; i++) { // once off a wall
      const s = sc.segs[i], q = mirrors[i], off = (x - s.ax) * -s.uz + (z - s.az) * s.ux
      if (off * q.off <= 0) continue
      const way = Math.hypot(x - q.x, dy, z - q.z)
      if (10 ** ((tx + 2.2 - free(way) - 1) / 10) < sum * 0.004) continue // too weak to matter, whatever it bounces off
      const t = q.off / (q.off + off), k0 = (r.x - s.ax) * s.ux + (r.z - s.az) * s.uz, k = k0 + ((x - s.ax) * s.ux + (z - s.az) * s.uz - k0) * t
      if (k < 0 || k > s.L) continue
      const hy = r.y + dy * t, o = s.holes.find((h) => k > h.from && k < h.to && hy > h.y0 && hy < h.y1)
      if (o && (o.kind === 'air' || o.kind === 'ajar')) continue
      const mx = s.ax + s.ux * k, mz = s.az + s.uz * k, cos = (Math.abs(q.off) + Math.abs(off)) / way
      const share = o?.kind === 'coated' || o?.kind === 'steel' ? 0.9 : bounce(STUFF[o ? (o.kind === 'door' ? 'chipboard' : 'glass') : s.mat][0], cos)
      const v: V3 = [(mx - r.x) / (way * t || 0.01), (hy - r.y) / (way * t || 0.01), (mz - r.z) / (way * t || 0.01)]
      sum += 10 ** ((tx + dB(gain(axes, ...v)) - free(way) + dB(share) - through(sc, band, r.x, r.y, r.z, mx, hy, mz, i) - through(sc, band, mx, hy, mz, x, y, z, i)) / 10)
    }
    for (const g of gaps) { // around the edge of a doorway: the sharper the turn, the less is left
      const ex = x - g.x, ez = z - g.z, e = Math.hypot(ex, y - g.y, ez) || 0.01, way = g.d + e
      const turn = Math.acos(Math.max(-1, Math.min(1, (ex * g.ux + ez * g.uz) / (Math.hypot(ex, ez) || 0.01)))) / (Math.PI / 2)
      const bend = 6 + turn * (band === '5' ? 15 : 11)
      const best = tx + g.in - free(way) - bend
      if (10 ** (best / 10) < sum * 0.004) continue
      sum += 10 ** ((best - through(sc, band, g.x, g.y, g.z, x, y, z, g.seg)) / 10)
    }
    return dB(sum)
  }
}
type V3 = [number, number, number]

// ───────────── map and rooms
export type Field = { x0: number; z0: number; step: number; nx: number; nz: number; dbm: Float32Array }
export const PAD = 0.6
/** The signal on a grid over the flat (and a little around it). */
export function field(sc: Scene, r: Router, band: Band, finest = 0.1): Field {
  const [a, b, c, d] = sc.box, step = Math.max(finest, finest * Math.sqrt((c - a) * (d - b) / 100)), /* big flats: as many points, wider apart */ x0 = a - PAD, z0 = b - PAD, nx = Math.ceil((c - a + 2 * PAD) / step) + 1, nz = Math.ceil((d - b + 2 * PAD) / step) + 1
  const at = signal(sc, r, band), dbm = new Float32Array(nx * nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) dbm[j * nx + i] = at(x0 + i * step, z0 + j * step)
  return { x0, z0, step, nx, nz, dbm }
}
export const roomAt = (sc: Scene, x: number, z: number, full = false) => sc.rooms.find((r) => inside(x, z, full ? r.full : r.poly)) ?? null

const FAIR = -67 // enough for video calls everywhere
export type RoomSignal = { id: string; name: string; kind: RoomKind; mean: number; low: number /* the weakest tenth begins here */; good: number /* share of the floor with a good signal */ }
const statsOf = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return { mean: s.reduce((a, b) => a + b, 0) / s.length, low: s[Math.floor(s.length / 10)], good: s.filter((x) => x >= FAIR).length / s.length } }
export function byRoom(sc: Scene, f: Field): RoomSignal[] {
  const got = new Map<string, number[]>()
  for (let j = 0; j < f.nz; j++) for (let i = 0; i < f.nx; i++) { const r = roomAt(sc, f.x0 + i * f.step, f.z0 + j * f.step); if (!r) continue; const v = got.get(r.id); if (v) v.push(f.dbm[j * f.nx + i]); else got.set(r.id, [f.dbm[j * f.nx + i]]) }
  return sc.rooms.flatMap((r) => { const v = got.get(r.id); return v?.length ? [{ id: r.id, name: r.name, kind: r.kind, ...statsOf(v) }] : [] })
}

export const LEVELS = [{ from: -50, label: 'Excellent', text: 'full speed' }, { from: -60, label: 'Very good', text: '4K video, big downloads' }, { from: -67, label: 'Good', text: 'video calls' }, { from: -75, label: 'Fair', text: 'web and music' }, { from: -82, label: 'Weak', text: 'drops out' }, { from: -999, label: 'None', text: 'no connection' }]
export const levelOf = (dbm: number) => LEVELS.find((l) => dbm >= l.from)!

// Wi-Fi 6: signal-to-noise ratio each step needs, and its speed for one stream in a 20 MHz channel
const SNR = [2, 5, 9, 11, 15, 18, 20, 25, 29, 31, 34, 36], RATE = [8.6, 17.2, 25.8, 34.4, 51.6, 68.8, 77.4, 86, 103.2, 114.7, 129, 143.4], WIDER: Record<number, number> = { 20: 1, 40: 2, 80: 4.19, 160: 8.38 }
/** What a phone or laptop with two antennas downloads at this signal, Mbit/s: about 60% of the link speed. */
export function speed(dbm: number, r: Pick<Router, 'ants' | 'width'>, band: Band): number {
  const w = r.width[band], noise = -174 + dB(w * 1e6) + 7, of = (snr: number, n: number) => { const i = SNR.findLastIndex((s) => snr >= s); return i < 0 ? 0 : RATE[i] * n }
  const snr = dbm - noise, two = r.ants.length !== 1
  return Math.round(Math.max(of(snr, 1), two ? of(snr - 3, 2) : 0) * WIDER[w] * 0.6)
}

// ───────────── the best place
export type Goal = Band | 'both'
export type Spot = { x: number; z: number; y: number; rot: number; room: string; on: string /* "on the sideboard", "on the wall" */ }
export type Rated = Spot & { score: number; low: number /* weakest corner of the rooms, dBm, on the band that is worse off */ }
const WEIGHT: Partial<Record<RoomKind, number>> = { bath: 0.35, storage: 0.3, dressing: 0.3, none: 0.6 }
const quality = (dbm: number) => Math.max(0, Math.min(1, (dbm + 85) / 43))

type Probe = { x: number; z: number; w: number }
function probes(sc: Scene, step = 0.45): Probe[] {
  return sc.rooms.flatMap((r) => {
    const xs = r.poly.map((p) => p[0]), zs = r.poly.map((p) => p[1]), out: Probe[] = [], w = r.loggia ? 0.3 : WEIGHT[r.kind] ?? 1
    for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step) for (let z = Math.min(...zs) + step / 2; z < Math.max(...zs); z += step) if (inside(x, z, r.poly)) out.push({ x, z, w })
    return out
  })
}
/** 0..100: the mean signal, the weakest corners and how much of the floor is good. Rooms people live in count more than the bathroom, the wardrobe and the loggia. */
function rate(sc: Scene, r: Router, goal: Goal, pts: Probe[]): { score: number; low: number } {
  const bands: Band[] = goal === 'both' ? ['2.4', '5'] : [goal]
  let score = 0, low = 0
  for (const b of bands) {
    const at = signal(sc, r, b), v = pts.map((p) => ({ q: at(p.x, p.z), w: p.w })).sort((p, q) => p.q - q.q), all = v.reduce((s, p) => s + p.w, 0)
    let left = all / 10, worst = 0, edge = v[0].q
    for (const p of v) { const t = Math.min(left, p.w); worst += quality(p.q) * t; edge = p.q; left -= t; if (left <= 0) break }
    score += (0.5 * v.reduce((s, p) => s + quality(p.q) * p.w, 0)) / all + (0.35 * worst) / (all / 10) + (0.15 * v.reduce((s, p) => s + (p.q >= FAIR ? p.w : 0), 0)) / all
    low = Math.min(low, edge)
  }
  return { score: (score / bands.length) * 100, low }
}
export const rateRouter = (sc: Scene, r: Router, goal: Goal) => rate(sc, r, goal, probes(sc))

/** Things with a top a router can stand on, and how high that top is when it is not the top of the item itself. */
const TOPS: Partial<Record<FType, number | null>> = { dresser: null, sideboard: null, shoeCabinet: null, nightstand: null, bookcase: null, cubeShelf: null, consoleTable: null, floatingConsole: null, sideTable: null, drawerUnit: null, wardrobe: null, shelf: null, desk: 0.75, cornerDesk: 0.75, gamingDesk: 0.75, tvUnit: 0.5 }
export const WALL_Y = 1.9
/** Where a router can really be put: on furniture, or on a free piece of wall. Not in the bathroom (steam) and not on the loggia (frost). */
export function spots(sc: Scene): Spot[] {
  const out: Spot[] = [], ok = new Map(sc.rooms.filter((r) => r.kind !== 'bath' && !r.loggia).map((r) => [r.id, r])), taken = (x: number, z: number, y: number) => sc.furniture.some((f) => { const s = sizeOf(f), dx = x - f.x, dz = z - f.z, c = Math.cos(f.rot), n = Math.sin(f.rot); return (f.y ?? 0) < y + 0.2 && (f.y ?? 0) + s.h > y - 0.15 && Math.abs(dx * c - dz * n) < s.w / 2 + 0.12 && Math.abs(dx * n + dz * c) < s.d / 2 + 0.12 })
  for (const f of sc.furniture) {
    const top = TOPS[f.type]
    if (top === undefined) continue
    const y = (f.y ?? 0) + (top ?? sizeOf(f).h), r = roomAt(sc, f.x, f.z)
    if (!r || !ok.has(r.id) || y > CEILING - 0.25 || out.some((o) => Math.hypot(o.x - f.x, o.z - f.z) < 0.3 && o.y > y)) continue
    out.push({ x: f.x, z: f.z, y, rot: f.rot, room: r.id, on: (f.type === 'shelf' || f.type === 'wardrobe' ? 'on top of the ' : 'on the ') + CATALOG[f.type].label.replace(/ \(.*\)| \/.*/g, '').replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase()) })
  }
  for (const s of sc.segs) for (const [i, side] of [1, -1].entries()) {
    const room = sc.sides[s.id]?.[i]
    if (!room || !ok.has(room)) continue
    const n = Math.max(1, Math.round(s.L / 0.7))
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) * s.L) / n, nx = -s.uz * side, nz = s.ux * side, x = s.ax + s.ux * a + nx * (s.t / 2 + 0.07), z = s.az + s.uz * a + nz * (s.t / 2 + 0.07)
      if (s.holes.some((h) => a > h.from - 0.2 && a < h.to + 0.2 && h.y1 > WALL_Y - 0.15 && h.y0 < WALL_Y + 0.2) || !inside(x, z, ok.get(room)!.poly) || taken(x, z, WALL_Y)) continue
      out.push({ x, z, y: WALL_Y, rot: Math.atan2(nx, nz), room, on: 'on the wall' })
    }
  }
  return out
}

/** Tries every place with the user's own antennas and power. A generator, so that the page stays alive: yields the share done, returns the best places, each in its own corner of the flat. */
export function* findBest(sc: Scene, r: Router, goal: Goal, count = 3): Generator<number, Rated[]> {
  const all = spots(sc), pts = probes(sc), got: Rated[] = []
  for (const [i, s] of all.entries()) { got.push({ ...s, ...rate(sc, { ...r, x: s.x, z: s.z, y: s.y, rot: s.rot }, goal, pts) }); yield (i + 1) / all.length }
  const best: Rated[] = []
  for (const g of got.sort((a, b) => b.score - a.score)) if (best.length < count && !best.some((b) => Math.hypot(b.x - g.x, b.z - g.z) < 1.5)) best.push(g)
  return best
}
