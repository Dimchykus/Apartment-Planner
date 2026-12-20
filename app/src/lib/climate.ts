// What air conditioners, radiators, floor heating and open windows do to the flat: how its air moves through the rooms and how warm it gets at every point, minute by minute.
// The air is a layer seen from above (a small fluid simulation): it is pushed by the units, turned by the walls, and gets through open doors only.
// Heat comes in through the windows and the street walls, with fresh air, from people and the sun; walls, floor and furniture hold a lot of it, so a flat cools in two steps: the air in minutes, the rest in hours.
// Pure logic in metres and °C (x = east, z = south, y = up); run by climateRun.ts, drawn by Climate.tsx.
import { CEILING, PX_PER_M, openingsOf, rooms, walls as baseWalls, type Pt, type Wall } from '../plan'
import { sizeOf, type Furn } from '../catalog'
import { wallSides } from './wallGeom'
import { PLACES, sunPosition, sunVector, tracer, type Place, type SunPos } from './sun'

export type AcMode = 'cool' | 'heat'
export type Fan = 'low' | 'mid' | 'high'
export type Blow = 'left' | 'straight' | 'right' | 'swing' // as seen by someone who looks at the unit
/** Settings of one unit, by the id of the furniture item. Left out = default. */
export type AcUnit = { off?: boolean; target?: number; fan?: Fan; blow?: Blow; kw?: number }
/** What the user set. Saved with the flat. `out` and `start` left out follow the mode. */
export type Climate = { mode?: AcMode; units?: Record<string, AcUnit>; out?: number /* street, °C */; start?: number /* flat before the units are switched on */; sun?: Sky; day?: string /* "MM-DD" */; hour?: number /* clock time at the start */; glass?: Glass; people?: number
  rads?: Record<string, Warmer> /* electric radiators by furniture id */; floors?: Record<string, Warmer> /* floor heating by room id */
}
/** A radiator or the floor heating of a room. Without `on` it works while the flat is heated. */
export type Warmer = { on?: boolean; target?: number }
/** Floor heating as it is drawn in the Utilities mode: `warm` = middles of 5 cm squares. */
export type FloorInput = { room: string; name: string; watts: number; warm: [number, number][] }
/** 0 overcast, 1 partly cloudy, 2 clear. */
export type Sky = 0 | 1 | 2
export type Glass = 'plain' | 'coated' | 'triple'
/** Windows: heat through a square metre per degree (W/m²K, with the frame) and the share of the sun's heat that gets in. */
export const GLASS: Record<Glass, { label: string; u: number; g: number }> = { plain: { label: 'Ordinary double glazing', u: 2.8, g: 0.72 }, coated: { label: 'Energy-saving', u: 1.4, g: 0.5 }, triple: { label: 'Triple', u: 0.9, g: 0.45 } }
export type Unit = Required<AcUnit> & { id: string; x: number; z: number; y: number; rot: number; w: number; d: number }
export type Conditions = { mode: AcMode; out: number; start: number; sun: Sky; day: string; hour: number; place: Place; north: number; people: number; next: number /* °C in the flats around: people there live as here */; units: Unit[]; rads: Rad[]; floors: (FloorInput & { on: boolean; target: number })[] }
export type Rad = { id: string; x: number; z: number; rot: number; w: number; d: number; on: boolean; target: number; kw: number }

export const TARGET = { min: 16, max: 30 }
/** What people set when they set nothing special, °C. */
const USUAL_TARGET: Record<AcMode, number> = { cool: 24, heat: 22 }
export const SIZES: { kw: number; label: string }[] = [{ kw: 2, label: '2.0 kW (7 000 BTU)' }, { kw: 2.6, label: '2.6 kW (9 000 BTU)' }, { kw: 3.5, label: '3.5 kW (12 000 BTU)' }, { kw: 5.3, label: '5.3 kW (18 000 BTU)' }, { kw: 7, label: '7.0 kW (24 000 BTU)' }]
export const AC_Y = 2.25
/** `sky`: the town and the direction of north, which belong to the Sun mode. */
export function conditions(c: Climate, furniture: Furn[], sky: { place: Place; north: number } = { place: PLACES[0], north: 0 }, floors: FloorInput[] = []): Conditions {
  const mode = c.mode ?? 'cool'
  return {
    mode, out: c.out ?? (mode === 'cool' ? 33 : 0), start: c.start ?? (mode === 'cool' ? 29 : 18), next: USUAL_TARGET[mode], sun: c.sun ?? (mode === 'cool' ? 2 : 1), day: c.day ?? (mode === 'cool' ? '07-15' : '01-15'), hour: c.hour ?? 14, ...sky, people: c.people ?? 2,
    rads: furniture.filter((f) => f.type === 'radiator').map((f) => { const s = sizeOf(f), u = c.rads?.[f.id] ?? {}; return { id: f.id, x: f.x, z: f.z, rot: f.rot, w: s.w, d: s.d, on: u.on ?? mode === 'heat', target: u.target ?? 22, kw: 2.6 * s.w * s.h } }),
    floors: floors.map((f) => { const u = c.floors?.[f.room] ?? {}; return { ...f, on: u.on ?? mode === 'heat', target: u.target ?? 22 } }),
    units: furniture.filter((f) => f.type === 'ac').map((f) => { const s = sizeOf(f), u = c.units?.[f.id] ?? {}; return { id: f.id, x: f.x, z: f.z, y: f.y ?? AC_Y, rot: f.rot, w: s.w, d: s.d, off: !!u.off, target: u.target ?? USUAL_TARGET[mode], fan: u.fan ?? 'mid', blow: u.blow ?? 'straight', kw: u.kw ?? 3.5 } }),
  }
}

// ───────────── the flat as a grid
type V = [number, number]
const AIR = 1.2 * 1005 * CEILING // J/K per m² of floor: the air of a room
const MASS = 1.1e5, TO_MASS = 14 // J/K and W/K per m² of floor: the top centimetres of walls, floor, ceiling and the furniture, and how fast they take heat from the air
const U = { inner: 2, outer: 0.45, door: 2.2, party: 1.5 /* wall to a neighbour or the stairs */, slab: 1 /* floor or ceiling between two flats, with its screed */ } // W/m²K
const FRESH = (0.4 / 3600) * AIR // W/K per m²: the air of the flat is replaced every 2.5 hours
const MAX_CELLS = 5200
const inside = (x: number, z: number, p: V[]) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, zi] = p[i], [xj, zj] = p[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c } return c }

export type ClimateRoom = { id: string; name: string; full: V[]; open: boolean /* a loggia without glass: it is the street */; cells: number[] }
/** Cells go row by row: index = j · nx + i. `fx[k]` is the opening between cell k and the one before it in x (0 wall … 1 open), `fz[k]` in z; `gx`, `gz` the heat that gets through the wall there, W/K. */
export type Grid = {
  h: number; x0: number; z0: number; nx: number; nz: number; box: [number, number, number, number]; room: Int16Array; rooms: ClimateRoom[]
  fx: Float32Array; fz: Float32Array; gx: Float32Array; gz: Float32Array
  out: Float32Array /* W/K to the street */; next: Float32Array /* W/K between the walls, floor and ceiling here and the flats around */; panes: Pane[]; clear: ReturnType<typeof tracer> /* is there a straight line from a point to the sun */; drag: Float32Array /* tall furniture in the way of the air */
  doors: Door[]
}
/** An open door: cold air flows out of a room along the floor and warm air comes in above it, without any wind. `a`, `b`: the cells on both sides that take part, with their share. */
type Door = { open: number; w: number; h: number; a: { c: number; w: number }[]; b: { c: number; w: number }[] }
/** A window (or glazed door) of a room: `n` points into the room, `near` are the cells the daylight falls on. Behind it is the street or a loggia. */
export type Pane = { room: number; x: number; z: number; u: V; n: V; w: number; y0: number; y1: number; off: number; loggia: null | 'open' | 'glazed'; near: { c: number; w: number }[]; key: string /* of its state, as for doors: "wall:index" */; state: 0 | 1 | 2 /* closed, tilted, open */; sash: number /* width of the part that opens */; front: number[] /* cells right inside it */; back: number /* the glazed loggia behind it, as a number of a room; -1 = the street */ }
export type GridInput = { nodes: Record<string, Pt>; customWalls: Wall[]; furniture: Furn[]; doorState: Record<string, { state?: 0 | 1 | 2 }>; glass?: Glass }

export function climateGrid({ nodes, customWalls, furniture, doorState, glass = 'coated' }: GridInput): Grid {
  const ug = GLASS[glass].u, walls = [...baseWalls, ...customWalls].filter((w) => nodes[w.a] && nodes[w.b]), sides = wallSides(walls, nodes), px = (p: Pt): V => [p[0] / PX_PER_M, p[1] / PX_PER_M]
  const loggia = new Set(rooms.filter((r) => r.floor === 'loggia').map((r) => r.id)), open = new Set<string>()
  const segs = walls.flatMap((w) => {
    const [ax, az] = px(nodes[w.a]), [bx, bz] = px(nodes[w.b]), L = Math.hypot(bx - ax, bz - az), t = w.thick / PX_PER_M, [ra, rb] = sides[w.id] ?? [null, null]
    if (L < 0.03) return []
    const ops = openingsOf(w, nodes).map((o) => {
      const door = o.kind === 'door', key = w.id + ':' + (o.i ?? 0), state = doorState[key]?.state ?? (door && t < 0.21 ? 1 : 0), glass = !door || !!o.glass
      // a window or a balcony door lets air in by itself (`Pane`), it is no way from room to room
      const out = glass && (!ra || !rb || loggia.has(ra) !== loggia.has(rb))
      if (o.rail && (!ra || !rb)) open.add((ra ?? rb)!)
      return { from: o.from / PX_PER_M, to: o.to / PX_PER_M, h: Math.max(0, o.top - o.sill), y0: o.sill, y1: o.top, rail: !!o.rail, glass, key, state, air: o.rail ? 1 : door && !out ? [0, 0.45, 1][state] : 0 }
    })
    // a blank wall with no room behind it has a neighbour or the stairs there; only walls with a window, and those of a loggia, face the street
    const street = (!ra || !rb) && (ops.some((o) => o.glass) || loggia.has((ra ?? rb) ?? ''))
    return [{ ax, az, ux: (bx - ax) / L, uz: (bz - az) / L, L, t, ops, street, sides: [ra, rb] as const }]
  })
  const list = rooms.filter((r) => !r.skip).map((r): ClimateRoom => ({ id: r.id, name: r.name, full: r.nodes.map((id) => px(nodes[id])), open: open.has(r.id), cells: [] }))
  const xs = list.flatMap((r) => r.full.map((p) => p[0])), zs = list.flatMap((r) => r.full.map((p) => p[1])), box: Grid['box'] = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]
  const h = Math.max(0.15, Math.sqrt(((box[2] - box[0]) * (box[3] - box[1])) / MAX_CELLS)), nx = Math.ceil((box[2] - box[0]) / h) + 2, nz = Math.ceil((box[3] - box[1]) / h) + 2, x0 = box[0] - h, z0 = box[1] - h, n = nx * nz
  const g: Grid = { h, x0, z0, nx, nz, box, room: new Int16Array(n).fill(-1), rooms: list, fx: new Float32Array(n), fz: new Float32Array(n), gx: new Float32Array(n), gz: new Float32Array(n), out: new Float32Array(n), next: new Float32Array(n), panes: [], drag: new Float32Array(n), doors: [],
    clear: tracer({ rooms, walls, nodes, sides, closed: (w, i) => (doorState[w + ':' + i]?.state ?? ((walls.find((q) => q.id === w)?.thick ?? 0) / PX_PER_M >= 0.21 ? 0 : 1)) === 0 }) }
  const cx = (i: number) => x0 + (i + 0.5) * h, cz = (j: number) => z0 + (j + 0.5) * h
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const r = list.findIndex((q) => inside(cx(i), cz(j), q.full)); if (r >= 0) { g.room[j * nx + i] = r; list[r].cells.push(j * nx + i) } }
  /** What is between two neighbouring cells. */
  const between = (x: number, z: number, dx: number, dz: number) => {
    for (const s of segs) {
      const det = dz * s.ux - dx * s.uz
      if (Math.abs(det) < 1e-6) continue
      const rx = s.ax - x, rz = s.az - z, t = (rz * s.ux - rx * s.uz) / det, k = (dx * rz - dz * rx) / det
      if (t < 0 || t > 1 || k < -0.03 || k > s.L + 0.03) continue
      return { s, o: s.ops.find((q) => k > q.from && k < q.to), slant: Math.abs(det) / Math.hypot(dx, dz) } // a slanted wall is a staircase of cells: each step counts for its share of the wall
    }
    return null
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) for (const [di, dj, f, q] of [[1, 0, g.fx, g.gx], [0, 1, g.fz, g.gz]] as const) {
    const b = j * nx + i, a = b - di - dj * nx
    if (i < di || j < dj || (g.room[a] < 0 && g.room[b] < 0)) continue
    const hit = between(cx(i - di), cz(j - dj), di * h, dj * h)
    if (g.room[a] >= 0 && g.room[b] >= 0) {
      if (!hit) { f[b] = g.room[a] === g.room[b] || segs.length ? 1 : 0; continue } // the same room, or two rooms that are only divided on paper
      const { o, slant } = hit
      f[b] = o?.air ?? 0
      q[b] = (o ? (o.glass ? ug : U.door) * o.h + U.inner * (CEILING - o.h) : U.inner * CEILING) * h * slant * (1 - f[b])
    } else if (hit) {
      const { s, o, slant } = hit, c = g.room[a] >= 0 ? a : b
      if (!s.street) { g.next[c] += U.party * CEILING * h * slant; continue }
      g.out[c] += (o?.glass ? ug * o.h + U.outer * (CEILING - o.h) : U.outer * CEILING) * h * slant
    }
  }
  for (const r of list) for (const c of r.cells) { g.out[c] += FRESH * h * h; if (!r.open) g.next[c] += 2 * U.slab * h * h } // a flat above and one below
  for (const s of segs) for (const o of s.ops) if (o.glass && !o.rail) for (const [i, d] of [1, -1].entries()) {
    const at = list.findIndex((q) => q.id === s.sides[i]), other = s.sides[1 - i], far = other && loggia.has(other) ? (open.has(other) ? 'open' as const : 'glazed' as const) : null
    if (at < 0 || list[at].open || (other && !far) || (far && loggia.has(list[at].id))) continue
    const mid = (o.from + o.to) / 2, x = s.ax + s.ux * mid, z = s.az + s.uz * mid, near = list[at].cells.map((c) => ({ c, w: Math.exp(-Math.hypot(cx(c % nx) - x, cz(Math.floor(c / nx)) - z) / 1.1) })).filter((q) => q.w > 0.03), all = near.reduce((t, q) => t + q.w, 0)
    g.panes.push({ room: at, x, z, u: [s.ux, s.uz], n: [-s.uz * d, s.ux * d], w: o.to - o.from, y0: o.y0, y1: o.y1, off: s.t / 2 + 0.03, loggia: far, near: near.map((q) => ({ c: q.c, w: q.w / all })), key: o.key, state: o.state, sash: sashOf(o.to - o.from), back: far === 'glazed' ? list.findIndex((q) => q.id === other) : -1,
      front: list[at].cells.filter((c) => { const dx = cx(c % nx) - x, dz = cz(Math.floor(c / nx)) - z; return Math.abs(dx * s.ux + dz * s.uz) < (o.to - o.from) / 2 && Math.abs(-dx * s.uz + dz * s.ux) < 0.55 }) })
  }
  for (const s of segs) for (const o of s.ops) {
    if (!o.air || s.street) continue
    const m = (o.from + o.to) / 2, x = s.ax + s.ux * m, z = s.az + s.uz * m
    const side = (d: number) => {
      const c = cellAt(g, x - s.uz * d, z + s.ux * d)
      if (c < 0 || list[g.room[c]].open) return null
      const l = list[g.room[c]].cells.map((k) => ({ c: k, w: Math.exp(-Math.hypot(cx(k % nx) - x, cz(Math.floor(k / nx)) - z) / 1.6) })), all = l.reduce((t, q) => t + q.w, 0)
      return l.map((q) => ({ c: q.c, w: q.w / all }))
    }
    const a = side(0.3), b = side(-0.3)
    if (a && b && g.room[a[0].c] !== g.room[b[0].c]) g.doors.push({ open: o.air, w: o.to - o.from, h: o.h, a, b })
  }
  for (const f of furniture) {
    const s = sizeOf(f), y = f.y ?? 0
    if (y > 0.6 || y + s.h < 1.8) continue // the air of a unit goes over a desk, not over a wardrobe
    const c = Math.cos(f.rot), k = Math.sin(f.rot)
    for (const r of list) for (const q of r.cells) { const dx = cx(q % nx) - f.x, dz = cz(Math.floor(q / nx)) - f.z; if (Math.abs(dx * c - dz * k) < s.w / 2 && Math.abs(dx * k + dz * c) < s.d / 2) g.drag[q] = 0.5 }
  }
  return g
}
/** Sashes of a window this wide (the way Openings.tsx draws it), and the width of the one that opens. */
export const sashes = (w: number) => (w > 1.45 ? Math.max(2, Math.round(w / 0.95)) : 1)
const sashOf = (w: number) => (w - 0.09) / sashes(w)
export const cellAt = (g: Grid, x: number, z: number) => { const i = Math.floor((x - g.x0) / g.h), j = Math.floor((z - g.z0) / g.h), k = j * g.nx + i; return i >= 0 && j >= 0 && i < g.nx && j < g.nz && g.room[k] >= 0 ? k : -1 }

// ───────────── the sun
/** Power of the sun on a square metre that faces it, and of the bright sky, W/m² (clear air, sea level). */
export function daylight({ alt }: SunPos, sky: Sky): { beam: number; sky: number } {
  if (alt <= 0.5) return { beam: 0, sky: alt > -4 ? 6 : 0 }
  const s = Math.sin((alt * Math.PI) / 180), air = 1 / (s + 0.50572 * (alt + 6.07995) ** -1.6364), beam = 1353 * 0.7 ** (air ** 0.678), all = beam * s
  return sky === 2 ? { beam, sky: 0.13 * beam * Math.sqrt(s) + 0.18 * all /* thrown back by the ground and the houses */ } : sky === 1 ? { beam: beam * 0.45, sky: 0.36 * all } : { beam: 0, sky: 0.28 * all }
}
/** What comes in through every window: `beam` = watts of direct sun in each cell of the floor (or at the foot of the wall it falls on), `all` = with the light of the sky. The bigger the window, the more of both. */
export function sunLoad(g: Grid, c: Pick<Conditions, 'place' | 'day' | 'north' | 'sun'>, hour: number, glass: Glass = 'coated'): { beam: Float32Array; all: Float32Array; pos: SunPos } {
  const n = g.nx * g.nz, beam = new Float32Array(n), all = new Float32Array(n), pos = sunPosition({ place: c.place, day: c.day, hour: ((hour % 24) + 24) % 24 }), light = daylight(pos, c.sun), v = sunVector(pos, c.north), flat = Math.hypot(v[0], v[2]) || 1e-6, fall = v[1] / flat
  for (const p of g.panes) {
    const area = p.w * (p.y1 - p.y0), gain = GLASS[glass].g * (p.loggia === 'glazed' ? 0.6 : 1), soft = light.sky * 0.6 * area * gain * (p.loggia ? 0.45 : 1) // a loggia hides half of the sky
    for (const q of p.near) all[q.c] += soft * q.w
    const face = -(v[0] * p.n[0] + v[2] * p.n[1])
    if (light.beam < 1 || face <= 0.02) continue
    const nw = Math.max(2, Math.round(p.w / 0.1)), nh = Math.max(2, Math.round((p.y1 - p.y0) / 0.12)), watts = (light.beam * face * area * gain) / (nw * nh)
    for (let i = 0; i < nw; i++) {
      const o = ((i + 0.5) / nw - 0.5) * p.w, x = p.x + p.u[0] * o, z = p.z + p.u[1] * o
      for (let j = 0; j < nh; j++) {
        const y = p.y0 + ((j + 0.5) / nh) * (p.y1 - p.y0)
        if (!g.clear(x - p.n[0] * p.off, y, z - p.n[1] * p.off, v)) continue
        let k = cellAt(g, x + p.n[0] * p.off, z + p.n[1] * p.off)
        for (let s = 0, end = y / fall; k >= 0 && s < end; s += g.h / 2) { // down to the floor, or to the first wall in the way
          const q = cellAt(g, x + p.n[0] * p.off - (v[0] / flat) * s, z + p.n[1] * p.off - (v[2] / flat) * s)
          if (q < 0 || g.rooms[g.room[q]].open) break
          if (g.room[q] !== g.room[k] && !((Math.abs(q - k) === 1 && g.fx[Math.max(q, k)]) || (Math.abs(q - k) === g.nx && g.fz[Math.max(q, k)]))) break
          k = q
        }
        if (k >= 0) { beam[k] += watts; all[k] += watts }
      }
    }
  }
  return { beam, all, pos }
}

// ───────────── the simulation
const FLOW: Record<Fan, number> = { low: 0.55, mid: 0.8, high: 1.1 } // m/s the air layer gets in front of the unit
type Share = { c: number; w: number }[]
/** Something that gives heat: a radiator or the floor heating of a room. `air`, `mass`: the cells that get it. */
type Source = { id: string; room: number; on: boolean; target: number; most: number /* W now at full power */; air: Share; mass: Share; watts: number; slow: number /* s it takes to get warm */; floor: boolean }
type Jet = { u: Unit; room: number; push: number[]; heat: { c: number; w: number }[]; sum: number /* slow part of the thermostat */; watts: number }
/** Where the heat of a room's air comes from and goes to, W: plus warms it, minus cools it. `walls`: walls, floor and furniture; `rooms`: the rooms next to it. */
export const FLOWS = ['street', 'window', 'sun', 'people', 'ac', 'radiator', 'walls', 'rooms'] as const
export type Flow = (typeof FLOWS)[number]
export type RoomClimate = { id: string; name: string; mean: number; min: number; max: number; open: boolean; glass: number /* m² of windows */; sun: number /* W that the sun brings in now */; through: number /* W that come in (+) or leave (-) through the glass because of the weather */; air: number /* and with the air of open windows */; walls: number /* mean temperature of walls, floor and furniture */; trend: number /* °C an hour */; flows: Record<Flow, number> }

export class ClimateSim {
  g: Grid
  c: Conditions
  time = 0                  // seconds since the start
  kwh = 0                   // electricity used: air conditioners, radiators and floor heating
  reached: Record<string, number> = {} // unit id -> when its room came within half a degree
  T: Float32Array           // air
  M: Float32Array           // walls, floor, furniture
  u: Float32Array           // air speed through the faces fx, m/s
  v: Float32Array           // and fz
  jets: Jet[] = []
  warmers: Source[] = []
  flows: Record<Flow, number>[] = [] // of every room, mean of the last minute
  trend: number[] = []      // °C an hour, over the same minute
  private tally: Float64Array[] = []; private from: { t: number; mean: number[] } = { t: 0, mean: [] }
  private edge: { k: number; room: number; g: number }[] = [] // cells next to an open loggia and what gets through there, W/K
  gusts: number[] = []      // W that come in with the air through every window (g.panes)
  glass: Glass
  light!: ReturnType<typeof sunLoad> // the sun in the rooms at this moment
  private litAt = 0
  private a: Float32Array; private b: Float32Array; private low: Float32Array; private give: Float32Array; private take: Float32Array; private foot: Uint8Array /* cells with floor heating that is on */; private part: Int32Array /* number of the closed space a cell is in: rooms joined by open doors are one */; private lost: Float64Array; private moved: Float64Array; private cells: Int32Array; private still: Uint8Array
  private ox: Float32Array; private oz: Float32Array // how open the face before a cell is for moving air
  constructor(g: Grid, c: Conditions, glass: Glass = 'coated') {
    this.glass = glass; this.gusts = g.panes.map(() => 0)
    const n = g.nx * g.nz
    this.g = g; this.c = c
    this.T = new Float32Array(n).fill(c.start); this.M = new Float32Array(n).fill(c.start); this.u = new Float32Array(n); this.v = new Float32Array(n)
    this.a = new Float32Array(n); this.b = new Float32Array(n); this.low = new Float32Array(n); this.give = new Float32Array(n); this.take = new Float32Array(n); this.foot = new Uint8Array(n); this.still = new Uint8Array(n)
    this.cells = Int32Array.from(g.rooms.filter((r) => !r.open).flatMap((r) => r.cells)).sort()
    for (const r of g.rooms) if (r.open) for (const k of r.cells) { this.T[k] = c.out; this.still[k] = 1 }
    this.ox = Float32Array.from(g.fx, (f, k) => (f && !this.still[k] && !this.still[k - 1] ? f : 0)); this.oz = Float32Array.from(g.fz, (f, k) => (f && !this.still[k] && !this.still[k - g.nx] ? f : 0))
    const zero = () => Object.fromEntries(FLOWS.map((f) => [f, 0])) as Record<Flow, number>
    this.flows = g.rooms.map(zero); this.trend = g.rooms.map(() => 0)
    for (const k of this.cells) for (const [t, w, f] of [[k - 1, g.gx[k], g.fx[k]], [k + 1, g.gx[k + 1], g.fx[k + 1]], [k - g.nx, g.gz[k], g.fz[k]], [k + g.nx, g.gz[k + g.nx], g.fz[k + g.nx]]]) if (g.room[t] >= 0 && this.still[t]) this.edge.push({ k, room: g.room[k], g: w + f * AIR * 0.015 })
    this.count()
    this.part = new Int32Array(n).fill(-1)
    let parts = 0
    for (const k of this.cells) {
      if (this.part[k] >= 0) continue
      const todo = [k]
      this.part[k] = parts
      while (todo.length) { const q = todo.pop()!; for (const [t, f] of [[q - 1, this.ox[q]], [q + 1, this.ox[q + 1]], [q - g.nx, this.oz[q]], [q + g.nx, this.oz[q + g.nx]]]) if (f && this.part[t] < 0) { this.part[t] = parts; todo.push(t) } }
      parts++
    }
    this.lost = new Float64Array(parts); this.moved = new Float64Array(parts)
    this.set(c)
  }
  /** Clock time in the flat, hours. */
  clock() { return (((this.c.hour + this.time / 3600) % 24) + 24) % 24 }
  private shine() { this.light = sunLoad(this.g, this.c, this.clock(), this.glass); this.litAt = this.time }
  /** New settings; the flat stays as warm as it is. */
  set(c: Conditions) {
    const { g } = this, old = new Map(this.jets.map((j) => [j.u.id, j]))
    if (c.mode !== this.c.mode) this.reached = {}
    for (const u of c.units) if (old.get(u.id)?.u.target !== u.target) delete this.reached[u.id]
    this.c = c
    this.shine(); this.setWarmers(c)
    for (const r of g.rooms) if (r.open) for (const k of r.cells) this.T[k] = c.out
    this.jets = c.units.flatMap((u): Jet[] => {
      const dx = Math.sin(u.rot), dz = Math.cos(u.rot), start = cellAt(g, u.x + dx * (u.d / 2 + 0.12), u.z + dz * (u.d / 2 + 0.12))
      if (start < 0 || this.still[start]) return [] // hangs outside
      const push = new Set<number>(), heat = new Map<number, number>()
      for (let o = -u.w / 2 + 0.05; o < u.w / 2; o += g.h * 0.6) for (let s = u.d / 2 + 0.08; s < 2.4; s += g.h * 0.6) {
        const wide = 1 + 0.35 * s, k = cellAt(g, u.x + dx * s + dz * o * wide, u.z + dz * s - dx * o * wide)
        if (k < 0 || g.room[k] !== g.room[start]) break
        if (s < u.d / 2 + 0.6) push.add(k)
        heat.set(k, (heat.get(k) ?? 0) + Math.exp(-s / 0.9))
      }
      const all = [...heat.values()].reduce((a, b) => a + b, 0), was = old.get(u.id)
      return [{ u, room: g.room[start], push: [...push], heat: [...heat].map(([k, w]) => ({ c: k, w: w / all })), sum: was && was.u.target === u.target && !u.off ? was.sum : 0, watts: was?.watts ?? 0 }]
    })
  }
  /** Cells of a room around a point, the nearer the more. */
  private around(room: number, x: number, z: number, reach: number): Share {
    const { g } = this, l = g.rooms[room].cells.map((c) => ({ c, w: Math.exp(-Math.hypot(g.x0 + ((c % g.nx) + 0.5) * g.h - x, g.z0 + (Math.floor(c / g.nx) + 0.5) * g.h - z) / reach) })).filter((q) => q.w > 0.04), all = l.reduce((t, q) => t + q.w, 0)
    return l.map((q) => ({ c: q.c, w: q.w / all }))
  }
  /** Radiators and floor heating with the present settings. */
  private setWarmers(c: Conditions) {
    const { g } = this, old = new Map(this.warmers.map((q) => [q.id, q.watts]))
    this.warmers = [
      ...c.rads.flatMap((r): Source[] => {
        const at = cellAt(g, r.x + Math.sin(r.rot) * (r.d / 2 + 0.12), r.z + Math.cos(r.rot) * (r.d / 2 + 0.12)), room = at < 0 ? -1 : g.room[at]
        return room < 0 || this.still[at] ? [] : [{ id: r.id, room, on: r.on, target: r.target, most: r.kw * 1000, air: this.around(room, r.x, r.z, 0.55), mass: this.around(room, r.x, r.z, 1.4), watts: old.get(r.id) ?? 0, slow: 240, floor: false }]
      }),
      ...c.floors.flatMap((f): Source[] => {
        const room = g.rooms.findIndex((r) => r.id === f.room), n = new Map<number, number>()
        for (const [x, z] of f.warm) { const k = cellAt(g, x, z); if (k >= 0 && !this.still[k]) n.set(k, (n.get(k) ?? 0) + 1) }
        const all = [...n.values()].reduce((a, b) => a + b, 0)
        return room < 0 || !all ? [] : [{ id: 'floor:' + f.room, room, on: f.on, target: f.target, most: f.watts, air: [], mass: [...n].map(([k, w]) => ({ c: k, w: w / all })), watts: old.get('floor:' + f.room) ?? 0, slow: 30, floor: true }]
      }),
    ]
    this.foot.fill(0)
    for (const q of this.warmers) if (q.floor && q.on) for (const m of q.mass) this.foot[m.c] = 1
  }
  /** Takes over the temperatures of a flat whose doors or furniture have just changed. */
  adopt(old: ClimateSim) {
    const { g } = this
    for (const r of g.rooms) if (!r.open) for (const k of r.cells) { const q = cellAt(old.g, g.x0 + ((k % g.nx) + 0.5) * g.h, g.z0 + (Math.floor(k / g.nx) + 0.5) * g.h); if (q >= 0 && !old.still[q]) { this.T[k] = old.T[q]; this.M[k] = old.M[q]; this.u[k] = this.ox[k] * old.u[q]; this.v[k] = this.oz[k] * old.v[q] } }
    this.time = old.time; this.kwh = old.kwh; this.shine(); this.reached = { ...old.reached }
    for (const j of this.jets) { const o = old.jets.find((q) => q.u.id === j.u.id); if (o) { j.sum = o.sum; j.watts = o.watts } }
    if (old.flows.length === this.flows.length) { this.flows = old.flows; this.trend = old.trend }
    this.count()
    for (const q of this.warmers) q.watts = old.warmers.find((o) => o.id === q.id)?.watts ?? 0
  }
  /** Starts a new minute of book-keeping. */
  private count() { this.tally = this.g.rooms.map(() => new Float64Array(FLOWS.length)); this.from = { t: this.time, mean: this.g.rooms.map((_, i) => this.meanOf(i)) } }
  /** Closes the minute: what is not explained by anything else has come from the rooms next door. */
  private balance() {
    const dt = this.time - this.from.t
    this.g.rooms.forEach((q, i) => {
      if (q.open) return
      const w = this.tally[i], up = this.meanOf(i) - this.from.mean[i]
      let known = 0
      FLOWS.forEach((f, n) => { if (f !== 'rooms') { known += w[n]; this.flows[i][f] = w[n] / dt } })
      this.flows[i].rooms = (up * AIR * this.g.h * this.g.h * q.cells.length - known) / dt
      this.trend[i] = (up / dt) * 3600
    })
    this.count()
  }
  meanOf(room: number) { const l = this.g.rooms[room].cells; let s = 0; for (const k of l) s += this.T[k]; return s / (l.length || 1) }

  /** Where the air at the middle of cell k was `dt` ago; walls stop the way back. Returns the cell and the offset from its middle in cells. */
  private back(k: number, dt: number): [number, number, number] {
    const { g, u, v } = this, vx = (u[k] + (g.room[k + 1] >= 0 ? u[k + 1] : 0)) / 2, vz = (v[k] + (g.room[k + g.nx] >= 0 ? v[k + g.nx] : 0)) / 2
    let c = k, fx = 0, fz = 0
    const dx = (-vx * dt) / g.h, dz = (-vz * dt) / g.h, n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) * 2))
    for (let s = 0; s < n; s++) {
      fx += dx / n; fz += dz / n
      if (fx > 0.5) { if (this.ox[c + 1]) { c += 1; fx -= 1 } else fx = 0.5 } else if (fx < -0.5) { if (this.ox[c]) { c -= 1; fx += 1 } else fx = -0.5 }
      if (fz > 0.5) { if (this.oz[c + g.nx]) { c += g.nx; fz -= 1 } else fz = 0.5 } else if (fz < -0.5) { if (this.oz[c]) { c -= g.nx; fz += 1 } else fz = -0.5 }
    }
    return [c, fx, fz]
  }
  /** Smooth value between the cells around a point, without looking through walls. */
  private mix(A: Float32Array, c: number, fx: number, fz: number): number {
    const { nx } = this.g, sx = fx > 0 ? 1 : -1, sz = fz > 0 ? nx : -nx, ox = this.ox[sx > 0 ? c + 1 : c] > 0, oz = this.oz[fz > 0 ? c + nx : c] > 0, ax = Math.abs(fx), az = Math.abs(fz)
    const x = ox ? A[c + sx] : A[c], z = oz ? A[c + sz] : A[c], d = ox && oz && this.g.room[c + sx + sz] >= 0 && !this.still[c + sx + sz] ? A[c + sx + sz] : (x + z) / 2
    return (A[c] * (1 - ax) + x * ax) * (1 - az) + (z * (1 - ax) + d * ax) * az
  }

  step(dt: number) {
    const { g, c, u, v, a, b, T, M, cells, ox, oz, give, take } = this, { nx, h } = g, N = cells.length
    // ── it carries itself along, loses speed at walls and furniture
    for (const k of cells) { const [q, fx, fz] = this.back(k, dt); a[k] = this.mix(u, q, fx, fz); b[k] = this.mix(v, q, fx, fz) }
    for (const k of cells) { const s = Math.exp(-dt * (0.02 + g.drag[k])); u[k] = ox[k] ? a[k] * s : 0; v[k] = oz[k] ? b[k] * s : 0 }
    if (this.time - this.litAt >= 240) this.shine() // it moves a degree in four minutes
    // ── the units push the air
    for (const j of this.jets) {
      if (j.u.off) continue
      const side = j.u.blow === 'left' ? -0.62 : j.u.blow === 'right' ? 0.62 : j.u.blow === 'swing' ? 0.75 * Math.sin((this.time / 40) * Math.PI) : 0, A = j.u.rot + side, s = FLOW[j.u.fan], ux = Math.sin(A) * s, uz = Math.cos(A) * s
      for (const k of j.push) { if (this.ox[k]) u[k] = ux; if (this.oz[k]) v[k] = uz }
    }
    for (const p of g.panes) if (p.state) for (const k of p.front) { const s = p.state === 2 ? 0.3 : 0.1; if (ox[k]) u[k] = p.n[0] * s; if (oz[k]) v[k] = p.n[1] * s } // a draught from the window
    // ── and cannot pile up anywhere
    for (let it = 0; it < 24; it++) for (let m = 0; m < N; m++) {
      const k = cells[it % 2 ? N - 1 - m : m], l = ox[k], r = ox[k + 1], t = oz[k], d = oz[k + nx], w = l + r + t + d
      if (!w) continue
      const q = ((l * u[k] - r * u[k + 1] + t * v[k] - d * v[k + nx]) / w) * 1.6
      if (l) u[k] -= q; if (r) u[k + 1] += q; if (t) v[k] -= q; if (d) v[k + nx] += q
    }
    // ── the air takes its heat along; what the rounding loses is put back
    const lost = this.lost.fill(0), moved = this.moved.fill(0), { part } = this
    for (const k of cells) { const [q, fx, fz] = this.back(k, dt); a[k] = this.mix(T, q, fx, fz); lost[part[k]] += T[k] - a[k]; moved[part[k]] += Math.abs(u[k]) + Math.abs(v[k]) + 1e-4 }
    for (const k of cells) a[k] += (lost[part[k]] * (Math.abs(u[k]) + Math.abs(v[k]) + 1e-4)) / moved[part[k]] // in the same closed space, and where the air moves
    // ── thermostats
    const heat = b.fill(0), kind = c.mode === 'cool' ? -1 : 1, weather = c.mode === 'cool' ? 1 - 0.012 * (c.out - 35) : 1 + 0.02 * (c.out - 7), power = Math.max(0.45, Math.min(1.15, weather))
    for (const j of this.jets) {
      const now = this.meanOf(j.room), miss = (j.u.target - now) * kind
      if (Math.abs(miss) < 0.5) this.reached[j.u.id] ??= this.time
      if (j.u.off) { j.watts = 0; continue }
      j.sum = miss > 1.5 ? 0 : Math.max(0, Math.min(1, j.sum + (miss * dt) / 900))
      const want = Math.max(0, Math.min(1, j.sum + miss / 1.5)) * j.u.kw * 1000 * power * (j.u.fan === 'low' ? 0.8 : 1)
      j.watts += (want - j.watts) * Math.min(1, dt / 45) // the compressor needs a moment
      for (const q of j.heat) heat[q.c] += kind * j.watts * q.w
      this.tally[j.room][4] += kind * j.watts * dt
      this.kwh += ((j.watts / (c.mode === 'cool' ? 3.4 : Math.max(1.8, 3.4 + 0.06 * (c.out - 7)))) * dt + 25 * dt) / 3.6e6
    }
    const low = this.low.fill(0) // W into the floor and the walls
    for (const s of this.warmers) {
      const now = this.meanOf(s.room)
      let want = 0
      if (s.on && s.floor) { // the thermostat also keeps the floor itself below 30 °C
        const floor = s.mass.reduce((t, q) => t + M[q.c] * q.w, 0)
        want = s.most * Math.max(0, Math.min(1, (s.target + 0.4 - now) / 0.8)) * Math.max(0, Math.min(1, (30 - floor) / 2))
      } else if (s.on) want = s.most * Math.max(0, Math.min(1, s.target + 0.5 - now)) // the thermostat turns it down as the room gets warm
      s.watts += (want - s.watts) * Math.min(1, dt / s.slow)
      for (const q of s.air) heat[q.c] += s.watts * 0.65 * q.w
      if (!s.floor) this.tally[s.room][5] += s.watts * 0.65 * dt
      for (const q of s.mass) low[q.c] += s.watts * (s.floor ? 1 : 0.35) * q.w
      this.kwh += (s.watts * dt) / 3.6e6 // both are electric
    }
    // ── open windows
    g.panes.forEach((p, i) => {
      if (!p.state) { this.gusts[i] = 0; return }
      let inner = 0
      for (const q of p.near) inner += T[q.c] * q.w
      const outer = p.back < 0 ? c.out : this.meanOf(p.back), H = p.y1 - p.y0, gap = [0, 0.07, 1][p.state] * p.sash
      const own = 0.2 * gap * H ** 1.5 * Math.sqrt((9.8 * Math.abs(outer - inner)) / 295) + 0.025 * gap * H // by the difference in temperature, and a light wind
      const flow = Math.min((0.2 * AIR * h * h * p.near.length) / dt, 1206 * own) * (outer - inner)
      this.gusts[i] = flow; this.tally[p.room][1] += flow * dt
      for (const q of p.near) heat[q.c] += flow * q.w
      if (p.back >= 0) { const l = g.rooms[p.back].cells; for (const k of l) heat[k] -= flow / l.length }
    })
    for (const d of g.doors) { // the flow through a doorway grows with the square root of the difference
      let ta = 0, tb = 0
      for (const q of d.a) ta += T[q.c] * q.w
      for (const q of d.b) tb += T[q.c] * q.w
      const diff = ta - tb, most = (0.25 * AIR * h * h * Math.min(d.a.length, d.b.length)) / dt, flow = Math.min(most, 1206 * 0.2 * d.open * d.w * d.h ** 1.5 * Math.sqrt((9.8 * Math.abs(diff)) / 295)) * diff
      for (const q of d.a) heat[q.c] -= flow * q.w
      for (const q of d.b) heat[q.c] += flow * q.w
    }
    const area = cells.length * h * h || 1, inner = ((c.people * 80 + 120) / area) * h * h, cap = (AIR * h * h) / dt, gm = TO_MASS * h * h, cm = (MASS * h * h) / dt
    // ── mixing, walls, windows, people, sun: solved for the end of the step, so that a long one is safe too
    for (const k of cells) T[k] = a[k]
    const mixing = (speed: number) => AIR * (0.015 + 0.05 * Math.min(1, Math.abs(speed)))
    const sun = this.light.all // a third of the sun's heat goes into the air at once, the rest into the floor
    // the mass behind the air as it will be at the end of the step; the flats around hold it near their own temperature
    const next = g.next
    for (const k of cells) { const all = cm + gm + next[k]; give[k] = (gm * (cm * M[k] + sun[k] * 0.65 + low[k] + next[k] * c.next)) / all; take[k] = (gm * (cm + next[k])) / all }
    const { room, fx, fz, gx, gz, out } = g
    for (let it = 0; it < 10; it++) for (let m = 0; m < N; m++) {
      const k = cells[it % 2 ? N - 1 - m : m]
      let up = cap * a[k] + heat[k] + inner + sun[k] * 0.35 + out[k] * c.out + give[k], dn = cap + out[k] + take[k]
      if (room[k - 1] >= 0) { const q = gx[k] + (fx[k] ? fx[k] * mixing(u[k]) : 0); up += q * T[k - 1]; dn += q }
      if (room[k + 1] >= 0) { const q = gx[k + 1] + (fx[k + 1] ? fx[k + 1] * mixing(u[k + 1]) : 0); up += q * T[k + 1]; dn += q }
      if (room[k - nx] >= 0) { const q = gz[k] + (fz[k] ? fz[k] * mixing(v[k]) : 0); up += q * T[k - nx]; dn += q }
      if (room[k + nx] >= 0) { const q = gz[k + nx] + (fz[k + nx] ? fz[k + nx] * mixing(v[k + nx]) : 0); up += q * T[k + nx]; dn += q }
      T[k] = up / dn
    }
    for (const k of cells) {
      M[k] = (cm * M[k] + gm * T[k] + sun[k] * 0.65 + low[k] + next[k] * c.next) / (cm + gm + next[k])
      const w = this.tally[room[k]]
      w[0] += out[k] * (c.out - T[k]) * dt; w[2] += sun[k] * 0.35 * dt; w[3] += inner * dt; w[6] += gm * (M[k] - T[k]) * dt
    }
    for (const e of this.edge) this.tally[e.room][0] += e.g * (c.out - T[e.k]) * dt
    this.time += dt
    if (this.time - this.from.t >= 60) this.balance()
  }

  /** Warmer towards the ceiling of a room: little while cold air is blown about, a lot while warm air comes from above, hardly with a warm floor. °C per metre. */
  layer(room: number): number {
    const mine = this.jets.filter((q) => q.room === room && !q.u.off)
    if (this.c.mode === 'cool' && mine.some((q) => q.watts > 150)) return 0.35
    let all = 0, sum = 0
    const add = (w: number, g: number) => { all += w; sum += w * g }
    if (this.c.mode === 'heat') for (const j of mine) add(j.watts, j.u.fan === 'high' ? 0.7 : 1.1)
    for (const s of this.warmers) if (s.room === room) add(s.watts, s.floor ? 0.05 : 0.6)
    return all > 100 ? sum / all : 0.25
  }
  /** How much warmer than at sitting height it is in a cell `y` metres above the floor. At the feet a warm floor counts too. */
  lift(k: number, y: number, layer = this.layer(this.g.room[k])) { return layer * (y - 1.1) + (y <= 0.2 && this.foot[k] ? 0.35 * Math.max(0, this.M[k] - this.T[k]) : 0) }
  /** Air temperature and speed at a point of the flat, `y` metres above the floor; null outside the rooms. */
  at(x: number, z: number, y = 1.1): { t: number; speed: number; room: ClimateRoom } | null {
    const { g } = this, k = cellAt(g, x, z)
    if (k < 0) return null
    const room = g.rooms[g.room[k]]
    if (this.still[k]) return { t: this.c.out, speed: 0, room }
    const fx = (x - g.x0) / g.h - (k % g.nx) - 0.5, fz = (z - g.z0) / g.h - Math.floor(k / g.nx) - 0.5
    const [vx, vz] = this.wind(k)
    return { t: this.mix(this.T, k, fx, fz) + this.lift(k, y), speed: Math.hypot(vx, vz), room }
  }
  /** Air speed in a cell, m/s to the east and to the south. */
  wind(k: number): V { const { u, v, g } = this; return [(u[k] + (g.room[k + 1] >= 0 ? u[k + 1] : 0)) / 2, (v[k] + (g.room[k + g.nx] >= 0 ? v[k + g.nx] : 0)) / 2] }
  byRoom(y = 1.1): RoomClimate[] {
    return this.g.rooms.map((r, i) => { const up = this.layer(i) * (y - 1.1), t = r.cells.map((k) => this.T[k] + (r.open ? 0 : this.lift(k, y, 0))).sort((a, b) => a - b), n = t.length || 1, add = r.open ? 0 : up, mean = t.reduce((a, b) => a + b, 0) / n, glass = this.g.panes.filter((p) => p.room === i).reduce((s, p) => s + p.w * (p.y1 - p.y0), 0); return { id: r.id, name: r.name, open: r.open, glass, sun: r.open ? 0 : r.cells.reduce((s, k) => s + this.light.all[k], 0), through: glass * GLASS[this.glass].u * (this.c.out - mean), air: this.g.panes.reduce((s, p, j) => s + (p.room === i ? this.gusts[j] : 0), 0), walls: r.cells.reduce((a, k) => a + this.M[k], 0) / n, trend: this.trend[i], flows: { ...this.flows[i] }, mean: mean + add, min: (t[Math.floor(n * 0.03)] ?? 0) + add, max: (t[Math.floor(n * 0.97)] ?? 0) + add } })
  }
}

/** Where something hangs when someone points at the floor: the nearest wall of that room, clear of windows and doors at its height. `w`, `d`, `h`: its size, `y`: its lower edge. */
export function hangAc(x: number, z: number, nodes: Record<string, Pt>, customWalls: Wall[], w: number, d: number, y = AC_Y, h = 0.3): { x: number; z: number; rot: number } | null {
  const walls = [...baseWalls, ...customWalls].filter((q) => nodes[q.a] && nodes[q.b]), sides = wallSides(walls, nodes), here = rooms.find((r) => inside(x, z, r.nodes.map((id) => [nodes[id][0] / PX_PER_M, nodes[id][1] / PX_PER_M])))
  if (!here) return null
  let best: { x: number; z: number; rot: number; d: number } | null = null
  for (const q of walls) for (const [i, side] of [1, -1].entries()) {
    if (sides[q.id]?.[i] !== here.id) continue
    const ax = nodes[q.a][0] / PX_PER_M, az = nodes[q.a][1] / PX_PER_M, bx = nodes[q.b][0] / PX_PER_M, bz = nodes[q.b][1] / PX_PER_M, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz * side, nz = ux * side
    const high = openingsOf(q, nodes).filter((o) => o.top > y - 0.05 && o.sill < y + h).map((o) => [o.from / PX_PER_M, o.to / PX_PER_M]), at = (x - ax) * ux + (z - az) * uz, end = w / 2 + q.thick / PX_PER_M / 2 + 0.05
    for (let s = end; s <= L - end; s += 0.05) {
      if (high.some(([a, b]) => s + w / 2 > a && s - w / 2 < b)) continue
      const off = q.thick / PX_PER_M / 2 + d / 2 + 0.005, px = ax + ux * s + nx * off, pz = az + uz * s + nz * off, far = Math.hypot(px - x, pz - z) + 0.2 * Math.abs(s - at)
      if (!best || far < best.d) best = { x: Math.round(px * 1000) / 1000, z: Math.round(pz * 1000) / 1000, rot: Math.atan2(nx, nz), d: far }
    }
  }
  return best && { x: best.x, z: best.z, rot: best.rot }
}
