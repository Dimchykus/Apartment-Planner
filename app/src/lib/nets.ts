// Wires and pipes of the flat: where the sockets, lamps, switches and taps are, how the cables and pipes get to them, and how much of each is needed.
// Cables and pipes follow the walls the way they are really laid: straight down from the ceiling (or up from the floor) to each point, never at an angle.
// Pure logic in metres (x = east, z = south, y = up); drawn by Utilities.tsx, the panel itself is in lib/panel.ts.
import { CEILING, PX_PER_M, insetRoom, openingsOf, rooms, walls as baseWalls, flat, type Pt, type Wall } from '../plan'
import { kitchenPlan, sizeOf, CATALOG, type FType, type Furn } from '../catalog'
import { defaultKind, type RoomKind } from '../autofurnish'
import { kindInfo } from '../roomkinds'
import { GROUP_LABEL, type Light, type LightGroup, type Switch } from '../wiring'
import { THERMO_W, layHeat, type HeatLayout, type HeatZone } from './floorHeat'
import { allDevices, autoPanel, connectNeeds, isHeatKey, ownLine, coresOf, inverterBack, isBreaker, wiringOf, type Device, type Inverter, type Load, type Need, type Panel, type RoomLine, demand } from './panel'

export type V3 = [number, number, number]
export type Spot = { x: number; z: number; y?: number }
export type Riser = Spot & { id: string }
/** What the user changed. Everything left out is worked out from the walls and the furniture, and follows them. */
export type Nets = {
  panel?: Panel
  inverter?: Inverter
  split?: 'use' | 'room'            // automatic panel: a breaker for every purpose, or one for every room
  at?: { panel?: Spot; inverter?: Spot }
  risers?: Riser[]                  // vertical water and sewer pipes of the building
  run?: 'ceiling' | 'floor'         // how the socket cables go (lighting always goes along the ceiling)
  pipes?: 'manifold' | 'tee'        // a pipe of its own to every tap, or one pipe with branches
  reserve?: number                  // extra length, %
  add?: { id: string; x: number; z: number; y: number; name: string; key?: string }[] // sockets the user added
  off?: string[]                    // automatic points that are not wanted
  move?: Record<string, Spot>       // points moved by hand
  count?: Record<string, number>    // sockets in one frame, when there is more than one
  heat?: HeatZone[]                 // electric floor heating: the areas the user drew. One thermostat per room switches all of them in it
  assign?: Record<string, string>   // point id -> what it belongs to, when the user chose another circuit ("sockets:r4", "fridge" …)
}
export type PointKind = 'socket' | 'outlet' /* cable end for a fixed appliance */ | 'light' | 'switch' | 'fan' /* in the ventilation opening, under the ceiling */ | 'thermo' /* thermostat of the floor heating */ | 'bond' /* metal that is earthed */
export type NetPoint = { id: string; kind: PointKind; name: string; room: string | null; x: number; y: number; z: number; nx: number; nz: number; wall?: string; key: string; watts: number; rooms?: string[]; group?: string; own?: boolean; n?: number /* sockets side by side */ }
export type PipeKind = 'cold' | 'hot' | 'drain'
export type WetPoint = { id: string; kind: PipeKind; name: string; room: string | null; x: number; y: number; z: number; dn: number }
export type Layer = 'power' | 'light' | 'earth' | 'feed' | 'vent' /* cables of the fans */ | 'heat' | PipeKind
export type Run = { id: string; layer: Layer; line: string /* device id of the breaker, or 'mains' | 'inv-in' | 'inv-out' | 'battery' | 'bond' | 'cold' | 'hot' | 'drain' */; pts: V3[]; len: number; size: string; color: string; to?: string }
export type Line = { dev: Device; no: number; color: string; size: string; points: NetPoint[]; len: number; load: Load; backup: boolean }
export type Bom = { size: string; what: string; len: number; color: string }
/** One area of floor heating as it is laid. `leads`: from the thermostat down the wall and over the floor to each mat. */
export type HeatPlan = HeatLayout & { zone: HeatZone; name: string; leads: V3[][]; sensor: V3 | null }
export type NetPlan = {
  heat: HeatPlan[]; heatRooms: { id: string; name: string; poly: [number, number][] }[]
  panel: Panel; inverter: Inverter | null; panelAt: NetPoint; inverterAt: NetPoint | null; risers: Riser[]
  ways: Map<string, { len: number; via: string | null /* the point before it, null = the panel */ }> // cable from a point back to the panel
  points: NetPoint[]; wet: WetPoint[]; runs: Run[]; lines: Line[]; loads: Map<string, Load>; needs: Need[]; rooms: RoomLine[]; water: { main: string | null /* riser the cold water comes from; null = every riser has cold and hot */ }; unserved: NetPoint[]
  cables: Bom[]; pipes: Bom[]; notes: { about: 'panel' | 'pipes' | 'heat'; text: string }[]
}

/** Sockets of one frame stand 71 mm apart. */
export const SOCKET_STEP = 0.071
export const RUN_CEIL = CEILING - 0.04, RUN_FLOOR = -0.03
/** Drains fall 2.5 cm per metre towards the riser: between the 3 cm a Ø50 pipe wants and the 2 cm of a Ø110. */
export const SLOPE = 0.025
const FAN_Y = CEILING - 0.25, THERMO_Y = 1.05 // as high as the light switches
const RESERVE_PANEL = 0.8, RESERVE_BOX = 0.15 // cable left hanging in the panel and in every box
export const COLORS = { cold: '#2f7de1', hot: '#e2483d', drain: '#b0692c', vent: '#14b8c4', heat: '#ff5a1f', bond: '#7fae1b', mains: '#d81e5b', inverter: '#12a150', battery: '#0f766e', backup: '#f59f00' }
const PALETTE = ['#f08c00', '#7048e8', '#1c7ed6', '#d6336c', '#2b8a3e', '#0c8599', '#a0522d', '#e8590c', '#364fc7', '#82a80d', '#ae3ec9', '#c92a2a', '#087f5b', '#5c6f82', '#e67700', '#1098ad'] // neighbours differ as much as possible
export const DEFAULT_INVERTER: Inverter = { kw: 5, batteries: 1, kwh: 5.1, avgW: 350 }

type V = [number, number]
const dist = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1])
const inPoly = (p: V, poly: V[]) => {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
const lenOf = (pts: V3[]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]) : 0), 0)
const tidy = (pts: V3[]) => pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]) > 0.004)

// ───────────── walls
type Op = { from: number; to: number; sill: number; top: number; door: boolean }
type W = { id: string; a: V; u: V; n: V; L: number; t: number; ops: Op[] }
type Att = { w: W; s: number; side: 1 | -1 }
function wallsOf(nodes: Record<string, Pt>, custom: Wall[]): W[] {
  return [...baseWalls, ...custom].flatMap((w) => {
    const A = nodes[w.a], B = nodes[w.b]
    if (!A || !B) return []
    const a: V = [A[0] / PX_PER_M, A[1] / PX_PER_M], b: V = [B[0] / PX_PER_M, B[1] / PX_PER_M], L = dist(a, b)
    if (L < 0.03) return []
    const u: V = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]
    return [{ id: w.id, a, u, n: [-u[1], u[0]] as V, L, t: w.thick / PX_PER_M, ops: openingsOf(w, nodes).map((o) => ({ from: o.from / PX_PER_M, to: o.to / PX_PER_M, sill: o.sill, top: o.top, door: o.kind === 'door' })) }]
  })
}
const on = (w: W, s: number): V => [w.a[0] + w.u[0] * s, w.a[1] + w.u[1] * s]
const face = (q: Att, off = 0): V => { const p = on(q.w, q.s), d = q.side * (q.w.t / 2 + off); return [p[0] + q.w.n[0] * d, p[1] + q.w.n[1] * d] }
/** Nearest place along the wall where nothing opens between heights y0 and y1. */
function clear(w: W, s: number, y0: number, y1: number, gap: number): number {
  const hit = (q: number) => w.ops.find((o) => q > o.from - gap + 0.001 && q < o.to + gap - 0.001 && o.sill < y1 && o.top > y0)
  const lim = (q: number) => Math.max(Math.min(0.04, w.L / 2), Math.min(w.L - Math.min(0.04, w.L / 2), q))
  if (!hit(s)) return lim(s)
  let lo = s, hi = s
  for (let o = hit(lo); o && lo > -1; o = hit(lo)) lo = o.from - gap
  for (let o = hit(hi); o && hi < w.L + 1; o = hit(hi)) hi = o.to + gap
  const okLo = lo > 0.02, okHi = hi < w.L - 0.02
  return lim(okLo && (!okHi || s - lo <= hi - s) ? lo : okHi ? hi : s - lo < hi - s ? lo : hi)
}
/** The wall a point belongs to. `n`: only faces that look this way (the back of a wardrobe stands at a wall that looks at the room). */
function nearest(ws: W[], p: V, n?: V): (Att & { d: number }) | null {
  let best: (Att & { d: number }) | null = null
  for (const w of ws) {
    const dx = p[0] - w.a[0], dz = p[1] - w.a[1], s = dx * w.u[0] + dz * w.u[1], h = dx * w.n[0] + dz * w.n[1]
    let side: 1 | -1 = h >= 0 ? 1 : -1
    if (n) { const c = w.n[0] * n[0] + w.n[1] * n[1]; if (Math.abs(c) < 0.8) continue; side = c > 0 ? 1 : -1 }
    const over = Math.max(0, -s, s - w.L), d = Math.hypot(over, Math.max(0, side * h - w.t / 2, n ? w.t / 2 - side * h : 0))
    if (!best || d < best.d - 0.001) best = { w, s: Math.max(0.02, Math.min(w.L - 0.02, s)), side, d }
  }
  return best
}

// ───────────── the way along the walls
type Node = { p: V; e: { to: number; d: number }[] }
/** Corners, T-junctions and the places where cables leave a wall, joined along the walls. `high`: an opening up to the ceiling blocks the way. */
function makeGraph(ws: W[], stops: { w: W; s: number }[], high: boolean) {
  const nodes: Node[] = []
  const corner = (p: V) => { let i = nodes.findIndex((q) => dist(q.p, p) < 0.06); if (i < 0) { nodes.push({ p, e: [] }); i = nodes.length - 1 } return i }
  const link = (a: number, b: number) => { if (a === b) return; const d = dist(nodes[a].p, nodes[b].p); nodes[a].e.push({ to: b, d }); nodes[b].e.push({ to: a, d }) }
  const along = new Map<W, { s: number; i: number }[]>(ws.map((w) => [w, [{ s: 0, i: corner(w.a) }, { s: w.L, i: corner(on(w, w.L)) }]]))
  const corners = nodes.length
  for (const w of ws) for (let i = 0; i < corners; i++) {
    const [x, z] = nodes[i].p, dx = x - w.a[0], dz = z - w.a[1], s = dx * w.u[0] + dz * w.u[1]
    if (s > 0.05 && s < w.L - 0.05 && Math.abs(dx * w.n[0] + dz * w.n[1]) < w.t / 2 + 0.12) along.get(w)!.push({ s, i })
  }
  const at = stops.map(({ w, s }) => { nodes.push({ p: on(w, s), e: [] }); along.get(w)!.push({ s, i: nodes.length - 1 }); return nodes.length - 1 })
  for (const [w, l] of along) {
    l.sort((a, b) => a.s - b.s)
    for (let k = 1; k < l.length; k++) if (!high || !w.ops.some((o) => o.top > RUN_CEIL && o.from < l[k].s - 0.03 && o.to > l[k - 1].s + 0.03)) link(l[k - 1].i, l[k].i)
  }
  // pieces that hang on nothing (a wall in the middle of a room, the far side of an open balcony): the shortest straight jump
  for (;;) {
    const seen = new Set([0]), q = [0]
    while (q.length) for (const e of nodes[q.pop()!].e) if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to) }
    if (seen.size >= nodes.length) break
    let b: [number, number, number] = [Infinity, 0, 0]
    for (const i of seen) nodes.forEach((n, j) => { if (!seen.has(j)) { const d = dist(nodes[i].p, n.p); if (d < b[0]) b = [d, i, j] } })
    link(b[1], b[2])
  }
  const cache = new Map<number, { d: number[]; prev: number[] }>()
  const from = (src: number) => {
    const c = cache.get(src)
    if (c) return c
    const d = nodes.map(() => Infinity), prev = nodes.map(() => -1), done = new Set<number>()
    d[src] = 0
    for (;;) {
      let i = -1
      d.forEach((v, k) => { if (v < Infinity && !done.has(k) && (i < 0 || v < d[i])) i = k })
      if (i < 0) break
      done.add(i)
      for (const e of nodes[i].e) if (d[i] + e.d < d[e.to] - 1e-9) { d[e.to] = d[i] + e.d; prev[e.to] = i }
    }
    const r = { d, prev }
    cache.set(src, r)
    return r
  }
  const path = (a: number, b: number) => { const { prev } = from(a), out = [b]; while (out[0] !== a && prev[out[0]] >= 0) out.unshift(prev[out[0]]); return out }
  return { nodes, at, from, path }
}

// ───────────── the plan
export type NetInput = { nodes: Record<string, Pt>; customWalls: Wall[]; furniture: Furn[]; roomKinds: Record<string, RoomKind>; lights: Light[]; switches: Switch[]; nets: Nets }

const APPL: Partial<Record<FType, { y: number; w: number; key?: string; name: string }>> = {
  fridge: { y: 0.6, w: 250, key: 'fridge', name: 'Fridge' }, washer: { y: 0.6, w: 2200, key: 'washer', name: 'Washing machine' }, dryer: { y: 0.6, w: 2500, key: 'dryer', name: 'Tumble dryer' }, washerDryer: { y: 0.6, w: 2200, key: 'washer', name: 'Washing machine' },
  tv: { y: 0.3, w: 150, name: 'TV' }, tvUnit: { y: 0.55, w: 150, name: 'TV' }, desk: { y: 0.45, w: 500, name: 'Desk' }, gamingDesk: { y: 0.45, w: 600, name: 'Work desk' }, cornerDesk: { y: 0.45, w: 500, name: 'Desk' },
  dressingTable: { y: 0.85, w: 1200, name: 'Dressing table' }, nightstand: { y: 0.65, w: 60, name: 'Bedside' }, floorLamp: { y: 0.3, w: 40, name: 'Floor lamp' }, treadmill: { y: 0.3, w: 1100, name: 'Treadmill' },
  speaker: { y: 0.3, w: 60, name: 'Speaker' }, fireplace: { y: 0.4, w: 1800, name: 'Fireplace' }, fan: { y: 0.3, w: 60, name: 'Fan' }, piano: { y: 0.3, w: 40, name: 'Piano' }, kitchenIsland: { y: 0.6, w: 1000, key: 'kitchen', name: 'Island' }, sofa: { y: 0.3, w: 60, name: 'Sofa' }, lSofa: { y: 0.3, w: 60, name: 'Sofa' },
}
const KEY_LABEL: Record<string, string> = { boiler: 'Water heater', hob: 'Hob', oven: 'Oven', dish: 'Dishwasher', kitchen: 'Kitchen worktop', washer: 'Washing machine', dryer: 'Tumble dryer', bath: 'Bathroom', ac: 'Air conditioner', fridge: 'Fridge', net: 'Internet, intercom', vent: 'Fans', inverter: 'Inverter' }
const ORDER = ['fridge', 'net', 'kitchen', 'dish', 'bath', 'vent', 'washer', 'dryer', 'boiler', 'hob', 'oven', 'ac']
const CALM: RoomKind[] = ['bedroom', 'office', 'dressing', 'bath', 'none']

/** The front door and the way in: where the panel goes by default, to the right as you enter. */
function entrance(ws: W[], roomAt: (p: V) => string | null) {
  let best: { w: W; o: Op; side: 1 | -1 } | null = null
  for (const w of ws) for (const o of w.ops) {
    if (!o.door) continue
    const mid = on(w, (o.from + o.to) / 2), k = w.t / 2 + 0.3, a = roomAt([mid[0] + w.n[0] * k, mid[1] + w.n[1] * k]), b = roomAt([mid[0] - w.n[0] * k, mid[1] - w.n[1] * k])
    if (!!a === !!b) continue
    if (!best || o.to - o.from > best.o.to - best.o.from) best = { w, o, side: a ? 1 : -1 }
  }
  return best
}

export function planNets({ nodes, customWalls, furniture, roomKinds, lights, switches, nets }: NetInput): NetPlan {
  const ws = wallsOf(nodes, customWalls), notes: NetPlan['notes'] = []
  const info = rooms.filter((r) => !r.skip).map((r) => ({ r, poly: insetRoom(r, nodes).map(([x, y]) => [x / PX_PER_M, y / PX_PER_M] as V), kind: roomKinds[r.id] ?? defaultKind(r) }))
  const roomAt = (p: V) => info.find((q) => inPoly(p, q.poly))?.r.id ?? null
  const roomName = (id: string | null) => { const q = info.find((i) => i.r.id === id); return !q ? 'Flat' : roomKinds[q.r.id] ? kindInfo(q.kind).label.replace(/ [(/].*$/, '') : q.r.name }
  const kindOf = (id: string | null) => info.find((q) => q.r.id === id)?.kind
  const local = (f: Furn, lx: number, lz: number): V => [f.x + Math.cos(f.rot) * lx + Math.sin(f.rot) * lz, f.z - Math.sin(f.rot) * lx + Math.cos(f.rot) * lz]
  const front = (f: Furn): V => [Math.sin(f.rot), Math.cos(f.rot)]
  /** A place on a wall at height y, kept clear of doors and windows. */
  const onWall = (q: Att, y: number, gap = 0.1, n = 1) => {
    const half = ((n - 1) * SOCKET_STEP) / 2, end = half + q.w.t / 2 + 0.06, s0 = clear(q.w, q.s, y - 0.04, y + 0.04, gap + half) // a long frame also keeps off the corners
    const w = { ...q, s: n > 1 && q.w.L > 2 * end ? Math.max(end, Math.min(q.w.L - end, s0)) : s0 }, p = face(w, 0.01)
    return { x: p[0], y, z: p[1], nx: w.w.n[0] * w.side, nz: w.w.n[1] * w.side, wall: w.w.id as string | undefined, room: roomAt(face(w, 0.12)) }
  }
  /** The wall behind an item, `lx` metres to the side of its middle. */
  const behind = (f: Furn, lx = 0, reach = 0.9): Att | null => {
    const p = local(f, lx, -sizeOf(f).d / 2), a = nearest(ws, p, front(f)), b = nearest(ws, p)
    return a && a.d < reach ? a : b && b.d < reach ? b : null
  }
  const covers = (f: Furn, p: V, pad: number) => { const s = sizeOf(f), dx = p[0] - f.x, dz = p[1] - f.z; return Math.abs(dx * Math.cos(f.rot) - dz * Math.sin(f.rot)) < s.w / 2 + pad && Math.abs(dx * Math.sin(f.rot) + dz * Math.cos(f.rot)) < s.d / 2 + pad }
  const hidden = (p: V, y: number, pad = 0.04, inside?: Furn) => furniture.find((f) => f !== inside && f.type !== 'curtains' && f.type !== 'rug' && (f.y ?? 0) < y + 0.05 && (f.y ?? 0) + sizeOf(f).h > y - 0.05 && covers(f, p, pad))
  const taken: V[] = [] // where the inverter hangs
  /** Free places on the walls of a room at height y. */
  const free = (id: string, y: number, inside?: Furn /* this one may stand in front */): Att[] => {
    const q = info.find((i) => i.r.id === id), out: Att[] = []
    q?.poly.forEach((a, i) => {
      const b = q.poly[(i + 1) % q.poly.length], L = dist(a, b)
      for (let s = 0.15; s < L - 0.1; s += 0.1) {
        const p: V = [a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L], w = nearest(ws, p)
        if (!w || w.d > 0.08 || w.s < 0.06 || w.s > w.w.L - 0.06 || Math.abs(clear(w.w, w.s, y - 0.04, y + 0.04, 0.12) - w.s) > 0.01) continue
        const f = face(w, 0.1)
        if (roomAt(f) === id && !hidden(f, y, 0.04, inside) && !taken.some((t) => dist(t, f) < 0.45)) out.push({ w: w.w, s: w.s, side: w.side })
      }
    })
    return out
  }
  const closest = (l: Att[], p: V) => l.reduce<Att | null>((b, a) => (!b || dist(face(a), p) < dist(face(b), p) ? a : b), null)
  const placed = (p: Spot, y: number, n = 1) => { const a = nearest(ws, [p.x, p.z]); return a ? onWall(a, p.y ?? y, 0.1, n) : { x: p.x, y: p.y ?? y, z: p.z, nx: 0, nz: 1, room: roomAt([p.x, p.z]) } }

  // ── panel and inverter
  const door = entrance(ws, roomAt), start: V = [flat.start.pos[0] / PX_PER_M, flat.start.pos[1] / PX_PER_M]
  const autoPanelSpot = (): Att | null => {
    if (!door) return nearest(ws, start)
    const { w, o, side } = door, into: V = [w.n[0] * side, w.n[1] * side], right: V = [-into[1], into[0]], dir = right[0] * w.u[0] + right[1] * w.u[1] > 0 ? 1 : -1
    const jamb = dir > 0 ? o.to : o.from
    for (const [d, edge] of [[dir, jamb], [-dir, dir > 0 ? o.from : o.to]]) { // the right side first; then round the corner on the right; the left side last
      let room = 0
      while (room < 1 && edge + d * (room + 0.05) > 0 && edge + d * (room + 0.05) < w.L && roomAt(face({ w, s: edge + d * (room + 0.05), side }, 0.1))) room += 0.05
      if (room >= 0.45) return { w, s: edge + d * Math.min(0.32, room / 2 + 0.03), side }
      if (d === dir) {
        const c = face({ w, s: edge + d * room, side }), p: V = [c[0] + into[0] * 0.35, c[1] + into[1] * 0.35], q = nearest(ws, p, [-right[0], -right[1]])
        if (q && q.d < 0.4) return q
      }
    }
    return { w, s: jamb + dir * 0.2, side }
  }
  const base = { key: '', watts: 0 }
  const auto = autoPanelSpot()
  const panelPos = nets.at?.panel ? placed(nets.at.panel, 1.5) : auto ? onWall(auto, 1.5, 0.22) : { x: start[0], y: 1.5, z: start[1], nx: 0, nz: 1, room: roomAt(start) }
  const panelAt: NetPoint = { ...base, id: 'panel', kind: 'outlet', name: 'Panel', ...panelPos }
  const pv: V = [panelAt.x, panelAt.z], cover = hidden([pv[0] + panelAt.nx * 0.1, pv[1] + panelAt.nz * 0.1], 1.5)
  if (cover) notes.push({ about: 'panel', text: `The panel is behind "${CATALOG[cover.type].label}": leave an opening in its back, or move one of them.` })
  let inverterAt: NetPoint | null = null
  const INV_Y = 1.4 // its middle: the battery stands on the floor under it, with room for air between them
  if (nets.inverter) {
    let pos = nets.at?.inverter ? placed(nets.at.inverter, INV_Y) : null
    const pn: V = [panelAt.nx, panelAt.nz]
    if (!pos && cover) { // the panel is in a wardrobe: the inverter hangs next to it, in the same one
      const fits = (a: Att) => {
        const f = face(a, 0.1), q = face(a), u = a.w.u, out = (q[0] - pv[0]) * pn[0] + (q[1] - pv[1]) * pn[1], n = a.w.n[0] * a.side * pn[0] + a.w.n[1] * a.side * pn[1]
        return [-0.21, 0, 0.21].every((d) => covers(cover, [f[0] + u[0] * d, f[1] + u[1] * d], 0.04)) && (n > 0.9 ? dist(q, pv) > 0.42 : out > 0.3) // clear of the panel on its own wall, or round the corner
      }
      const spot = closest(free(panelAt.room ?? '', INV_Y, cover).filter(fits), pv)
      if (spot) { pos = onWall(spot, INV_Y, 0.2); notes.push({ about: 'panel', text: `The inverter is inside "${CATALOG[cover.type].label}": it gets warm, so cut openings for air at the bottom and the top and keep clothes 30 cm away.` }) }
    }
    if (!pos) { // beside the panel if the wall is free there, otherwise the nearest free place of that room
      const spot = closest(free(panelAt.room ?? '', INV_Y).filter((a) => dist(face(a), pv) > 0.5 && a.s > 0.3 && a.s < a.w.L - 0.3), pv)
      pos = spot ? onWall(spot, INV_Y, 0.3) : { ...panelPos, y: 0.8 }
    }
    inverterAt = { id: 'inverter', kind: 'outlet', name: 'Inverter', key: 'inverter', watts: nets.inverter.kw * 1000, ...pos }
    taken.push([pos.x, pos.z])
  }

  // risers: by the toilet, and one at the kitchen when it is far from it
  const bySide = (f: Furn, l: number) => { const a = behind(f, l); return a ? face(a, 0.06) : local(f, l, -sizeOf(f).d / 2) }
  const autoRisers = (): Riser[] => {
    const out: Riser[] = [], bath = furniture.find((f) => f.type === 'wc') ?? furniture.find((f) => f.type === 'bathtub' || f.type === 'shower' || f.type === 'vanity')
    const add = (id: string, f: Furn, aim: V) => {
      const s = sizeOf(f), [a, b] = [bySide(f, -s.w / 2 - 0.02), bySide(f, s.w / 2 + 0.02)], p = dist(a, aim) < dist(b, aim) ? a : b
      out.push({ id, x: p[0], z: p[1] })
    }
    if (bath) { // the side of the toilet that is nearer to a corner
      const q = info.find((i) => i.r.id === roomAt([bath.x, bath.z])), corner = q?.poly.reduce((m, c) => (dist(c, bySide(bath, 0)) < dist(m, bySide(bath, 0)) ? c : m), q.poly[0])
      add('riser-bath', bath, corner ?? [bath.x, bath.z])
    }
    for (const k of furniture.filter((f) => f.type === 'kitchen')) if (!out.some((r) => dist([r.x, r.z], [k.x, k.z]) < 3)) { add('riser-' + k.id, k, out[0] ? [out[0].x, out[0].z] : pv) }
    return out
  }
  const risers: Riser[] = nets.risers ?? autoRisers()
  // ── points
  const points: NetPoint[] = [], wet: WetPoint[] = []
  const nOf = (id: string) => Math.max(1, Math.min(8, Math.round(nets.count?.[id] ?? 1))), EXTRA = 200 // W for every further socket of a frame
  const put = (id: string, kind: PointKind, name: string, key: string | null, watts: number, a: Att | null, y: number, p?: V, extra: Partial<NetPoint> = {}) => {
    const n = kind === 'socket' ? nOf(id) : 1, pos = a ? onWall(a, y, 0.1, n) : { x: p![0], y, z: p![1], nx: 0, nz: 1, room: roomAt(p!) }
    points.push({ id, kind, name, watts: watts + EXTRA * (n - 1), ...(n > 1 ? { n } : {}), ...pos, key: key ?? (kindOf(pos.room) === 'bath' ? 'bath' : 'sockets:' + pos.room), ...extra })
  }
  const tap = (id: string, name: string, f: Furn, lx: number, y: Partial<Record<PipeKind, number>>, dn = 50) => {
    const a = behind(f, lx), p = a ? onWall(a, 0.5, 0) : null, c = p ? [p.x, p.z] : local(f, lx, 0)
    for (const k of ['cold', 'hot', 'drain'] as const) if (y[k] !== undefined) {
      const off = k === 'cold' ? 0.05 : k === 'hot' ? -0.05 : 0, t = a ? a.w.u : [1, 0] // hot and cold side by side
      wet.push({ id: id + ':' + k, kind: k, name, room: p?.room ?? roomAt(c as V), x: c[0] + t[0] * off, y: y[k]!, z: c[1] + t[1] * off, dn: k === 'drain' ? dn : 16 })
    }
  }
  const bonds: { id: string; name: string; f: Furn }[] = []
  const seen = new Set<string>() // a TV on a console, two nightstands … one socket per place
  for (const f of furniture) {
    const s = sizeOf(f), ap = APPL[f.type]
    if (f.type === 'kitchen') {
      const { n, dw, at, iSink, iHob, xs, xh } = kitchenPlan(s.w), iDish = iSink + 1 < iHob ? iSink + 1 : iSink > 0 ? iSink - 1 : -1
      const sock = (k: string, name: string, key: string, w: number, x: number, y: number, kind: PointKind = 'socket', extra?: Partial<NetPoint>) => put(f.id + ':' + k, kind, name, key, w, behind(f, x), y, local(f, x, 0), extra)
      sock('hob', 'Hob', 'hob', 6500, xh, 0.45, 'outlet'); sock('oven', 'Oven', 'oven', 3000, xh - Math.min(0.2, dw / 3), 0.3)
      if (!f.low) sock('hood', 'Cooker hood', 'kitchen', 150, xh, 2.2)
      if (iDish >= 0 && n > 2) { sock('dish', 'Dishwasher', 'dish', 2000, at(iDish), 0.3); tap(f.id + ':dish', 'Dishwasher', f, (xs + at(iDish)) / 2, { cold: 0.5, drain: 0.4 }) }
      for (let i = 0, k = 0; i < n; i++) if (i !== iHob && i !== iSink) { if (k++ % 2) continue; const a = behind(f, at(i)), p = local(f, at(i), -0.47 * s.d); sock('top' + i, 'Worktop', 'kitchen', 1500, at(i), 1.1, 'socket', a ? { x: p[0], z: p[1] } : {}) } // on the tiles, not behind them
      tap(f.id + ':sink', 'Kitchen sink', f, xs, { cold: 0.55, hot: 0.55, drain: 0.45 })
      continue
    }
    if (f.type === 'ac') { const a = behind(f, -s.w / 2 + 0.1) ?? nearest(ws, [f.x, f.z]); put(f.id, 'outlet', 'Air conditioner', 'ac', 1000, a, Math.min(RUN_CEIL - 0.1, (f.y ?? 2.25) + 0.15)); continue }
    if (f.type === 'boiler') {
      const b = f.y ?? 1.35
      put(f.id, 'outlet', 'Water heater', 'boiler', 2000, behind(f, s.w / 2 + 0.08) ?? behind(f), b + 0.1, [f.x, f.z]); bonds.push({ id: f.id, name: 'Water heater', f })
      const litres = s.h < 0.7 ? 50 : s.h < 0.95 ? 80 : 100
      notes.push({ about: 'pipes', text: `The water heater weighs about ${litres + 20} kg when full: it needs anchors made for your kind of wall. Its safety valve drips while heating, lead that into the sewer.` })
      continue
    }
    if (f.type === 'wallLamp' || f.type === 'pendantLight') {
      const a = f.type === 'wallLamp' ? behind(f) : null, room = roomAt([f.x, f.z])
      put(f.id, 'light', CATALOG[f.type].label, 'light:' + room, 10, a, a ? (f.y ?? 1.6) + s.h / 2 : RUN_CEIL, [f.x, f.z], { room, group: 'main' })
      continue
    }
    if (f.type === 'towelWarmer') { put(f.id, 'socket', 'Towel dryer', null, 500, behind(f, s.w / 2 + 0.1) ?? behind(f), Math.max(0.6, f.y ?? 0.9)); bonds.push({ id: f.id, name: 'Towel dryer', f }); continue }
    if (f.type === 'vanity' || f.type === 'wc' || f.type === 'shower' || f.type === 'bathtub') {
      if (f.type === 'vanity') { put(f.id, 'socket', 'Mirror, hairdryer', null, 1800, behind(f, Math.min(s.w / 2 - 0.08, 0.4)), 1.1, [f.x, f.z]); tap(f.id, 'Washbasin', f, 0, { cold: 0.55, hot: 0.55, drain: 0.5 }) }
      if (f.type === 'wc') tap(f.id, 'Toilet', f, 0, { cold: f.style === 'wall' ? 0.95 : 0.75, drain: f.style === 'wall' ? 0.22 : 0.18 }, 110)
      if (f.type === 'shower') { tap(f.id, 'Shower', f, 0, { cold: 1.1, hot: 1.1, drain: 0.04 }); bonds.push({ id: f.id, name: 'Shower', f }) }
      if (f.type === 'bathtub') { tap(f.id, 'Bathtub', f, (0.72 / 1.7) * s.w, { cold: 0.75, hot: 0.75, drain: 0.05 }); bonds.push({ id: f.id, name: 'Bathtub', f }) }
      continue
    }
    if (f.type === 'washer' || f.type === 'washerDryer') tap(f.id, 'Washing machine', f, 0.15, { cold: 0.7, drain: 0.6 })
    if (f.type === 'washerDryer') put(f.id + ':dryer', 'socket', 'Tumble dryer', 'dryer', 2500, behind(f, 0), 1.35, [f.x, f.z])
    if (!ap) continue
    const sofa = f.type === 'sofa' || f.type === 'lSofa', a = behind(f, sofa ? s.w / 2 + 0.12 : 0)
    if (sofa && !a) continue
    const y = f.type === 'tv' ? (f.y ?? 0.9) + s.h * 0.45 : f.type === 'kitchenIsland' && !a ? 0.3 : ap.y, p = a ? face(a) : ([f.x, f.z] as V), tag = [Math.round(p[0] / 0.3), Math.round(p[1] / 0.3), y > 0.8].join()
    if (seen.has(tag)) continue
    seen.add(tag)
    put(f.id, 'socket', ap.name, ap.key ?? null, ap.w, a, y, [f.x, f.z])
  }
  // lamps, wall switches, and a switch where a room has none yet
  lights.forEach((l) => put('lamp:' + l.id, 'light', l.kind === 'pendant' ? 'Ceiling lamp' : l.kind === 'sconce' ? 'Bedside lamp' : l.kind === 'strip' ? 'Worktop light' : l.kind === 'down' ? 'Kitchen ceiling lamp' : 'Spot', 'light:' + l.room, l.kind === 'pendant' ? 40 : l.kind === 'strip' ? Math.round(12 * (l.w ?? 1)) /* W per metre of strip */ : 8, l.kind === 'sconce' || l.kind === 'strip' ? nearest(ws, [l.x, l.z]) : null, l.kind === 'sconce' || l.kind === 'strip' ? l.y : RUN_CEIL, [l.x, l.z], { room: l.room, group: l.group }))
  const wallById = new Map(ws.map((w) => [w.id, w]))
  switches.forEach((s) => { const w = wallById.get(s.wall); if (w) put('sw:' + s.id, 'switch', 'Switch: ' + s.rooms.map(roomName).join(', ') + (s.group === 'bed' ? ' bedside' : ''), 'light:' + s.rooms[0], 0, { w, s: s.s / PX_PER_M, side: s.side }, s.y, undefined, { rooms: s.rooms, group: s.group }) })
  // the switch of the worktop light is on the tiles over the worktop, clear of the sink, the hob and the sockets, at the end nearer to the panel
  for (const l of lights.filter((q) => q.group === 'counter')) {
    const k = furniture.find((f) => f.type === 'kitchen' && !f.low && covers(f, [l.x, l.z], 0.02)), id = 'sw:light:' + l.room + '|counter'
    if (!k || points.some((q) => q.id === id)) continue
    const s = sizeOf(k), { dw, xs, xh } = kitchenPlan(s.w), y = 1.1, sock = points.filter((q) => q.id.startsWith(k.id + ':top')), ok: { x: number; p: V; room: number }[] = []
    for (let x = -s.w / 2 + 0.1; x <= s.w / 2 - 0.1; x += 0.05) {
      const p = local(k, x, -0.47 * s.d), room = Math.min(...sock.map((q) => dist([q.x, q.z], p) - (((q.n ?? 1) - 1) * SOCKET_STEP) / 2))
      if (Math.abs(x - xs) > 0.3 && Math.abs(x - xh) > dw / 2 + 0.05 && room > 0.12) ok.push({ x, p, room })
    }
    const best = ok.reduce<(typeof ok)[number] | null>((b, q) => (!b || dist(q.p, pv) < dist(b.p, pv) ? q : b), null), a = best && behind(k, best.x)
    if (best && a) put(id, 'switch', 'Switch: worktop light', 'light:' + l.room, 0, a, y, undefined, { rooms: [l.room], group: 'counter', x: best.p[0], z: best.p[1] })
  }
  const groups = new Map<string, NetPoint[]>()
  for (const l of points.filter((q) => q.kind === 'light')) { const k = l.key + '|' + l.group; groups.set(k, [...(groups.get(k) ?? []), l]) }
  const switchFor = (k: string, ls: NetPoint[]) => {
    const [key, group] = k.split('|')
    if (points.some((q) => q.kind === 'switch' && q.key === key && q.group === group)) return
    const room = ls[0].room ?? '', a = closest(free(room, 1.05), pv) ?? nearest(ws, [ls[0].x, ls[0].z])
    if (a) put('sw:' + k, 'switch', 'Switch: ' + [roomName(room), GROUP_LABEL[group as LightGroup]].filter(Boolean).join(', '), key, 0, a, 1.05, undefined, { rooms: [room], group })
  }
  for (const [k, ls] of groups) if (!k.endsWith('|kitchen')) switchFor(k, ls)
  /** A free place for one more switch next to this one. */
  const beside = (sw: NetPoint): Att | null => {
    const w = nearest(ws, [sw.x, sw.z], [sw.nx, sw.nz])
    if (!w) return null
    for (const d of [0.09, -0.09, 0.18, -0.18]) {
      const a = { w: w.w, s: w.s + d, side: w.side }, p = face(a)
      if (a.s > 0.06 && a.s < w.w.L - 0.06 && Math.abs(clear(w.w, a.s, 1, 1.1, 0.06) - a.s) < 0.001 && !points.some((q) => Math.abs(q.y - sw.y) < 0.1 && dist([q.x, q.z], p) < 0.085)) return a
    }
    return null
  }
  // the one of the kitchen ceiling is in a frame with the room's light switch
  for (const id of new Set(lights.filter((q) => q.group === 'kitchen').map((q) => q.room))) {
    const ks = lights.filter((q) => q.room === id && q.group === 'kitchen'), mid: V = [ks.reduce((t, q) => t + q.x, 0) / ks.length, ks.reduce((t, q) => t + q.z, 0) / ks.length]
    const main = points.filter((q) => q.kind === 'switch' && q.group === 'main' && q.rooms?.includes(id)).sort((a, b) => dist([a.x, a.z], mid) - dist([b.x, b.z], mid))
    for (const sw of main) {
      const a = beside(sw)
      if (!a) continue
      put('sw:light:' + id + '|kitchen', 'switch', 'Switch: kitchen ceiling', 'light:' + id, 0, a, sw.y, undefined, { rooms: [id], group: 'kitchen' })
      break
    }
  }
  for (const [k, ls] of groups) switchFor(k, ls) // no light switch to stand next to
  // a fan in the ventilation opening of the kitchen and of every bathroom: high on the wall next to the pipes, with a switch beside the one for the light
  const kitchens = new Set(furniture.filter((f) => f.type === 'kitchen').map((f) => roomAt([f.x, f.z])))
  for (const { r, kind, poly } of info) {
    if (kind !== 'bath' && !kitchens.has(r.id)) continue
    const wetHere = furniture.find((f) => (kind === 'bath' ? f.type === 'wc' || f.type === 'shower' || f.type === 'bathtub' : f.type === 'kitchen') && roomAt([f.x, f.z]) === r.id)
    const mid: V = wetHere ? [wetHere.x, wetHere.z] : [poly.reduce((v, q) => v + q[0], 0) / poly.length, poly.reduce((v, q) => v + q[1], 0) / poly.length]
    const pipe = risers.reduce<V | null>((b, q) => (dist([q.x, q.z], mid) < 3.5 && (!b || dist([q.x, q.z], mid) < dist(b, mid)) ? [q.x, q.z] : b), null) ?? mid
    const a = closest(free(r.id, FAN_Y).filter((q) => q.s > 0.2 && q.s < q.w.L - 0.2), pipe)
    if (!a) continue
    put('fan:' + r.id, 'fan', 'Fan: ' + roomName(r.id), 'vent', 20, a, FAN_Y, undefined, { group: r.id })
    const sw = points.find((q) => q.kind === 'switch' && q.group === 'main' && q.rooms?.includes(r.id)), at: Att | null = (sw && beside(sw)) ?? closest(free(r.id, 1.05), pv)
    if (at) put('sw:fan:' + r.id, 'switch', 'Switch: fan, ' + roomName(r.id), 'vent', 0, at, 1.05, undefined, { rooms: [], group: r.id })
  }
  // a socket by the way in of every dry room, one more at the far end of a big room, and one for the router
  for (const { r, kind, poly } of info) {
    if (kind === 'bath') continue
    const spots = free(r.id, 0.3), sw = points.find((q) => q.kind === 'switch' && q.room === r.id), a = closest(spots, sw ? [sw.x, sw.z] : pv)
    if (!a) continue
    put('room:' + r.id, 'socket', 'Vacuum cleaner', null, 1000, a, 0.3)
    const area = Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0)) / 2
    if (area < 9) continue
    const have = points.filter((q) => q.room === r.id && q.kind === 'socket'), gap = (q: Att) => Math.min(...have.map((h) => dist(face(q), [h.x, h.z])))
    const far = spots.reduce((b, q) => (gap(q) > gap(b) ? q : b), a)
    if (gap(far) > 1.8) put('room2:' + r.id, 'socket', 'Free socket', null, 300, far, 0.3)
  }
  // floor heating: a thermostat in every room that has some, next to the light switch if that is in the room too, otherwise by its door; out of the splashes in a bathroom
  const heatRooms = info.map(({ r, poly }) => ({ id: r.id, name: roomName(r.id), poly })), zones = (nets.heat ?? []).map((zone, i, all) => { const others = all.slice(0, i).map((q) => q.pts); return { zone, others, lay: layHeat(zone, heatRooms, furniture, undefined, others) } })
  for (const { r, kind, poly } of info) {
    const watts = zones.filter((q) => q.lay.room === r.id).reduce((s, q) => s + q.lay.watts, 0)
    if (!watts) continue
    const sw = points.find((q) => q.kind === 'switch' && q.room === r.id && q.group === 'main'), used = points.filter((q) => Math.abs(q.y - THERMO_Y) < 0.2 && q.room === r.id)
    const wall = free(r.id, THERMO_Y).filter((a) => { const p = face(a); return used.every((q) => dist([q.x, q.z], p) > 0.09 + (((q.n ?? 1) - 1) * SOCKET_STEP) / 2) })
    const dry = kind === 'bath' ? wall.filter((a) => !furniture.some((f) => (f.type === 'shower' || f.type === 'bathtub') && covers(f, face(a), 0.6))) : wall
    const doors = ws.flatMap((w) => w.ops.filter((o) => o.door).map((o) => on(w, (o.from + o.to) / 2)).filter((c) => [1, -1].some((d) => roomAt([c[0] + w.n[0] * d * (w.t / 2 + 0.2), c[1] + w.n[1] * d * (w.t / 2 + 0.2)]) === r.id)))
    const by: V = sw ? [sw.x, sw.z] : doors.reduce<V | null>((b, c) => (!b || dist(c, pv) < dist(b, pv) ? c : b), null) ?? pv
    const a = closest(dry.length ? dry : wall, by) ?? nearest(ws, poly[0])
    put('thermo:' + r.id, 'thermo', 'Floor heating: ' + roomName(r.id), 'heat:' + r.id, watts, a, THERMO_Y, undefined, { room: r.id })
    if (watts > THERMO_W) notes.push({ about: 'heat', text: `${roomName(r.id)}: ${(watts / 1000).toFixed(1)} kW is more than a thermostat can switch (${(THERMO_W / 1000).toFixed(1)} kW). Make the area smaller, or have it work through a contactor.` })
    if (kind === 'bath') notes.push({ about: 'heat', text: `${roomName(r.id)}: keep the thermostat at least 60 cm from the shower or bath. Electricians often put it in the hall, next to the light switch.` })
  }
  const net = closest(free(panelAt.room ?? '', 0.5).filter((a) => dist(face(a), pv) > 0.3), pv)
  put('net', 'socket', 'Router, intercom', 'net', 60, net ?? nearest(ws, pv), net ? 0.5 : 0.9)
  for (const q of nets.add ?? []) { const n = nOf(q.id), p = placed(q, q.y, n); points.push({ id: q.id, kind: 'socket', name: q.name, watts: 500 + EXTRA * (n - 1), ...(n > 1 ? { n } : {}), ...p, key: q.key ?? (kindOf(p.room) === 'bath' ? 'bath' : 'sockets:' + p.room), own: true }) }
  // what the user moved, switched off or put on another line
  const off = new Set(nets.off)
  const list = points.filter((q) => !off.has(q.id)).map((q) => {
    const mv = q.own ? undefined : nets.move?.[q.id], as = nets.assign?.[q.id]
    const p = mv ? placed(mv, q.y, q.n) : {}
    return { ...q, ...p, id: q.id, ...(as ? { key: as } : mv && q.kind === 'socket' && q.key.startsWith('sockets:') ? { key: 'sockets:' + (roomAt([mv.x, mv.z]) ?? q.room) } : {}) }
  })
  if (inverterAt) list.push(inverterAt)
  const heat: HeatPlan[] = zones.map(({ zone, others, lay }) => {
    const t = list.find((q) => q.kind === 'thermo' && q.id === 'thermo:' + lay.room), name = lay.room ? roomName(lay.room) : 'Outside the rooms'
    if (!t) return { ...lay, zone, name, leads: [], sensor: null }
    const l = layHeat(zone, heatRooms, furniture, [t.x, t.z], others), y = 0.02, leads = l.starts.map((s): V3[] => [[t.x, t.y, t.z], [t.x, y, t.z], [s[0], y, s[1]]]), far = Math.max(0, ...leads.map(lenOf))
    if (far > 4) notes.push({ about: 'heat', text: `${name}: the mat starts ${far.toFixed(1)} m from its thermostat. The cold lead of a mat is usually 3 to 4 m long: order a longer one, or move the thermostat.` })
    const [a, b] = l.loops[0] ?? [], k = a && b ? Math.min(0.5, dist(a, b) / 2) / (dist(a, b) || 1) : 0 // the sensor lies between two loops, half a metre in
    const next = l.loops[0]?.[2], half: V = a && b && next ? [(next[0] - b[0]) / 2, (next[1] - b[1]) / 2] : [0, 0], across: V = Math.abs(half[0]) < Math.abs(half[1]) ? [0, Math.sign(half[1]) * l.step / 2] : [Math.sign(half[0]) * l.step / 2, 0]
    return { ...l, zone, name, leads, sensor: a && b ? [a[0] + (b[0] - a[0]) * k + across[0], y, a[1] + (b[1] - a[1]) * k + across[1]] : null }
  })

  // ── what needs a line, and the panel
  const keys = [...new Set(list.map((q) => q.key))]
  const rank = (k: string) => (k.startsWith('light:') ? 0 : k.startsWith('sockets:') ? 100 : isHeatKey(k) ? 300 : 200 + ORDER.indexOf(k)) + info.findIndex((q) => k.endsWith(':' + q.r.id))
  const needs: Need[] = keys.filter((k) => k !== 'inverter').sort((a, b) => rank(a) - rank(b)).map((key) => {
    const room = key.split(':')[1], n = list.filter((q) => q.key === key && q.kind !== 'switch').length
    return { key, label: isHeatKey(key) ? 'Floor heating: ' + roomName(room) : room ? roomName(room) : KEY_LABEL[key] ?? key, points: n, small: key.startsWith('sockets:') && n <= 2, calm: key.startsWith('light:') && CALM.includes(kindOf(room) ?? 'none') }
  })
  /** The room a point belongs to for its wiring: the switch of the bathroom is outside it, a fan's switch may be too. */
  const roomOf = (q: NetPoint) => {
    const id = q.key.includes(':') ? q.key.split(':')[1] : q.key === 'vent' ? q.group : q.room
    if (info.some((i) => i.r.id === id)) return id!
    const far = (poly: V[]) => Math.min(...poly.map((c) => dist(c, [q.x, q.z]))) // something that stands outside every room hangs on the nearest one
    return info.reduce<(typeof info)[number] | null>((b, i) => (!b || far(i.poly) < far(b.poly) ? i : b), null)?.r.id ?? ''
  }
  // a loggia or a dressing room goes with the room its door leads to
  const minor = (id: string) => { const q = info.find((i) => i.r.id === id)!; return q.r.floor === 'loggia' || q.kind === 'dressing' || q.kind === 'storage' }
  const host = (id: string) => {
    if (!minor(id)) return id
    for (const w of ws) for (const o of w.ops) {
      const c = on(w, (o.from + o.to) / 2), k = w.t / 2 + 0.25, [a, b] = [1, -1].map((d) => roomAt([c[0] + w.n[0] * k * d, c[1] + w.n[1] * k * d]))
      const to = a === id ? b : b === id ? a : null
      if (to && !minor(to)) return to
    }
    return id
  }
  const roomLines: RoomLine[] = info.filter(({ r }) => host(r.id) === r.id).map(({ r, kind }) => {
    const ids = [r.id, ...info.filter((q) => q.r.id !== r.id && host(q.r.id) === r.id).map((q) => q.r.id)]
    return { ids, label: ids.map(roomName).join(', '), bath: kind === 'bath', watts: demand(list.filter((q) => ids.includes(roomOf(q)) && q.key !== 'inverter' && !ownLine(q.key)).map((q) => q.watts)) }
  }).filter((l) => list.some((q) => l.ids.includes(roomOf(q))))
  const panel = nets.panel ?? autoPanel(needs, nets.inverter ?? null, nets.split === 'room' ? roomLines : null), wiring = wiringOf(panel)
  const devOf = new Map<string, Device>()
  for (const d of allDevices(panel)) if (isBreaker(d)) for (const k of d.keys ?? []) if (!devOf.has(k)) devOf.set(k, d)

  const feeder = (q: NetPoint) => devOf.get(q.key) ?? (q.key === 'inverter' || isHeatKey(q.key) /* never on the sockets of the room */ ? undefined : devOf.get('room:' + roomOf(q)))

  // ── ways
  type Term = { p: V3; att: Att | null; ceil: boolean; room: string | null; hi: number; lo: number }
  const stopsHi: { w: W; s: number }[] = [], stopsLo: { w: W; s: number }[] = []
  const term = (p: V3, room: string | null, ceil = false, n?: V): Term => {
    const a = nearest(ws, [p[0], p[2]], n), att = a && { w: a.w, s: a.s, side: a.side }
    if (att) {
      stopsHi.push({ w: att.w, s: ceil ? clear(att.w, att.s, RUN_CEIL, RUN_CEIL + 0.01, 0.05) : clear(att.w, att.s, p[1], RUN_CEIL, 0.06) })
      stopsLo.push({ w: att.w, s: clear(att.w, att.s, 0.001, Math.max(0.002, p[1]), 0.06) })
    }
    return { p, att, ceil, room, hi: stopsHi.length - 1, lo: stopsLo.length - 1 }
  }
  const T = new Map<string, Term>()
  const termOf = (q: NetPoint) => T.get(q.id) ?? T.set(q.id, term([q.x, q.y, q.z], q.room, q.kind === 'light' && q.y >= RUN_CEIL - 0.01, q.nx || q.nz !== 1 ? [q.nx, q.nz] : undefined)).get(q.id)!
  const panelT = termOf(panelAt)
  list.forEach(termOf)
  const doorMid = door && on(door.w, (door.o.from + door.o.to) / 2)
  const inT = doorMid ? term([doorMid[0], RUN_CEIL, doorMid[1]], null, true) : null // the mains come in above the front door
  const riserT = risers.map((r) => term([r.x, 0.3, r.z], roomAt([r.x, r.z])))
  const wetT = wet.map((q) => term([q.x, q.y, q.z], q.room))
  const bondT = bonds.map((b) => { const p = behind(b.f, -sizeOf(b.f).w / 2 + 0.1), q = p ? face(p) : ([b.f.x, b.f.z] as V); return term([q[0], 0.25, q[1]], roomAt([b.f.x, b.f.z])) })
  // only cold water comes in: it goes to the water heater, and from there cold and hot go to every tap
  const heater = furniture.find((f) => f.type === 'boiler'), heatT = heater ? ([-0.05, 0.05] as const).map((lx) => { const a = behind(heater, lx), p = a ? face(a) : local(heater, lx, -sizeOf(heater).d / 2); return term([p[0], (heater.y ?? 1.35) - 0.06, p[1]], roomAt([heater.x, heater.z]), false, front(heater)) }) : null
  const mainRiser = heater && risers.length ? risers.reduce((b, r, i) => (dist([r.x, r.z], [heater.x, heater.z]) < dist([risers[b].x, risers[b].z], [heater.x, heater.z]) ? i : b), 0) : null
  const HI = makeGraph(ws, stopsHi, true), LO = makeGraph(ws, stopsLo, false)

  /** From a point to its place in the graph: into the wall, sideways past a window, then up or down. */
  const toRun = (t: Term, high: boolean): V3[] => {
    const y = high ? RUN_CEIL : RUN_FLOOR, g = high ? HI : LO, n = g.nodes[g.at[high ? t.hi : t.lo]].p
    if (!t.att || t.ceil) return tidy([t.p, [t.p[0], y, t.p[2]], [n[0], y, n[1]]])
    const c = on(t.att.w, t.att.s)
    return tidy([t.p, [c[0], t.p[1], c[1]], [n[0], t.p[1], n[1]], [n[0], y, n[1]]])
  }
  const way = (a: Term, b: Term, high: boolean): V3[] => {
    const g = high ? HI : LO, y = high ? RUN_CEIL : RUN_FLOOR
    const mid = a.att && b.att ? g.path(g.at[high ? a.hi : a.lo], g.at[high ? b.hi : b.lo]).map((i) => [g.nodes[i].p[0], y, g.nodes[i].p[1]] as V3) : []
    const long = tidy([...toRun(a, high), ...mid, ...toRun(b, high).reverse()]), alts = [long]
    const ceilWay = (p: Term, q: Term): V3[] => { // across the ceiling, along the walls of the room
      const s = toRun(p, true), e = p.ceil ? p.p : s.at(-1)!, u = p.att?.w.u ?? q.att?.w.u ?? [1, 0], d = (q.p[0] - e[0]) * u[0] + (q.p[2] - e[2]) * u[1]
      return tidy([...(p.ceil ? [p.p] : s), [e[0] + u[0] * d, RUN_CEIL, e[2] + u[1] * d], [q.p[0], RUN_CEIL, q.p[2]], q.p])
    }
    if (a.att && b.att && a.att.w !== b.att.w && !a.ceil && !b.ceil && a.room && a.room === b.room) { // two walls that meet: round the corner at the height of the box
      const [wa, wb] = [a.att.w, b.att.w], ends = (w: W) => [{ s: 0, p: w.a }, { s: w.L, p: on(w, w.L) }]
      for (const i of ends(wa)) for (const k of ends(wb)) {
        if (dist(i.p, k.p) > 0.06 || Math.abs(i.s - a.att.s) + Math.abs(k.s - b.att.s) > 1.2) continue
        const y0 = Math.min(a.p[1], b.p[1]), y1 = Math.max(a.p[1], b.p[1]), blocked = (w: W, s0: number, s1: number) => w.ops.some((o) => o.from < Math.max(s0, s1) && o.to > Math.min(s0, s1) && o.sill < y1 + 0.01 && o.top > y0 - 0.01)
        if (blocked(wa, a.att.s, i.s) || blocked(wb, b.att.s, k.s)) continue
        const ca = on(wa, a.att.s), cb = on(wb, b.att.s)
        alts.push(tidy([a.p, [ca[0], a.p[1], ca[1]], [i.p[0], a.p[1], i.p[1]], [cb[0], a.p[1], cb[1]], [cb[0], b.p[1], cb[1]], b.p]))
      }
    }
    if (high && a.room && a.room === b.room) { if (b.ceil) alts.push(ceilWay(a, b)); else if (a.ceil) alts.push(ceilWay(b, a).reverse()) }
    if (a.att && b.att && a.att.w === b.att.w && !a.ceil && !b.ceil && Math.abs(a.att.s - b.att.s) < 1.6) { // neighbours on one wall: straight from box to box
      const [s0, s1] = [Math.min(a.att.s, b.att.s), Math.max(a.att.s, b.att.s)], y0 = Math.min(a.p[1], b.p[1]), y1 = Math.max(a.p[1], b.p[1])
      if (!a.att.w.ops.some((o) => o.from < s1 && o.to > s0 && o.sill < y1 + 0.01 && o.top > y0 - 0.01)) { const ca = on(a.att.w, a.att.s), cb = on(b.att.w, b.att.s); alts.push(tidy([a.p, [ca[0], a.p[1], ca[1]], [cb[0], a.p[1], cb[1]], [cb[0], b.p[1], cb[1]], b.p])) }
    }
    return alts.reduce((m, q) => (lenOf(q) < lenOf(m) ? q : m))
  }
  const ways: NetPlan['ways'] = new Map()
  /** One cable from the first point on: each next point is joined to the nearest one already connected. Returns the distance of every point from the start. */
  const chain = (src: Term, ts: { id: string; t: Term }[], high: boolean, oneOut: boolean, emit: (pts: V3[], id: string) => void, d0 = 0, srcId: string | null = null) => {
    const done: { t: Term; d: number; id: string | null }[] = [{ t: src, d: d0, id: srcId }], left = [...ts], out = new Map<string, number>()
    while (left.length) {
      let best: { i: number; from: (typeof done)[number]; pts: V3[]; len: number } | null = null
      const from = oneOut && done.length > 1 ? done.slice(1) : done
      left.forEach((l, i) => { for (const f of from) { const pts = way(f.t, l.t, high), len = lenOf(pts); if (!best || len < best.len - 1e-6) best = { i, from: f, pts, len } } })
      const b = best!, [l] = left.splice(b.i, 1), d = b.from.d + b.len
      emit(b.pts, l.id); done.push({ t: l.t, d, id: l.id }); out.set(l.id, d); ways.set(l.id, { len: d, via: b.from.id })
    }
    return out
  }

  const runs: Run[] = [], lines: Line[] = [], loads = new Map<string, Load>(), high = nets.run !== 'floor'
  const run = (layer: Layer, line: string, pts: V3[], size: string, color: string, spare: number, to?: string) => { const len = lenOf(pts) + spare; runs.push({ id: line + ':' + runs.length, layer, line, pts, len, size, color, to }); return len }
  for (const d of allDevices(panel)) {
    if (!isBreaker(d) || !d.keys?.length) continue
    const mine = list.filter((q) => feeder(q) === d), no = wiring.get(d.id)!.no, color = d.keys.includes('inverter') ? COLORS.inverter : PALETTE[lines.length % PALETTE.length], size = `${coresOf(d)}×${d.mm2 ?? 2.5}`
    let len = 0, far = 0, first = true
    const kindOfId = (id: string): Layer => { const q = mine.find((m) => m.id === id); return q?.kind === 'thermo' ? 'heat' : q?.key === 'vent' ? 'vent' : q?.kind === 'socket' || q?.kind === 'outlet' ? 'power' : 'light' }
    const emit = () => (pts: V3[], id: string) => { len += run(kindOfId(id), d.id, pts, size, color, first ? RESERVE_PANEL + RESERVE_BOX : 2 * RESERVE_BOX, id); first = false }
    const reach = (m: Map<string, number>) => { far = Math.max(far, ...m.values()) }
    const sock = mine.filter((q) => q.kind === 'socket' || q.kind === 'outlet' || q.kind === 'thermo'), sw = mine.filter((q) => q.kind === 'switch'), lamps = mine.filter((q) => q.kind === 'light' || q.kind === 'fan')
    if (d.keys.includes('inverter') && inverterAt) { const pts = way(panelT, termOf(inverterAt), high); len += run('feed', d.id, pts, size, COLORS.inverter, 2 * RESERVE_PANEL, 'inverter'); far = lenOf(pts); ways.set('inverter', { len: far, via: null }) }
    else { // one cable leaves the panel and visits sockets and switches; from each switch it goes on to its lamps
      const byGroup = new Map<string, NetPoint[]>()
      for (const q of sw) byGroup.set(q.key + q.group, [...(byGroup.get(q.key + q.group) ?? []), q])
      const heads = [...byGroup.values()].map((l) => l.reduce((m, q) => (dist([q.x, q.z], pv) < dist([m.x, m.z], pv) ? q : m)))
      const up = sock.length ? high : true, dS = chain(panelT, [...sock, ...heads].map((q) => ({ id: q.id, t: termOf(q) })), up, true, emit())
      reach(dS)
      for (const h of heads) {
        const rest = [...byGroup.get(h.key + h.group)!.filter((q) => q !== h), ...lamps.filter((q) => q.key === h.key && q.group === h.group)]
        reach(chain(termOf(h), rest.map((q) => ({ id: q.id, t: termOf(q) })), true, false, emit(), dS.get(h.id), h.id))
      }
      const lost = lamps.filter((q) => !heads.some((h) => h.key === q.key && h.group === q.group)) // the user took the switch away
      if (lost.length) reach(chain(panelT, lost.map((q) => ({ id: q.id, t: termOf(q) })), true, true, emit()))
    }
    const w = mine.filter((q) => q.kind !== 'switch').map((q) => q.watts), watts = d.keys.every((k) => k.startsWith('light:')) ? w.reduce((s, v) => s + v, 0) : demand(w)
    const load = { watts, len: far, points: mine.filter((q) => q.kind !== 'switch').length }
    loads.set(d.id, load)
    lines.push({ dev: d, no, color, size, points: mine, len, load, backup: wiring.get(d.id)!.backup })
  }
  const unserved = list.filter((q) => !feeder(q))
  const mains = panel.feeds[0]
  if (inT && mains) run('feed', 'mains', way(inT, panelT, true), `${mains.cores}×${mains.mm2}`, COLORS.mains, 1 + RESERVE_PANEL)
  if (inverterAt && nets.inverter) {
    run('feed', 'inv-out', way(termOf(inverterAt), panelT, high), inverterBack(nets.inverter.kw), COLORS.backup, 2 * RESERVE_PANEL)
  }
  // earthing of metal in wet rooms: a wire of its own from the panel's PE bar
  const pe = [...bonds.map((b, i) => ({ id: 'pe:' + b.id, t: bondT[i] })), ...risers.map((r, i) => ({ id: 'pe:' + r.id, t: riserT[i] }))]
  if (pe.length) chain(panelT, pe, false, true, (pts, id) => run('earth', 'bond', pts, '1×6 PE', COLORS.bond, 2 * RESERVE_BOX, id))

  // ── water and drains
  const treeRuns = (src: Term, ts: { t: Term; dn: number; name: string }[], kind: PipeKind) => {
    const g = LO, tree = g.from(g.at[src.lo]), y0 = kind === 'hot' ? 0.09 : kind === 'cold' ? 0.05 : 0.02
    const slope = kind === 'drain' ? SLOPE : 0, size = (dn: number, n: number) => (kind === 'drain' ? 'Ø' + dn : n > 1 ? 'PEX 20' : 'PEX 16')
    const edges = new Map<string, { a: number; b: number; n: number; dn: number }>()
    for (const { t, dn, name } of ts) {
      const p = g.path(g.at[src.lo], g.at[t.lo])
      for (let i = 1; i < p.length; i++) { const k = p[i - 1] + '>' + p[i], e = edges.get(k) ?? { a: p[i - 1], b: p[i], n: 0, dn: 0 }; e.n++; e.dn = Math.max(e.dn, dn); edges.set(k, e) }
      const d = tree.d[g.at[t.lo]], end = g.nodes[g.at[t.lo]].p, c = t.att ? on(t.att.w, t.att.s) : ([t.p[0], t.p[2]] as V)
      run(kind, kind, tidy([[end[0], y0 + d * slope, end[1]], [c[0], y0 + d * slope, c[1]], [c[0], Math.max(t.p[1], y0), c[1]], [t.p[0], Math.max(t.p[1], y0), t.p[2]]]), size(dn, 1), COLORS[kind], 0)
      const up = y0 + d * slope - t.p[1] // the pipe arrives higher than the outlet: water would have to run uphill
      if (kind === 'drain' && up > 0.02) notes.push({ about: 'pipes', text: `${name}: the drain is ${d.toFixed(1)} m from the riser, so with the right slope its outlet has to be ${Math.ceil(up * 100)} cm higher. Raise it, lower the pipe into the floor, or move it closer.` })
    }
    for (const e of edges.values()) { const p = g.nodes[e.a].p, q = g.nodes[e.b].p; if (dist(p, q) > 0.004) run(kind, kind, [[p[0], y0 + tree.d[e.a] * slope, p[1]], [q[0], y0 + tree.d[e.b] * slope, q[1]]], size(e.dn, e.n), COLORS[kind], 0) }
    const r = src.p, s = g.nodes[g.at[src.lo]].p
    run(kind, kind, tidy([[r[0], y0, r[2]], [s[0], y0, s[1]]]), size(Math.max(...ts.map((q) => q.dn)), ts.length), COLORS[kind], 0)
  }
  const yOf = (kind: PipeKind) => (kind === 'hot' ? 0.09 : 0.05)
  /** A pipe from one point down to the floor, along the walls and up to the next one. `up` = 0: it starts at the floor, where the manifold is. */
  const pipe = (from: Term, to: Term, kind: PipeKind, size: string, spare: number, id?: string, stop = false /* ends at the floor under `to` */) => {
    const y = yOf(kind), p = LO.path(LO.at[from.lo], LO.at[to.lo]).map((i) => [LO.nodes[i].p[0], y, LO.nodes[i].p[1]] as V3), c = to.att ? on(to.att.w, to.att.s) : ([to.p[0], to.p[2]] as V), f = from.att ? on(from.att.w, from.att.s) : ([from.p[0], from.p[2]] as V)
    run(kind, kind, tidy([[f[0], y, f[1]], ...p, [c[0], y, c[1]], ...(stop ? [] : [[c[0], to.p[1], c[1]] as V3, to.p])]), size, COLORS[kind], spare, id)
  }
  if (risers.length) for (const kind of ['cold', 'hot', 'drain'] as const) {
    const src = kind === 'drain' || !heatT ? riserT : [heatT[kind === 'cold' ? 0 : 1]], by = new Map<number, { t: Term; dn: number; id: string; name: string }[]>()
    wet.forEach((q, i) => {
      if (q.kind !== kind) return
      const ds = src.map((r) => LO.from(LO.at[r.lo]).d[LO.at[wetT[i].lo]]), k = ds.indexOf(Math.min(...ds))
      by.set(k, [...(by.get(k) ?? []), { t: wetT[i], dn: q.dn, id: q.id, name: q.name }])
    })
    for (const [k, ts] of by) {
      if (kind === 'drain' || nets.pipes === 'tee') treeRuns({ ...src[k], p: [src[k].p[0], yOf(kind), src[k].p[2]] }, ts, kind)
      else for (const q of ts) pipe(src[k], q.t, kind, 'PEX 16', 0.2, q.id)
    }
    if (heatT && kind !== 'drain') { // between the floor and the tank: cold goes up into it, hot comes down
      const t = heatT[kind === 'cold' ? 0 : 1], c = t.att ? on(t.att.w, t.att.s) : ([t.p[0], t.p[2]] as V)
      run(kind, kind, tidy([[c[0], yOf(kind), c[1]], [c[0], t.p[1], c[1]], t.p]), 'PEX 20', COLORS[kind], 0.2)
      if (kind === 'cold') pipe(riserT[mainRiser!], t, 'cold', 'PEX 20', 0.2, undefined, true)
    }
  }

  // ── shopping list
  const k = 1 + (nets.reserve ?? 10) / 100
  const sum = (f: (r: Run) => boolean, what: (r: Run) => string) => {
    const m = new Map<string, Bom>()
    for (const r of runs.filter(f)) { const w = what(r), id = r.size + '|' + w, b = m.get(id) ?? { size: r.size, what: w, len: 0, color: r.color }; b.len += r.len * k; m.set(id, b) }
    return [...m.values()]
  }
  const isPipe = (r: Run) => r.layer === 'cold' || r.layer === 'hot' || r.layer === 'drain'
  const cables = sum((r) => !isPipe(r), (r) => (r.line === 'bond' ? 'Earthing of metal parts' : r.line === 'mains' ? 'Mains, from the front door' : r.size.startsWith('2×') ? 'Copper cable (L, N)' : 'Copper cable (L, N, PE)')).sort((a, b) => a.what.localeCompare(b.what) || parseFloat(a.size.split('×')[1]) - parseFloat(b.size.split('×')[1]))
  if (nets.inverter) cables.push({ size: `1×${nets.inverter.kw > 4 ? 35 : 25} DC`, what: 'Inverter to battery', len: 3, color: COLORS.battery })
  const pipes = sum(isPipe, (r) => (r.layer === 'cold' ? 'Cold water' : r.layer === 'hot' ? 'Hot water' : 'Drain'))
  return { heat, heatRooms, panel, inverter: nets.inverter ?? null, panelAt, inverterAt, risers, ways, points: list, wet, runs, lines, loads, needs, rooms: roomLines, water: { main: mainRiser === null ? null : risers[mainRiser].id }, unserved, cables, pipes, notes }
}

/** What has to be saved when the floor heating changes: the areas, and in a panel of the user's own a breaker for every room that gets heating (and none for a room that lost it). */
export function changeHeat(input: NetInput, heat: HeatZone[]): Partial<Nets> {
  if (!input.nets.panel) return { heat }
  const p = planNets({ ...input, nets: { ...input.nets, heat } }), alive = new Set(p.needs.map((n) => n.key))
  const left = { ...p.panel, rows: p.panel.rows.map((r) => r.filter((d) => !(d.keys?.length && d.keys.every((k) => isHeatKey(k) && !alive.has(k)))).map((d) => (d.keys?.some((k) => isHeatKey(k) && !alive.has(k)) ? { ...d, keys: d.keys.filter((k) => !isHeatKey(k) || alive.has(k)) } : d))) }
  return { heat, panel: connectNeeds(left, p.needs.filter((n) => isHeatKey(n.key))) }
}

/** Distance of a run as shown to people. */
export const metres = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.ceil(v))) + ' m'

/** The whole list as a table for a spreadsheet or an electrician. */
export function netsCsv(p: NetPlan, name: string): string {
  const q = (v: string | number) => (/[",;\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v)), row = (...c: (string | number)[]) => c.map(q).join(',')
  return [
    row('Flat', name), '', row('No', 'Circuit', 'Breaker', 'Cable', 'Length, m', 'Points', 'Load, W', 'Source'),
    ...p.lines.map((l) => row(l.no, l.dev.label, (l.dev.curve ?? '') + l.dev.amps + ' A', l.size, l.len.toFixed(1), l.load.points, Math.round(l.load.watts), l.backup ? 'inverter' : 'grid')),
    '', row('Cable', 'Use', 'To buy, m (with reserve)'), ...p.cables.map((b) => row(b.size, b.what, Math.ceil(b.len))),
    '', row('Pipe', 'Use', 'To buy, m (with reserve)'), ...p.pipes.map((b) => row(b.size, b.what, Math.ceil(b.len))),
    ...(p.heat.some((h) => h.watts) ? ['', row('Floor heating', 'Area, m2', 'Power, W', 'W per m2', 'Heating cable, m', 'Mats'), ...p.heat.filter((h) => h.watts).map((h) => row(h.name, h.area.toFixed(1), h.watts, h.zone.w ?? 150, Math.round(h.cable), h.starts.length))] : []),
    '', row('Point', 'Room side', 'Sockets', 'Height, cm', 'Cable to the panel, m', 'Feeds from'), ...p.points.map((t) => row(t.name, t.room ?? '', t.kind === 'socket' ? t.n ?? 1 : '', Math.round(t.y * 100), p.ways.get(t.id)?.len.toFixed(1) ?? '', p.lines.find((l) => l.points.includes(t))?.no ?? '-')),
  ].join('\n')
}
