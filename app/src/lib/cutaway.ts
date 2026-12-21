// Walls that stand between the camera and the rooms go down to a low kerb, together with everything that hangs on them
// (windows, doors, shelves, curtains, switches). App.tsx runs updateCutaway() every frame; the parts register themselves here.
import * as THREE from 'three'
import { m, PX_PER_M, initialNodes, type Wall, type Pt } from '../plan'
import { isWallMounted, sizeOf, type Furn, type FType } from '../catalog'
import { wallSides } from './wallGeom'

export type WallsView = 'full' | 'cut' | 'down'
const KERB = 0.045 // share of the wall height that stays

type Part = { o: THREE.Object3D; wall: string | null; kind: 'wall' | 'on' }
const parts = new Set<Part>()
const amount = new Map<string, number>() // 0 = full wall, 1 = down
const want = new Map<string, boolean>()
let solid = false // sun simulation: a lowered wall and what hangs on it are out of sight but still stop the sun
export function setShadowsStay(on: boolean) { if (on !== solid) { solid = on; parts.forEach(apply) } }

/** Out of sight, but its shadow stays: nothing is written to the picture, the shadow map still sees it. */
function ghost(o: THREE.Object3D, on: boolean) {
  o.userData.cut = on
  o.traverse((c) => {
    const mt = (c as THREE.Mesh).material
    for (const x of mt ? (Array.isArray(mt) ? mt : [mt]) : []) {
      if (x.userData.dw === undefined) x.userData.dw = x.depthWrite
      x.colorWrite = !on; x.depthWrite = on ? false : x.userData.dw
    }
  })
}

/** Ref callback: `kind` 'wall' shrinks to the kerb, 'on' disappears with the wall it hangs on. */
export function attach(wall: string | null, kind: Part['kind']) {
  return (o: THREE.Object3D | null) => {
    if (!o) return
    const p = { o, wall, kind }
    parts.add(p); apply(p)
    return () => { parts.delete(p); o.visible = true; o.scale.y = 1; if (o.userData.cut) ghost(o, false) }
  }
}
function apply(p: Part) {
  const a = p.wall ? amount.get(p.wall) ?? 0 : 0
  if (p.kind === 'wall') p.o.scale.y = 1 - a * (1 - KERB)
  else { const off = a >= 0.35; p.o.visible = !off || solid; if (p.o.userData.cut !== undefined || (off && solid)) ghost(p.o, off && solid) }
}

/** False for things hidden by the cutaway: a ray still hits them, but they must not answer. */
export function shown(o: THREE.Object3D | null) {
  for (; o; o = o.parent) if ((!o.visible && !o.userData.parts) || o.userData.cut) return false
  return true
}

const STANDING = new Set<FType>(['flowers', 'tableLamp', 'decor', 'pendantLight', 'projector']) // "wall mounted" only in the sense that their height can be set
type Geo = { id: string; mx: number; mz: number; nx: number; nz: number; ax: number; az: number; ux: number; uz: number; L: number; t: number; a: string | null; b: string | null }
let geo: Geo[] = [], centre = [0, 0]

export function setCutawayWalls(walls: Wall[], nodes: Record<string, Pt>) {
  const sides = wallSides(walls, nodes)
  geo = walls.flatMap((w) => {
    const A = nodes[w.a], B = nodes[w.b], l = A && B ? Math.hypot(B[0] - A[0], B[1] - A[1]) : 0
    if (l < 1) return []
    const ux = (B[0] - A[0]) / l, uz = (B[1] - A[1]) / l
    return [{ id: w.id, mx: m((A[0] + B[0]) / 2), mz: m((A[1] + B[1]) / 2), nx: -uz, nz: ux, ax: m(A[0]), az: m(A[1]), ux, uz, L: l / PX_PER_M, t: m(w.thick), a: sides[w.id]?.[0] ?? null, b: sides[w.id]?.[1] ?? null }]
  })
  const p = Object.values(initialNodes)
  centre = [m(p.reduce((s, q) => s + q[0], 0) / (p.length || 1)), m(p.reduce((s, q) => s + q[1], 0) / (p.length || 1))]
}

/** The wall a point is on (within `reach` metres of its face) and the distance to that face. */
function nearWall(x: number, z: number, reach: number): { id: string | null; d: number } {
  let best: string | null = null, bd = reach
  for (const w of geo) {
    const s = (x - w.ax) * w.ux + (z - w.az) * w.uz
    if (s < -0.05 || s > w.L + 0.05) continue
    const d = Math.abs((x - w.ax) * w.nx + (z - w.az) * w.nz) - w.t / 2
    if (d < bd) { bd = d; best = w.id }
  }
  return { id: best, d: bd }
}
export const wallAt = (x: number, z: number, reach: number) => nearWall(x, z, reach).id
const back = (q: Furn, rot = q.rot) => { const d = sizeOf(q).d / 2; return nearWall(q.x - Math.sin(rot) * d, q.z - Math.cos(rot) * d, 0.2) }
/** The wall behind the back of an item. */
export const wallBehind = (q: Furn) => back(q).id
/** The wall a shelf, TV, curtain … hangs on. */
export const wallOfItem = (q: Furn) => (isWallMounted(q.type) && !STANDING.has(q.type) ? back(q).id ?? back(q, q.rot + Math.PI).id : null)
const FLAT = new Set<FType>(['tv', 'painting', 'mirror', 'gallery', 'wallClock', 'bathCabinet'])
/** A picture or screen placed with its face to the wall (its outline is the same both ways) is drawn the other way round. */
export const facesWall = (q: Furn) => FLAT.has(q.type) && back(q, q.rot + Math.PI).d < back(q).d - 0.01

/** Moves the walls towards where they should be. Returns true while something is still moving. */
export function updateCutaway(view: WallsView, cam: THREE.Vector3, dt: number): boolean {
  let moving = false
  for (const w of geo) {
    let down = view === 'down'
    if (view === 'cut') {
      const dx = cam.x - w.mx, dz = cam.z - w.mz, s = dx * w.nx + dz * w.nz
      const near = s > 0 ? w.a : w.b, far = s > 0 ? w.b : w.a
      const outer = !near && (!!far || dx * (w.mx - centre[0]) + dz * (w.mz - centre[1]) > 0)
      down = outer && Math.abs(s) > (want.get(w.id) ? 0.2 : 0.6) // a little slack, so that a wall does not flicker at the turning point
    }
    want.set(w.id, down)
    const a = amount.get(w.id) ?? 0, to = down ? 1 : 0
    if (a === to) continue
    const n = Math.abs(to - a) < 0.01 ? to : a + (to - a) * Math.min(1, dt * 9)
    amount.set(w.id, n); moving = true
  }
  if (moving) parts.forEach(apply)
  return moving
}
