// Export of the active flat for the Blender renderer (app/blender/render_flat.py). Units: metres, three.js axes
// (x = east, y = up, z = south). Walls, rooms, openings and lights come from the data; furniture comes from the
// live 3D scene, so every piece has exactly the size, colour, style and position the user sees.
import * as THREE from 'three'
import { rooms, insetRoom, openingsOf, doorSwing, flat, m, PX_PER_M, CEILING } from '../plan'
import { useStore } from '../store'
import { CATALOG, sizeOf } from '../catalog'
import { defaultFloor, wallFinish } from '../materials'
import { defaultKind, inRoom } from '../autofurnish'
import { doorKey } from '../wiring'
import { wallBoxes, wallSides } from './wallGeom'
import { sceneRef } from './sceneRef'
import script from '../../blender/render_flat.py?raw'

export type Lighting = 'day' | 'sunset' | 'night'
export type RenderOptions = {
  rooms: string[]
  angles: number
  width: number
  height: number
  samples: number
  lighting: Lighting
  lamps: 'auto' | 'on' | 'off'
  overview: boolean
  outDir: string
}

type Mat = { c: string; r: number; m: number; a: number; e?: string; ei?: number }
type Part = { k: string; p: unknown; t: number[]; mat: Mat; r0?: number }

const r4 = (v: number) => Math.round(v * 1e4) / 1e4

function matOf(x: THREE.Material): Mat {
  const s = x as THREE.MeshPhysicalMaterial
  const glass = (s.transmission ?? 0) > 0.5
  const out: Mat = { c: '#' + s.color.getHexString(), r: r4(s.roughness ?? 0.6), m: r4(s.metalness ?? 0), a: r4(glass ? Math.min(s.opacity, 0.3) : s.opacity) }
  if (s.emissive && s.emissive.getHex() !== 0 && s.emissiveIntensity > 0) { out.e = '#' + s.emissive.getHexString(); out.ei = r4(s.emissiveIntensity) }
  return out
}

function shapeOf(mesh: THREE.Mesh): { k: string; p: unknown; r0?: number } {
  const prim = mesh.userData.prim as { k: string; s: number[]; r: number; rough: number } | undefined
  if (prim) return { k: 'box', p: { s: prim.s, r: r4(prim.r) }, r0: prim.rough }
  const g = mesh.geometry
  const q = (g as unknown as { parameters?: Record<string, number> }).parameters ?? {}
  switch (g.type) {
    case 'BoxGeometry': return { k: 'box', p: { s: [q.width, q.height, q.depth], r: 0 } }
    case 'CylinderGeometry': return { k: 'cyl', p: { rt: q.radiusTop, rb: q.radiusBottom, h: q.height, open: !!q.openEnded } }
    case 'SphereGeometry': return { k: 'sphere', p: { r: q.radius, th0: q.thetaStart ?? 0, th: q.thetaLength ?? Math.PI } }
    case 'TorusGeometry': return { k: 'torus', p: { r: q.radius, tube: q.tube } }
    case 'LatheGeometry': return { k: 'lathe', p: { pts: (q.points as unknown as THREE.Vector2[]).map((v) => [r4(v.x), r4(v.y)]) } }
    default: {
      const pos = g.getAttribute('position')
      const idx = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i)
      return { k: 'mesh', p: { v: Array.from(pos.array, r4), i: idx } }
    }
  }
}

/** The visible meshes of every furniture item, keyed by item id, in world coordinates. */
function furnitureParts(scene: THREE.Scene) {
  scene.updateMatrixWorld(true)
  const out = new Map<string, Part[]>()
  scene.traverse((o) => {
    const id = o.userData.furnId as string | undefined
    if (!id) return
    const parts: Part[] = []
    // the item is drawn as merged meshes; its separate parts are kept next to them in a hidden group (see Baked in modelKit.tsx)
    const visit = (c: THREE.Object3D) => {
      if (c.userData.baked || (!c.visible && (c as THREE.Mesh).isMesh)) return
      const mesh = c as THREE.Mesh
      if (mesh.isMesh && !(c as { isLine2?: boolean }).isLine2) {
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
        if (mat.visible) parts.push({ ...shapeOf(mesh), t: mesh.matrixWorld.elements.map(r4), mat: (mesh.userData.look as Mat | undefined) ?? matOf(mat) })
      }
      c.children.forEach(visit)
    }
    o.children.forEach(visit) // not `o` itself: the cutaway view may have hidden it with its wall
    out.set(id, parts)
  })
  return out
}

/** Everything the renderer needs, as plain JSON. Throws when the 3D view is not ready. */
export function buildRenderData(options: RenderOptions) {
  const s = useStore.getState()
  const scene = sceneRef.current
  if (!scene) throw new Error('The 3D view is not ready yet.')
  const parts = furnitureParts(scene)
  const missing = s.furniture.filter((f) => !parts.get(f.id)?.length)
  if (missing.length) throw new Error('The 3D models are still loading, try again in a moment.')

  const nodes = s.nodes
  const walls = [...flat.walls, ...s.customWalls]
  const sides = wallSides(walls, nodes)
  const colorOf = (room: string | null) => { const st = s.roomStyle[room ?? 'outside'], fin = wallFinish(st?.finish); return st?.wall ?? (fin.tint === '#ffffff' ? fin.swatch : fin.tint) } // plain colour of the covering

  const roomList = rooms.map((r) => ({
    id: r.id, name: r.name, kind: s.roomKinds[r.id] ?? defaultKind(r), skip: !!r.skip,
    floor: s.roomStyle[r.id]?.floor ?? defaultFloor(r.floor),
    wallColor: colorOf(r.id),
    polygon: insetRoom(r, nodes).map(([x, y]) => [r4(m(x)), r4(m(y))]),
  }))

  const boxes = walls.flatMap((w) => wallBoxes(w, nodes).map((b) => ({ ...b, colA: colorOf(sides[w.id]?.[0] ?? null), colB: colorOf(sides[w.id]?.[1] ?? null) })))

  const openings = walls.flatMap((w) => {
    const A = nodes[w.a], B = nodes[w.b], L = Math.hypot(B[0] - A[0], B[1] - A[1])
    if (L < 1) return []
    const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L
    return openingsOf(w, nodes).map((o) => {
      const key = doorKey(w.id, o.i ?? 0), cfg = s.doorState[key], mid = (o.from + o.to) / 2
      return {
        kind: o.kind, wall: w.id, cx: r4(m(A[0] + ux * mid)), cz: r4(m(A[1] + uy * mid)), ang: r4(Math.atan2(uy, ux)),
        width: r4(m(o.to - o.from)), sill: o.sill, top: o.top, thick: r4(m(w.thick)),
        state: cfg?.state ?? (w.thick / PX_PER_M >= 0.21 ? 0 : 1), hinge: cfg?.hinge ?? 'a',
        swing: doorSwing(w, o, nodes, s.doorState), slide: !!cfg?.slide, roto: !!cfg?.roto, glass: !!o.glass, rail: !!o.rail,
      }
    })
  })

  const wallById = new Map(walls.map((w) => [w.id, w]))
  const switches = s.switches.flatMap((sw) => {
    const w = wallById.get(sw.wall)
    if (!w) return []
    const A = nodes[w.a], B = nodes[w.b], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1
    const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, nx = -uy * sw.side, nz = ux * sw.side, off = w.thick / PX_PER_M / 2 + 0.008
    return [{ x: r4(m(A[0] + ux * sw.s) + nx * off), y: sw.y, z: r4(m(A[1] + uy * sw.s) + nz * off), rot: r4(Math.atan2(nx, nz)) }]
  })

  const furniture = s.furniture.map((f) => {
    const size = sizeOf(f)
    return {
      id: f.id, type: f.type, label: CATALOG[f.type].label, style: f.style ?? null, finish: f.finish ?? null, color: f.color ?? CATALOG[f.type].color,
      x: r4(f.x), y: f.y ?? 0, z: r4(f.z), rot: r4(f.rot), w: size.w, d: size.d, h: size.h, low: !!f.low,
      room: rooms.find((r) => inRoom(f, r.id, nodes))?.id ?? null,
      parts: parts.get(f.id)!,
    }
  })

  return {
    version: 1, name: flat.name, ceiling: CEILING, rooms: roomList, wallBoxes: boxes, openings,
    lights: s.lights.map((l) => ({ ...l })), switches, furniture, options,
  }
}

const EMBED = 'EMBEDDED = None  # __EMBED__'
const toBase64 = (text: string) => {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** One self-contained Python file (scene + renderer): `blender -b -P flat-render.py`. */
export function renderFile(data: ReturnType<typeof buildRenderData>) {
  return script.replace(EMBED, () => `EMBEDDED = '${toBase64(JSON.stringify(data))}'`)
}
