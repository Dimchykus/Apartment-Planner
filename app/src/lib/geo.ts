// Shapes for the furniture models that three.js does not have: soft cushions, pillows, draped cloth, lofted ceramics, leaves.
// Every function is pure and cached by its arguments, so the same cushion in ten chairs is one geometry.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeVertices, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { isTouch } from '../ui/uiStore'

type V3 = [number, number, number]
const cache = new Map<string, THREE.BufferGeometry>()
function cached(key: string, make: () => THREE.BufferGeometry) {
  let g = cache.get(key)
  if (!g) {
    if (cache.size > 1200) cache.clear() // resizing by hand makes many one-off sizes
    g = make(); cache.set(key, g)
  }
  return g
}
const f3 = (a: number[]) => a.map((v) => v.toFixed(4)).join()
export const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }

export const roundedBox = (s: V3, r: number) => cached('rb' + f3([...s, r]), () => {
  const rr = Math.min(r, Math.min(...s) / 2.01)
  return rr < 0.002 ? new THREE.BoxGeometry(...s) : new RoundedBoxGeometry(...s, rr > 0.03 ? 3 : 2, rr)
})

export type Soft = {
  puff?: V3        // how far each pair of faces bulges out in its middle
  bend?: number    // z moves by bend·(x/half)²: a curved back rest
  wrinkle?: number // small uneven waves
  seed?: number
}
/** Upholstery: a box with round edges whose faces bulge like filled cushions. */
export const softBox = (s: V3, r: number, o: Soft = {}) => cached('sb' + f3([...s, r, ...(o.puff ?? []), o.bend ?? 0, o.wrinkle ?? 0, o.seed ?? 0]), () => {
  const h = s.map((v) => v / 2), R = Math.min(r, Math.min(...h) * 0.98)
  const corner = isTouch ? 2 : 3, mid = isTouch ? 3 : 6
  const axis = h.map((a) => {
    const out: number[] = []
    for (let i = 0; i < corner; i++) out.push(-a + R * (1 - Math.tan((1 - i / corner) * (Math.PI / 4))))
    for (let i = 0; i <= mid; i++) out.push(-(a - R) + (2 * (a - R) * i) / mid)
    for (let i = corner - 1; i >= 0; i--) out.push(a - R * (1 - Math.tan((1 - i / corner) * (Math.PI / 4))))
    return out
  })
  const n = axis[0].length, pos: number[] = [], idx: number[] = []
  for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) {
    const b = (a + 1) % 3, c = (a + 2) % 3, base = pos.length / 3
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const p = [0, 0, 0]
      p[a] = sg * h[a]; p[b] = axis[b][i]; p[c] = axis[c][j]
      pos.push(p[0], p[1], p[2])
      if (i < n - 1 && j < n - 1) {
        const q = base + i * n + j
        if (sg > 0) idx.push(q, q + n, q + n + 1, q, q + n + 1, q + 1); else idx.push(q, q + n + 1, q + n, q, q + 1, q + n + 1)
      }
    }
  }
  const [px, py, pz] = o.puff ?? [0, 0, 0], sd = o.seed ?? 0, w = o.wrinkle ?? 0
  const f = (t: number) => Math.max(0, 1 - t * t)
  for (let i = 0; i < pos.length; i += 3) {
    const p = [pos[i], pos[i + 1], pos[i + 2]]
    const inner = p.map((v, k) => Math.max(-(h[k] - R), Math.min(h[k] - R, v)))
    const d = p.map((v, k) => v - inner[k]), L = Math.hypot(...d) || 1
    const q = inner.map((v, k) => v + (d[k] / L) * R)
    const t = q.map((v, k) => v / h[k])
    const wave = w ? w * (Math.sin(q[0] * 23 + sd) * Math.cos(q[2] * 19 + sd * 2) + 0.6 * Math.sin(q[0] * 41 + q[1] * 37 + sd * 3)) : 0
    const x = q[0] + t[0] * px * f(t[1]) * f(t[2])
    const y = q[1] + t[1] * (py + wave) * f(t[0]) * f(t[2])
    const z = q[2] + t[2] * (pz + wave) * f(t[0]) * f(t[1]) + (o.bend ?? 0) * t[0] * t[0]
    pos[i] = x; pos[i + 1] = y; pos[i + 2] = z
  }
  return smooth(pos, idx)
})

/** Shared vertices and smooth normals. */
function smooth(pos: number[], idx: number[]) {
  let g: THREE.BufferGeometry = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx)
  g = mergeVertices(g, 1e-5)
  g.computeVertexNormals()
  return g
}

/** A filled pillow lying flat: thin pointed corners, thick middle. */
export const pillow = (w: number, t: number, d: number, seed = 1) => cached('pl' + f3([w, t, d, seed]), () => {
  const n = isTouch ? 10 : 18, pos: number[] = [], idx: number[] = []
  for (const sg of [1, -1]) {
    const base = pos.length / 3
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const u = Math.sin(((i / n) * 2 - 1) * (Math.PI / 2)), v = Math.sin(((j / n) * 2 - 1) * (Math.PI / 2))
      const e = Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), 0.42)
      const pinch = 1 - 0.07 * (1 - v * v) * u * u, pinch2 = 1 - 0.07 * (1 - u * u) * v * v
      const crease = 1 + 0.07 * Math.sin(u * 9 + seed * 3) * Math.cos(v * 7 + seed) * (1 - e * 0.5)
      pos.push((u * w * pinch) / 2, (sg * e * t * crease) / 2, (v * d * pinch2) / 2)
      if (i < n && j < n) { const q = base + i * (n + 1) + j; if (sg > 0) idx.push(q, q + 1, q + n + 2, q, q + n + 2, q + n + 1); else idx.push(q, q + n + 2, q + 1, q, q + n + 1, q + n + 2) }
    }
  }
  return smooth(pos, idx)
})

/** Cloth lying on a box w × d and hanging `drop` metres over the chosen sides, with folds where it hangs. Top at y = 0. */
export const drape = (w: number, d: number, drop: number, o: { seed?: number; sides?: [boolean, boolean, boolean, boolean] /* -x +x -z +z */; folds?: number; thick?: number } = {}) => cached('dr' + f3([w, d, drop, o.seed ?? 0, o.folds ?? 1, o.thick ?? 0.02]) + (o.sides ?? []).join(), () => {
  const [l, r, b, f] = o.sides ?? [true, true, false, true], sd = o.seed ?? 1, k = o.folds ?? 1, th = o.thick ?? 0.02
  const nx = isTouch ? 26 : 52, nz = isTouch ? 26 : 52, pos: number[] = [], idx: number[] = []
  const x0 = -w / 2 - (l ? drop : 0), x1 = w / 2 + (r ? drop : 0), z0 = -d / 2 - (b ? drop : 0), z1 = d / 2 + (f ? drop : 0)
  const R = 0.035
  const fall = (over: number) => { // arc length beyond the edge -> [out, down]
    if (over <= 0) return [0, 0]
    const q = (Math.PI / 2) * R
    if (over < q) { const a = over / R; return [R * Math.sin(a), R * (1 - Math.cos(a))] }
    return [R, R + over - q]
  }
  for (const sg of [0, 1]) {
    const base = pos.length / 3
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const a = x0 + ((x1 - x0) * i) / nx, c = z0 + ((z1 - z0) * j) / nz
      const ox = Math.abs(a) - w / 2, oz = Math.abs(c) - d / 2
      const [hx, dx] = fall(ox), [hz, dz] = fall(oz)
      const down = Math.max(dx, dz), hang = Math.min(1, down / Math.max(0.05, drop))
      const wave = k * hang * (0.018 * Math.sin(c * 17 + sd) + 0.012 * Math.sin(c * 31 + sd * 2.1)), wave2 = k * hang * (0.018 * Math.sin(a * 16 + sd * 1.7) + 0.012 * Math.sin(a * 29 + sd))
      const soft = (1 - hang) * 0.007 * k * (Math.sin(a * 8 + c * 5 + sd) + Math.sin(a * 5 - c * 11 + sd * 2) + 0.7 * Math.sin(a * 19 + c * 3 + sd))
      const t = sg * th
      const x = Math.sign(a) * (Math.min(Math.abs(a), w / 2) + (ox > 0 ? hx + wave - t * (hx / R) : 0))
      const z = Math.sign(c) * (Math.min(Math.abs(c), d / 2) + (oz > 0 ? hz + wave2 - t * (hz / R) : 0))
      pos.push(x, -down + soft - t * (1 - Math.min(1, down / R)), z)
      if (i < nx && j < nz) { const q = base + i * (nz + 1) + j; if (!sg) idx.push(q, q + 1, q + nz + 2, q, q + nz + 2, q + nz + 1); else idx.push(q, q + nz + 2, q + 1, q, q + nz + 1, q + nz + 2) }
    }
  }
  // close the hem between the upper and the lower sheet
  const N = (nx + 1) * (nz + 1), at = (i: number, j: number) => i * (nz + 1) + j
  const hem = (p: number, q: number) => idx.push(p, q, q + N, p, q + N, p + N)
  for (let j = 0; j < nz; j++) { hem(at(0, j + 1), at(0, j)); hem(at(nx, j), at(nx, j + 1)) }
  for (let i = 0; i < nx; i++) { hem(at(i, 0), at(i + 1, 0)); hem(at(i + 1, nz), at(i, nz)) }
  return smooth(pos, idx)
})

export type Ring = { y: number; x: number; z: number; e?: number /* 2 = ellipse, 6 = nearly a rectangle */; cz?: number; cx?: number }
/** Skin over a stack of rounded outlines: bathtubs, basins, toilets, seats. List rings from the outside bottom over the rim to the inside bottom. */
export const loft = (rings: Ring[], seg = isTouch ? 28 : 48, caps = true) => cached('lf' + seg + caps + rings.map((r) => f3([r.y, r.x, r.z, r.e ?? 2, r.cz ?? 0, r.cx ?? 0])).join('|'), () => {
  const pos: number[] = [], idx: number[] = []
  for (const r of rings) for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), p = 2 / (r.e ?? 2)
    pos.push((r.cx ?? 0) + Math.sign(c) * Math.pow(Math.abs(c), p) * r.x, r.y, (r.cz ?? 0) + Math.sign(s) * Math.pow(Math.abs(s), p) * r.z)
  }
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < seg; i++) {
    const a = k * seg + i, b = k * seg + ((i + 1) % seg), c = a + seg, d = b + seg
    idx.push(a, c, d, a, d, b)
  }
  if (caps) {
    const first = rings[0], last = rings[rings.length - 1], c0 = pos.length / 3
    pos.push(first.cx ?? 0, first.y, first.cz ?? 0, last.cx ?? 0, last.y, last.cz ?? 0)
    const top = (rings.length - 1) * seg
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; idx.push(c0, i, j, c0 + 1, top + j, top + i) }
  }
  const g = smooth(pos, idx)
  return g
})

/** Smooth pipe through points: taps, handles, frames, cables. */
export const tube = (pts: V3[], r: number, seg = 8, curve = true) => cached('tb' + r + seg + curve + pts.map(f3).join('|'), () => {
  const v = pts.map((p) => new THREE.Vector3(...p))
  if (curve) return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v, false, 'catmullrom', 0.15), Math.max(8, v.length * 7), r, seg)
  const path = new THREE.CurvePath<THREE.Vector3>()
  for (let i = 0; i < v.length - 1; i++) path.add(new THREE.LineCurve3(v[i], v[i + 1]))
  return new THREE.TubeGeometry(path, (v.length - 1) * 2, r, seg)
})

/** Hanging cloth gathered into waves. Width w, height h, hangs from y = h down to 0. */
export const curtain = (w: number, h: number, waves: number, depth: number, seed = 1) => cached('cu' + f3([w, h, waves, depth, seed]), () => {
  const nx = Math.round(waves * (isTouch ? 8 : 14)), ny = 8, pos: number[] = [], idx: number[] = []
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    const u = i / nx, v = j / ny, a = u * waves * Math.PI * 2
    const amp = depth * (0.55 + 0.45 * (1 - v)) * (1 + 0.25 * Math.sin(u * 13 + seed))
    pos.push(-w / 2 + u * w + 0.25 * (w / waves) * Math.sin(a * 2) * 0.35, v * h, (Math.sin(a) * amp) / 2 + 0.008 * Math.sin(v * 5 + u * 9 + seed))
    if (i < nx && j < ny) { const q = i * (ny + 1) + j; idx.push(q, q + ny + 2, q + 1, q, q + ny + 1, q + ny + 2) }
  }
  return smooth(pos, idx)
})

/** One arching leaf from the origin along +x, `w` wide. */
function leafGeo(len: number, w: number, arch: number, fold: number, tip = 1) {
  const n = isTouch ? 4 : 6, pos: number[] = [], idx: number[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n, half = (w / 2) * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(t, 0.8 * tip) * 0.97 + 0.03)), 0.8)
    const x = len * t, y = arch * len * (t - 1.6 * t * t)
    pos.push(x, y + fold * half, -half, x, y, 0, x, y + fold * half, half)
    if (i < n) { const q = i * 3; idx.push(q, q + 1, q + 4, q, q + 4, q + 3, q + 1, q + 2, q + 5, q + 1, q + 5, q + 4) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
  return g
}

export type Foliage = {
  n: number; len: number; w: number; arch?: number; fold?: number; seed?: number
  /** where leaf i starts and where it points: yaw (around y) and pitch (up) */
  at: (i: number, r: () => number) => { p: V3; yaw: number; pitch: number; s?: number }
}
/** Many leaves as one geometry. `key` must name the shape, because `at` is a function. */
export const foliage = (key: string, o: Foliage) => cached('fo' + key, () => {
  const r = rng(o.seed ?? 5), leaf = leafGeo(o.len, o.w, o.arch ?? 0.35, o.fold ?? 0.25), e = new THREE.Euler(), q = new THREE.Quaternion(), m = new THREE.Matrix4()
  const n = isTouch ? Math.ceil(o.n * 0.7) : o.n
  return mergeGeometries(Array.from({ length: n }, (_, i) => {
    const a = o.at(i, r)
    e.set((r() - 0.5) * 0.7, a.yaw, a.pitch, 'YZX'); q.setFromEuler(e)
    const s = a.s ?? 1
    return leaf.clone().applyMatrix4(m.compose(new THREE.Vector3(...a.p), q, new THREE.Vector3(s, s, s)))
  }))
})

/** Monstera: big split leaves on arching stems. Returns the leaves as one geometry and the paths of the stems. */
export function monstera(): { leaves: THREE.BufferGeometry; stems: V3[][] } {
  const r = rng(31), n = 13
  const stems = Array.from({ length: n }, (_, i): V3[] => {
    const a = i * 2.4, t = i / (n - 1), out = 0.1 + 0.17 * (1 - t * 0.75) + r() * 0.03, top = 0.5 + t * 0.5 + r() * 0.04
    return [[Math.cos(a) * 0.02, 0.3, Math.sin(a) * 0.02], [Math.cos(a) * out * 0.45, 0.3 + (top - 0.3) * 0.65, Math.sin(a) * out * 0.45], [Math.cos(a) * out, top, Math.sin(a) * out]]
  })
  const leaves = cached('monstera', () => {
    const one = () => {
      const pts: THREE.Vector2[] = [], N = 72
      for (let i = 0; i <= N; i++) {
        const th = -Math.PI + (i / N) * 2 * Math.PI, c = Math.cos(th), side = Math.abs(th)
        let R = 0.62 + 0.38 * Math.pow(Math.max(0, (1 + c) / 2), 0.8) - 0.36 * Math.exp(-Math.pow((Math.PI - side) / 0.32, 2)) // a heart with its tip at th = 0
        if (side > 0.35 && side < 2.35) R *= 1 - 0.46 * Math.pow(Math.max(0, Math.cos(side * 9.2)), 6) // the splits
        pts.push(new THREE.Vector2(0.3 + c * R * 0.55, Math.sin(th) * R * 0.55))
      }
      const s = new THREE.ShapeGeometry(new THREE.Shape(pts)), p = s.attributes.position
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getY(i); p.setXYZ(i, x, 0.22 * Math.abs(z) - 0.42 * x * x * 0.6, z) }
      s.deleteAttribute('uv'); s.deleteAttribute('normal')
      // a flat outline folds only at its vertices: split the big triangles so that the bend is smooth
      const v: number[] = [], ix = s.index!, q = (k: number) => new THREE.Vector3().fromBufferAttribute(p, ix.getX(k))
      const bend = (a: THREE.Vector3) => { a.y = 0.22 * Math.abs(a.z) - 0.25 * a.x * a.x; return a }
      const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: number) => {
        if (!d) { for (const e of [a, b, c]) { bend(e); v.push(e.x, e.y, e.z) } return }
        const ab = a.clone().lerp(b, 0.5), bc = b.clone().lerp(c, 0.5), ca = c.clone().lerp(a, 0.5)
        tri(a.clone(), ab.clone(), ca.clone(), d - 1); tri(ab.clone(), b.clone(), bc.clone(), d - 1); tri(ca.clone(), bc.clone(), c.clone(), d - 1); tri(ab, bc, ca, d - 1)
      }
      for (let k = 0; k < ix.count; k += 3) tri(q(k), q(k + 1), q(k + 2), isTouch ? 1 : 2)
      const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
      const w = mergeVertices(out, 1e-4); w.computeVertexNormals(); return w
    }
    const leaf = one(), m = new THREE.Matrix4(), e = new THREE.Euler(), qn = new THREE.Quaternion()
    return mergeGeometries(stems.map((st, i) => {
      const [x, y, z] = st[2], s = 0.29 - 0.07 * (i / n) + r() * 0.03
      e.set((r() - 0.5) * 0.5, -Math.atan2(z, x), -0.25 - r() * 0.45, 'YZX'); qn.setFromEuler(e)
      return leaf.clone().applyMatrix4(m.compose(new THREE.Vector3(x, y, z), qn, new THREE.Vector3(s, s, s)))
    }))
  })
  return { leaves, stems }
}
