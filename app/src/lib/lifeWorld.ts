// The flat as the residents of the Life mode see it: where a person can walk, which doors there are, and the places at every
// piece of furniture (seats, beds, the front of the stove). Pure logic in metres (x = east, z = south, y = up); lib/life.ts lives in it.
import { insetRoom, openingsOf, PX_PER_M, rooms, walls as baseWalls, type Pt, type Wall, doorStateOv, doorSwing, isRoto, isSliding } from '../plan'
import { partBoxes, sizeOf, type FType, type Furn } from '../catalog'
import { wallSides } from './wallGeom'
import { sashes } from './climate'

export type V = [number, number]
export type Pose = 'stand' | 'sit' | 'lie' | 'bath' | 'drive' | 'floor' | 'run' | 'cycle' | 'yoga' | 'crouch'
/** What a place is good for. */
export type Use = 'seat' | 'bed' | 'table' | 'desk' | 'cook' | 'fridge' | 'wc' | 'shower' | 'tub' | 'basin' | 'washer' | 'clothes' | 'mirror' | 'books' | 'run' | 'cycle' | 'yoga' | 'piano' | 'plant' | 'toys' | 'cockpit' | 'cat' | 'petBed' | 'air' | 'music'
export type Spot = {
  id: string; item: string | null; use: Use; room: number
  x: number; y: number; z: number; rot: number; pose: Pose
  ax: number; az: number                          // where a person stops before taking the place
  chair?: { id: string; x: number; z: number }    // a chair that is pulled out for it, and where it goes
  stool?: boolean                                 // there is no chair: a simple stool is drawn
  small?: boolean                                 // too short for an adult
}
export type LifeRoom = { id: string; name: string; kind: string; loggia: boolean; poly: V[]; cells: number[] }
export type LifeDoor = { key: string; x: number; z: number; n: V; rooms: [number, number] /* on the side of the normal, on the other side; -1 = outside */; entrance: boolean
  w: number; swing: 1 | -1; leaf: [V, V] | null /* the open leaf, from the hinge to its edge; null = it slides */; roto: boolean /* turns around its middle and stands across the jamb, half on each side */; rest: 0 | 1 /* how far it stands open when nobody has touched it */; glazed: boolean }
export type World = {
  h: number; x0: number; z0: number; nx: number; nz: number
  room: Int16Array; cost: Uint8Array /* 0 = wall, 1 = free, 4 = tight, 40 = through furniture */; main: Uint8Array /* 1 = can be reached without climbing over furniture */
  rooms: LifeRoom[]; doors: LifeDoor[]; exit: { inside: V; outside: V; rot: number; room: number; key: string } | null
  spots: Spot[]; tvs: { id: string; x: number; z: number; room: number }[]; items: Map<string, Furn>
  blocked: string[] // furniture with a use that nobody can get to
}
export type WorldInput = { nodes: Record<string, Pt>; customWalls: Wall[]; furniture: Furn[]; kind: (room: string) => string }

const FREE = 1, TIGHT = 4, OVER = 40, BODY = 0.18
/** Nothing to bump into. */
const SOFT = new Set<FType>(['rug', 'curtains', 'yogaMat', 'petBed', 'wallPanel', 'gallery', 'painting'])
export const SEATS: Partial<Record<FType, number>> = { sofa: 0.43, lSofa: 0.43, armchair: 0.42, ottoman: 0.38, chair: 0.47, officeChair: 0.51, gamingChair: 0.5, loungeChair: 0.38, beanBag: 0.36, bench: 0.45 } // height of the seat at the catalog's size
const TABLES = new Set<FType>(['diningTable', 'roundTable']), DESKS = new Set<FType>(['desk', 'cornerDesk', 'gamingDesk'])
const CHAIRS = new Set<FType>(['chair', 'officeChair', 'gamingChair'])

export const inPoly = (x: number, z: number, p: V[]) => {
  let c = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c
  return c
}
export const cellAt = (w: World, x: number, z: number) => { const i = Math.floor((x - w.x0) / w.h), j = Math.floor((z - w.z0) / w.h); return i < 0 || j < 0 || i >= w.nx || j >= w.nz ? -1 : j * w.nx + i }
export const cellPos = (w: World, c: number): V => [w.x0 + ((c % w.nx) + 0.5) * w.h, w.z0 + (Math.floor(c / w.nx) + 0.5) * w.h]
export const roomAt = (w: World, x: number, z: number) => { const c = cellAt(w, x, z); return c < 0 ? -1 : w.room[c] }

/** A point given in the item's own axes. */
const at = (q: Furn, lx: number, lz: number): V => [q.x + Math.cos(q.rot) * lx + Math.sin(q.rot) * lz, q.z - Math.sin(q.rot) * lx + Math.cos(q.rot) * lz]

export function buildWorld({ nodes, customWalls, furniture, kind }: WorldInput): World {
  const m = (p: Pt): V => [p[0] / PX_PER_M, p[1] / PX_PER_M], walls = [...baseWalls, ...customWalls].filter((q) => nodes[q.a] && nodes[q.b]), sides = wallSides(walls, nodes)
  const list = rooms.filter((r) => !r.skip).map((r): LifeRoom & { full: V[] } => ({ id: r.id, name: r.name, kind: kind(r.id), loggia: r.floor === 'loggia', poly: insetRoom(r, nodes).map(m), full: r.nodes.map((n) => m(nodes[n])), cells: [] }))
  const xs = list.flatMap((r) => r.full.map((p) => p[0])), zs = list.flatMap((r) => r.full.map((p) => p[1])), h = 0.1
  const x0 = Math.min(...xs, 1e6) - h, z0 = Math.min(...zs, 1e6) - h, nx = list.length ? Math.ceil((Math.max(...xs) - x0) / h) + 1 : 1, nz = list.length ? Math.ceil((Math.max(...zs) - z0) / h) + 1 : 1, n = nx * nz
  const w: World = { h, x0, z0, nx, nz, room: new Int16Array(n).fill(-1), cost: new Uint8Array(n), main: new Uint8Array(n), rooms: list, doors: [], exit: null, spots: [], tvs: [], items: new Map(furniture.map((q) => [q.id, q])), blocked: [] }
  const no = (id: string | null | undefined) => (id ? list.findIndex((r) => r.id === id) : -1)

  // ── walls and doorways
  const segs = walls.flatMap((q) => {
    const [ax, az] = m(nodes[q.a]), [bx, bz] = m(nodes[q.b]), L = Math.hypot(bx - ax, bz - az), t = q.thick / PX_PER_M
    if (L < 0.03) return []
    const ux = (bx - ax) / L, uz = (bz - az) / L, [ra, rb] = sides[q.id] ?? [null, null], gaps: V[] = []
    for (const o of openingsOf(q, nodes)) {
      if (o.rail) continue
      const from = o.from / PX_PER_M, W = (o.to - o.from) / PX_PER_M, glazed = o.kind === 'window' && o.sill <= 0.35 && o.top >= 1.8 && !!ra && !!rb && list[no(ra)]?.loggia !== list[no(rb)]?.loggia // the first sash of a tall window is the way to the loggia
      if (o.kind !== 'door' && !glazed) continue
      const to = glazed ? from + 0.045 + (W - 0.09) / sashes(W) : o.to / PX_PER_M, mid = (from + to) / 2, x = ax + ux * mid, z = az + uz * mid, side = (s: number) => { const X = x - uz * s * (t / 2 + 0.3), Z = z + ux * s * (t / 2 + 0.3); return list.findIndex((r) => inPoly(X, Z, r.full)) }
      const a = side(1) >= 0 ? side(1) : no(ra), b = side(-1) >= 0 ? side(-1) : no(rb), entrance = o.kind === 'door' && !o.glass && a < 0 !== b < 0 && !list[Math.max(a, b)]?.loggia, key = q.id + ':' + (o.i ?? 0), W2 = to - from
      const swing = glazed ? (list[a]?.loggia ? -1 : 1) : doorSwing(q, o, nodes), hk = !glazed && doorStateOv[key]?.hinge === 'b' ? W2 / 2 - 0.035 : 0.035 - W2 / 2, hinge: V = [x + ux * hk, z + uz * hk], len = W2 - 0.07
      const roto = !glazed && isRoto(q, o) && !isSliding(q, o), mid2 = Math.sign(hk) * (Math.abs(hk) - 0.03), mx = x + ux * mid2, mz = z + uz * mid2, half = (swing * len) / 2
      const door: LifeDoor = { key, roto, x, z, n: [-uz, ux], rooms: [a, b], entrance, w: W2, swing, leaf: !glazed && isSliding(q, o) ? null : roto ? [[mx + uz * half, mz - ux * half], [mx - uz * half, mz + ux * half]] : [hinge, [hinge[0] - uz * swing * len, hinge[1] + ux * swing * len]], rest: glazed || t >= 0.21 ? 0 : 1, glazed }
      w.doors.push(door)
      if (a >= 0 && b >= 0) { const cut = Math.min(BODY, Math.max(0, (to - from - 0.22) / 2)); gaps.push([from + cut, to - cut]) }
      if (entrance && !w.exit) { const s = a >= 0 ? 1 : -1, p = (d: number): V => [x + door.n[0] * s * d, z + door.n[1] * s * d]; w.exit = { inside: p(roto ? t / 2 + W2 / 2 + 0.3 : door.leaf && swing === s ? t / 2 + W2 + 0.2 : t / 2 + 0.45), outside: p(-t / 2 - 0.55), rot: Math.atan2(-door.n[0] * s, -door.n[1] * s), room: Math.max(a, b), key: door.key } }
    }
    return [{ ax, az, ux, uz, L, r: t / 2 + BODY, gaps }]
  })
  for (let c = 0; c < n; c++) {
    const [x, z] = cellPos(w, c), r = list.findIndex((q) => inPoly(x, z, q.full))
    if (r < 0) continue
    w.room[c] = r; list[r].cells.push(c); w.cost[c] = FREE
    for (const s of segs) {
      const k = (x - s.ax) * s.ux + (z - s.az) * s.uz, cl = Math.max(0, Math.min(s.L, k))
      if (Math.hypot(x - s.ax - s.ux * cl, z - s.az - s.uz * cl) < s.r && !s.gaps.some(([a, b]) => k > a && k < b)) { w.cost[c] = 0; break }
    }
  }

  // ── furniture in the way
  for (const q of furniture) {
    const s = sizeOf(q), y = q.y ?? 0
    if (SOFT.has(q.type) || y > 1.3 || y + s.h < 0.2) continue
    const cos = Math.cos(q.rot), sin = Math.sin(q.rot), R = Math.hypot(s.w, s.d) / 2 + BODY, chair = CHAIRS.has(q.type)
    for (let j = Math.max(0, Math.floor((q.z - R - z0) / h)); j <= Math.min(nz - 1, (q.z + R - z0) / h); j++) for (let i = Math.max(0, Math.floor((q.x - R - x0) / h)); i <= Math.min(nx - 1, (q.x + R - x0) / h); i++) {
      const c = j * nx + i, dx = x0 + (i + 0.5) * h - q.x, dz = z0 + (j + 0.5) * h - q.z
      if (!w.cost[c]) continue
      for (const b of partBoxes(q)) {
        const d = Math.hypot(Math.max(0, Math.abs(dx * cos - dz * sin - b.lx) - b.w / 2), Math.max(0, Math.abs(dx * sin + dz * cos - b.lz) - b.d / 2))
        if (d < 0.05) w.cost[c] = Math.max(w.cost[c], chair ? 12 : OVER); else if (d < BODY) w.cost[c] = Math.max(w.cost[c], TIGHT) // a chair can be pushed aside
      }
    }
  }

  // ── an open door is walked around, not through
  for (const { leaf } of w.doors) if (leaf) {
    const [[ax, az], [bx, bz]] = leaf, L2 = (bx - ax) ** 2 + (bz - az) ** 2
    for (let c = 0; c < n; c++) {
      if (!w.cost[c]) continue
      const [x, z] = cellPos(w, c), k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L2))
      const d = Math.hypot(x - ax - (bx - ax) * k, z - az - (bz - az) * k)
      if (d < 0.33) w.cost[c] = Math.max(w.cost[c], d < 0.12 ? 39 : d < 0.19 ? 30 : d < 0.26 ? 16 : 8) // room for the shoulders
    }
  }

  // ── what hangs together: the largest part that can be walked without climbing
  const seen = new Int32Array(n), size: number[] = [0]
  for (let c = 0; c < n; c++) {
    if (seen[c] || !w.cost[c] || w.cost[c] >= OVER) continue
    const id = size.length, stack = [c]; seen[c] = id; size.push(0)
    while (stack.length) { const k = stack.pop()!; size[id]++; for (const d of [1, -1, nx, -nx]) { const q = k + d; if (q >= 0 && q < n && !seen[q] && w.cost[q] && w.cost[q] < OVER) { seen[q] = id; stack.push(q) } } }
  }
  const from = w.exit ? nearest(w, ...w.exit.inside, w.exit.room, false) : -1, big = from >= 0 && size[seen[from]] > 60 ? seen[from] : size.indexOf(Math.max(...size))
  for (let c = 0; c < n; c++) if (big > 0 && seen[c] === big) w.main[c] = 1

  addSpots(w, furniture)
  return w
}

/** The free cell nearest to a point: in the given room, and in the part of the flat that people can reach. */
export function nearest(w: World, x: number, z: number, room = -1, main = true, reach = 1.6): number {
  let best = -1, bd = reach
  const R = Math.ceil(reach / w.h), ci = Math.floor((x - w.x0) / w.h), cj = Math.floor((z - w.z0) / w.h)
  for (let j = Math.max(0, cj - R); j <= Math.min(w.nz - 1, cj + R); j++) for (let i = Math.max(0, ci - R); i <= Math.min(w.nx - 1, ci + R); i++) {
    const c = j * w.nx + i
    if (!w.cost[c] || w.cost[c] >= OVER || (main && !w.main[c]) || (room >= 0 && w.room[c] !== room)) continue
    const d = Math.hypot(w.x0 + (i + 0.5) * w.h - x, w.z0 + (j + 0.5) * w.h - z) + (w.cost[c] >= 16 ? 0.6 : w.cost[c] > FREE ? 0.08 : 0)
    if (d < bd) { bd = d; best = c }
  }
  return best
}

/** How far a point is from the leaf of a door that stands open by `open` (0..1). */
export function leafDist(d: LifeDoor, open: number, x: number, z: number) {
  if (!d.leaf) return 9
  let [[ax, az]] = d.leaf; const [, [tx, tz]] = d.leaf, len = Math.hypot(tx - ax, tz - az), ux = d.n[1], uz = -d.n[0], h = (ax - d.x) * ux + (az - d.z) * uz > 0 ? -1 : 1, a = (open * Math.PI) / 2
  const ex = Math.cos(a) * h * ux + (Math.sin(a) * (tx - ax)) / len, ez = Math.cos(a) * h * uz + (Math.sin(a) * (tz - az)) / len
  if (d.roto) { const c = (((ax + tx) / 2 - d.x) * ux + ((az + tz) / 2 - d.z) * uz) * (1 - Math.cos(a)); ax = d.x + ux * c - (ex * len) / 2; az = d.z + uz * c - (ez * len) / 2 } // its middle moves to the jamb while it turns
  const k = Math.max(0, Math.min(len, (x - ax) * ex + (z - az) * ez))
  return Math.hypot(x - ax - ex * k, z - az - ez * k)
}
/** How far a point is from everything the leaf sweeps over. */
export const sweepDist = (d: LifeDoor, x: number, z: number) => { let m = 9; for (let i = 0; i <= 8; i++) m = Math.min(m, leafDist(d, i / 8, x, z)); return m }

function addSpots(w: World, furniture: Furn[]) {
  const taken = new Set<string>() // chairs that belong to a table or a desk
  const roomOf = (q: Furn) => { const f = w.rooms.findIndex((r) => inPoly(q.x, q.z, r.poly)); return f >= 0 ? f : roomAt(w, q.x, q.z) }
  const add = (q: Furn, use: Use, lx: number, lz: number, y: number, face: number, pose: Pose, near: V, more: Partial<Spot> = {}) => {
    const room = roomOf(q), [x, z] = more.x !== undefined ? [more.x, more.z!] : at(q, lx, lz), [nx, nz] = at(q, ...near), c = room < 0 ? -1 : nearest(w, nx, nz, room)
    if (c < 0) { if (!w.blocked.includes(q.id)) w.blocked.push(q.id); return }
    const [ax, az] = cellPos(w, c)
    w.spots.push({ id: `${q.id}/${use}${w.spots.length}`, item: q.id, use, room, x, y, z, rot: q.rot + face, pose, ax, az, ...more })
  }
  /** Standing in front of something and facing it. */
  const front = (q: Furn, use: Use, lx = 0, gap = 0.24, pose: Pose = 'stand') => { const d = sizeOf(q).d / 2 + gap; add(q, use, lx, d, 0, Math.PI, pose, [lx, d]) }
  /** Seats around a table or at a desk, taken from the chairs next to it; they are pulled out so that a person fits. */
  const around = (t: Furn, use: Use) => {
    const s = sizeOf(t), cos = Math.cos(t.rot), sin = Math.sin(t.rot)
    let n = 0
    for (const c of furniture) {
      if (!CHAIRS.has(c.type) || taken.has(c.id)) continue
      const dx = c.x - t.x, dz = c.z - t.z, lx = dx * cos - dz * sin, lz = dx * sin + dz * cos
      if (Math.max(Math.abs(lx) - s.w / 2, Math.abs(lz) - s.d / 2) > 0.65) continue
      taken.add(c.id); n++
      const alongZ = use === 'desk' || Math.abs(lz) / s.d >= Math.abs(lx) / s.w, sg = Math.sign(use === 'desk' ? 1 : alongZ ? lz : lx) || 1
      let out = 0.13, px = c.x, pz = c.z
      for (; out > -0.3; out -= 0.05) { const p: V = alongZ ? [lx, sg * (s.d / 2 + out)] : [sg * (s.w / 2 + out), lz]; [px, pz] = at(t, ...p); const k = cellAt(w, px, pz); if (k >= 0 && w.cost[k]) break }
      const rot = t.rot + (alongZ ? (sg > 0 ? Math.PI : 0) : (-sg * Math.PI) / 2), S = sizeOf(c), y = (SEATS[c.type] ?? 0.47) * (S.h / (c.type === 'officeChair' ? 1.12 : c.type === 'gamingChair' ? 1.3 : 0.9)) + (c.style === 'stool' ? 0.23 : 0)
      const near: V = alongZ ? [lx + 0.35, sg * (s.d / 2 + 0.4)] : [sg * (s.w / 2 + 0.4), lz + 0.35]
      add(t, use, 0, 0, y, rot - t.rot, 'sit', near, { x: px, z: pz, chair: { id: c.id, x: px, z: pz } })
    }
    return n
  }
  for (const q of furniture) if (DESKS.has(q.type) && !around(q, 'desk')) add(q, 'desk', 0, sizeOf(q).d / 2 + 0.16, 0.46, Math.PI, 'sit', [0.3, sizeOf(q).d / 2 + 0.4], { stool: true })
  for (const q of furniture) if (TABLES.has(q.type)) around(q, 'table')

  for (const q of furniture) {
    const { w: W, d, h } = sizeOf(q), room = roomOf(q)
    if (room < 0) continue
    switch (q.type) {
      case 'sofa': { const n = Math.max(1, Math.round((W - 0.4) / 0.62)); for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * (W - 0.4); add(q, 'seat', x, 0.06, (0.43 * h) / 0.85, 0, 'sit', [x, d / 2 + 0.24]) } break }
      case 'lSofa': { const g = q.style === 'left' ? -1 : 1; for (const x of [-0.7, 0]) add(q, 'seat', (g * x * W) / 2.5, (-0.3 * d) / 1.7, (0.43 * h) / 0.85, 0, 'sit', [(g * x * W) / 2.5, 0.35]); break }
      case 'chair': case 'officeChair': case 'gamingChair': case 'armchair': case 'ottoman': case 'loungeChair': case 'beanBag': if (!taken.has(q.id)) add(q, 'seat', 0, 0.04, SEATS[q.type]!, 0, 'sit', [0, d / 2 + 0.25]); break // a chair at a table belongs to the table
      case 'bench': for (let i = 0, n = Math.max(1, Math.floor(W / 0.55)); i < n; i++) { const x = ((i + 0.5) / n - 0.5) * W; add(q, 'seat', x, 0, 0.45, 0, 'sit', [x, d / 2 + 0.25]) } break
      case 'bistroSet': for (const s of [-1, 1]) add(q, 'table', (s * 0.52 * W) / 1.4, 0, 0.46, (-s * Math.PI) / 2, 'sit', [(s * 0.52 * W) / 1.4, d / 2 + 0.25]); break
      case 'bed': { const y = q.style === 'platform' ? 0.4 : 0.5, two = W >= 1.35; for (const s of two ? [-1, 1] : [0]) { add(q, 'bed', (s * W) / 4, 0, y, 0, 'lie', [s ? s * (W / 2 + 0.26) : W / 2 + 0.26, 0]) } break }
      case 'bunkBed': for (const y of [0.42, 1.29]) add(q, 'bed', 0, 0, y, 0, 'lie', [W / 2 + 0.26, 0.6], { small: W < 0.85 }); break
      case 'kitchen': { const n = Math.max(1, Math.min(3, Math.floor(W / 0.9))); for (let i = 0; i < n; i++) front(q, 'cook', ((i + 0.5) / n - 0.5) * (W - 0.3)); break }
      case 'kitchenIsland': front(q, 'cook', 0); break
      case 'fridge': front(q, 'fridge', 0, 0.32); break
      case 'wc': add(q, 'wc', 0, 0.1, 0.43, 0, 'sit', [0, d / 2 + 0.25]); break
      case 'shower': add(q, 'shower', 0, 0, 0.06, 0, 'stand', [0, d / 2 + 0.25]); break
      case 'bathtub': add(q, 'tub', -0.32 * W, 0, 0.14, Math.PI / 2, 'bath', [0, d / 2 + 0.25]); break
      case 'vanity': front(q, 'basin', 0); break
      case 'washer': case 'dryer': case 'washerDryer': front(q, 'washer', 0, 0.3, 'crouch'); break
      case 'wardrobe': case 'dresser': case 'clothesRack': case 'closetShelves': case 'closetRail': front(q, 'clothes', 0, 0.3); break
      case 'mirror': case 'floorMirror': case 'dressingTable': front(q, 'mirror', 0, 0.45); break
      case 'girlVanity': add(q, 'mirror', 0, 0.26, 0.45, Math.PI, 'sit', [0, d / 2 + 0.25], { small: true }); break
      case 'bookcase': case 'cubeShelf': front(q, 'books', 0, 0.3); break
      case 'treadmill': if (q.style !== 'folded') add(q, 'run', 0, 0.08, 0.13, Math.PI, 'run', [0, d / 2 + 0.25]); break
      case 'exerciseBike': add(q, 'cycle', 0, -0.25, 0.94, 0, 'cycle', [W / 2 + 0.25, -0.2]); break
      case 'yogaMat': if (q.style !== 'rolled') add(q, 'yoga', 0, 0, 0.02, 0, 'yoga', [0, 0]); break
      case 'piano': add(q, 'piano', 0, d / 2 + 0.22, 0.46, Math.PI, 'sit', [0.4, d / 2 + 0.35], { stool: true }); break
      case 'simCockpit': add(q, 'cockpit', 0.1, -0.3, 0.25, 0, 'drive', [W / 2 + 0.3, 0]); break
      case 'plant': case 'floorVase': if (h > 0.5) front(q, 'plant', 0, 0.3); break
      case 'speaker': front(q, 'music', 0, 1); break
      case 'toyBox': front(q, 'toys', 0, 0.45, 'floor'); break
      case 'rug': if (W > 1 && d > 1) add(q, 'toys', 0.2, 0.2, 0.02, 0.6, 'floor', [0.2, 0.2]); break
      case 'petBed': add(q, 'petBed', 0, 0, 0.08, 0, 'lie', [0, 0]); break
      case 'catTree': add(q, 'cat', 0, 0, h, 0, 'lie', [0, d / 2 + 0.2]); break
    }
    if (q.type === 'tv' || q.type === 'tvUnit' || (q.type === 'projectorScreen' && !q.style?.endsWith('Closed'))) w.tvs.push({ id: q.id, x: q.x, z: q.z, room })
  }
  // fresh air: a place on every loggia, facing away from the flat
  const all = w.rooms.flatMap((r) => r.cells), cx = all.reduce((s, c) => s + cellPos(w, c)[0], 0) / (all.length || 1), cz = all.reduce((s, c) => s + cellPos(w, c)[1], 0) / (all.length || 1)
  w.rooms.forEach((r, i) => {
    if (!r.loggia) return
    const free = r.cells.filter((c) => w.main[c]).map((c) => cellPos(w, c)).sort((a, b) => Math.hypot(b[0] - cx, b[1] - cz) - Math.hypot(a[0] - cx, a[1] - cz)), far = free[Math.floor(free.length * 0.1)]
    if (far) w.spots.push({ id: 'air/' + r.id, item: null, use: 'air', room: i, x: far[0], y: 0, z: far[1], rot: Math.atan2(far[0] - cx, far[1] - cz), pose: 'stand', ax: far[0], az: far[1] })
  })
}

/** Shortest walk between two points, as the corners of a line. Furniture is crossed only when there is no other way. */
export function findPath(w: World, from: V, to: V): V[] | null {
  const open = (p: V) => { const c = cellAt(w, ...p); if (c >= 0 && w.cost[c]) return c; for (const r of [0.4, 1.2, 3]) { const q = nearest(w, p[0], p[1], -1, false, r); if (q >= 0) return q } return -1 }
  const a = open(from), b = open(to)
  if (a < 0 || b < 0) return null
  const { nx, nz, cost } = w, n = nx * nz, g = new Float32Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), heap: number[] = [], key: number[] = [], bi = b % nx, bj = Math.floor(b / nx)
  const push = (c: number, k: number) => { let i = heap.length; heap.push(c); key.push(k); while (i) { const p = (i - 1) >> 1; if (key[p] <= k) break; heap[i] = heap[p]; key[i] = key[p]; i = p } heap[i] = c; key[i] = k }
  const pop = () => { const top = heap[0], c = heap.pop()!, k = key.pop()!, L = heap.length; if (L) { let i = 0; for (;;) { let q = 2 * i + 1; if (q >= L) break; if (q + 1 < L && key[q + 1] < key[q]) q++; if (key[q] >= k) break; heap[i] = heap[q]; key[i] = key[q]; i = q } heap[i] = c; key[i] = k } return top }
  g[a] = 0; push(a, 0)
  const done = new Uint8Array(n)
  while (heap.length) {
    const c = pop()
    if (done[c]) continue
    if (c === b) break
    done[c] = 1
    const i = c % nx, j = Math.floor(c / nx)
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if ((!di && !dj) || i + di < 0 || i + di >= nx || j + dj < 0 || j + dj >= nz) continue
      const q = c + di + dj * nx
      if (!cost[q] || done[q] || (di && dj && (!cost[c + di] || !cost[c + dj * nx]))) continue // no cutting of wall corners
      const v = g[c] + (di && dj ? 1.414 : 1) * cost[q]
      if (v < g[q]) { g[q] = v; prev[q] = c; push(q, v + Math.hypot(i + di - bi, j + dj - bj)) }
    }
  }
  if (g[b] === Infinity) return null
  const cells: number[] = []
  for (let c = b; c >= 0; c = prev[c]) cells.push(c)
  cells.reverse()
  // straighten: skip corners while the straight line is not worse than the way found
  const line = (p: number, q: number, max: number) => { const A = cellPos(w, p), B = cellPos(w, q), k = Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 0.05); for (let i = 1; i < k; i++) { const v = cost[cellAt(w, A[0] + ((B[0] - A[0]) * i) / k, A[1] + ((B[1] - A[1]) * i) / k)]; if (!v || v > max) return false } return true }
  const out: V[] = [from]
  for (let i = 0; i < cells.length - 1;) {
    let j = i + 1, max = Math.max(cost[cells[i]], cost[cells[j]])
    for (let k = j + 1; k < cells.length && k < i + 90; k++) { max = Math.max(max, cost[cells[k]]); if (line(cells[i], cells[k], max)) j = k }
    out.push(cellPos(w, cells[j])); i = j
  }
  out.push(to)
  return out
}
