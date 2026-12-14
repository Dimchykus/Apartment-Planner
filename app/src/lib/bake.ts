// Merges the parts of a furniture model into one mesh per kind of material (colours go into the vertices) and gives wood and
// cloth their fine surface: texture coordinates are laid in metres along the longest side of each part, so grain never stretches.
import * as THREE from 'three'
import { woodMap, fabricMap, fabricBump, marbleMap } from './surfaces'
import { isTouch } from '../ui/uiStore'

type Kind = 'wood' | 'fabric' | 'marble' | 'plain' | 'own'
type Part = { mesh: THREE.Mesh; m: THREE.Matrix4; kind: Kind }
const hsl = { h: 0, s: 0, l: 0 }

function kindOf(mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial): Kind {
  if (mat.map) return 'own'
  const t = mesh.userData.tex as Kind | undefined
  if (t) return t
  if (mat.metalness > 0.15 || mat.transparent || glows(mat)) return 'plain'
  if (mat.roughness >= 0.9) return 'fabric'
  mat.color.getHSL(hsl, THREE.SRGBColorSpace)
  const boxy = !!mesh.userData.prim || !!mesh.userData.grain || mesh.geometry.type === 'BoxGeometry' || mesh.geometry.type === 'CylinderGeometry'
  return boxy && mat.roughness >= 0.35 && hsl.h > 0.035 && hsl.h < 0.13 && hsl.s > 0.2 && hsl.l > 0.1 && hsl.l < 0.83 ? 'wood' : 'plain'
}

const glows = (m: THREE.MeshStandardMaterial) => !!m.emissive && m.emissive.getHex() !== 0 && m.emissiveIntensity > 0
const noHit = () => {}
const WOOD_W = 0.55, WOOD_L = 1.5, CLOTH = 0.11, MARBLE = 1.3 // metres covered by one texture tile

export function bake(root: THREE.Object3D) {
  const groups = new Map<string, Part[]>()
  const walk = (o: THREE.Object3D, parent: THREE.Matrix4) => {
    o.updateMatrix()
    const m = o === root ? parent : new THREE.Matrix4().multiplyMatrices(parent, o.matrix)
    const mesh = o as THREE.Mesh
    if (o !== root && !o.visible) return
    if (mesh.isMesh) {
      const mt = mesh.material as THREE.MeshStandardMaterial
      const kind = kindOf(mesh, mt)
      const key = kind === 'own' ? mt.uuid : [kind, mt.type, (mt.roughness < 0.12 ? mt.roughness : Math.round(mt.roughness * 8) / 8).toFixed(2), (Math.round(mt.metalness * 4) / 4).toFixed(2), glows(mt) ? mt.emissive.getHexString() + mt.emissiveIntensity : '', mt.opacity.toFixed(2), mt.side, mt.toneMapped, mesh.castShadow].join()
      const g = groups.get(key)
      if (g) g.push({ mesh, m, kind }); else groups.set(key, [{ mesh, m, kind }])
    }
    for (const c of o.children) walk(c, m)
  }
  walk(root, new THREE.Matrix4())

  const own: { dispose: () => void }[] = []
  const meshes = [...groups.values()].map((parts) => {
    const geo = merge(parts)
    const src = parts[0].mesh.material as THREE.MeshStandardMaterial, kind = parts[0].kind
    let mat = src
    if (kind !== 'own') {
      mat = src.clone(); mat.color.set('#ffffff'); mat.vertexColors = true
      if (kind === 'wood') mat.map = woodMap()
      if (kind === 'marble') mat.map = marbleMap()
      if (kind === 'fabric') { mat.map = fabricMap(); if (!isTouch) { mat.bumpMap = fabricBump(); mat.bumpScale = 0.6 } }
      own.push(mat)
    }
    own.push(geo)
    const out = new THREE.Mesh(geo, mat)
    out.castShadow = parts[0].mesh.castShadow && !src.transparent && !(glows(src) && src.emissiveIntensity >= 1)
    out.receiveShadow = !src.transparent
    out.raycast = noHit // the hidden parts answer clicks
    return out
  })
  return { meshes, dispose: () => own.forEach((x) => x.dispose()) }
}

const v = new THREE.Vector3(), n3 = new THREE.Matrix3(), col = new THREE.Color(), size = new THREE.Vector3(), sc = new THREE.Vector3()
function merge(parts: Part[]) {
  let nv = 0, ni = 0
  for (const { mesh: { geometry: g } } of parts) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), cols = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni)
  let a = 0, b = 0
  parts.forEach(({ mesh, m, kind }, pi) => {
    const g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv
    col.copy((mesh.material as THREE.MeshStandardMaterial).color)
    if (kind === 'wood') col.multiplyScalar(1.06 + (((pi * 37) % 11) / 11 - 0.5) * 0.1) // boards are never exactly alike
    n3.getNormalMatrix(m); m.decompose(v, _q, sc)
    if (!g.boundingBox) g.computeBoundingBox()
    g.boundingBox!.getSize(size).multiply(sc)
    const long = Math.abs(size.x) >= Math.abs(size.y) && Math.abs(size.x) >= Math.abs(size.z) ? 0 : Math.abs(size.y) >= Math.abs(size.z) ? 1 : 2
    const off = (pi * 0.37) % 1
    for (let i = 0; i < P.count; i++) {
      const k = a + i
      v.fromBufferAttribute(P, i)
      const p = [v.x * sc.x, v.y * sc.y, v.z * sc.z]
      v.applyMatrix4(m); pos[k * 3] = v.x; pos[k * 3 + 1] = v.y; pos[k * 3 + 2] = v.z
      v.fromBufferAttribute(N, i)
      const ax = Math.abs(v.x), ay = Math.abs(v.y), az = Math.abs(v.z)
      const face = ax > ay && ax > az ? 0 : ay >= az ? 1 : 2
      v.applyMatrix3(n3).normalize(); nor[k * 3] = v.x; nor[k * 3 + 1] = v.y; nor[k * 3 + 2] = v.z
      cols[k * 3] = col.r; cols[k * 3 + 1] = col.g; cols[k * 3 + 2] = col.b
      if (kind === 'own') { if (U) { uv[k * 2] = U.getX(i); uv[k * 2 + 1] = U.getY(i) } continue }
      let s = (face + 1) % 3, t = (face + 2) % 3
      if (s === long) [s, t] = [t, s] // grain (v) follows the longest side
      if (kind === 'wood') { uv[k * 2] = p[s] / WOOD_W + off; uv[k * 2 + 1] = p[t] / WOOD_L + off * 3 }
      else { const z = kind === 'marble' ? MARBLE : CLOTH; uv[k * 2] = p[s] / z; uv[k * 2 + 1] = p[t] / z }
    }
    const flip = m.determinant() < 0
    const cnt = g.index ? g.index.count : P.count
    for (let i = 0; i < cnt; i += 3) {
      const x = g.index ? g.index.getX(i) : i, y = g.index ? g.index.getX(i + 1) : i + 1, z = g.index ? g.index.getX(i + 2) : i + 2
      idx[b + i] = a + x; idx[b + i + 1] = a + (flip ? z : y); idx[b + i + 2] = a + (flip ? y : z)
    }
    a += P.count; b += cnt
  })
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  out.setAttribute('color', new THREE.BufferAttribute(cols, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setIndex(new THREE.BufferAttribute(idx, 1))
  return out
}
const _q = new THREE.Quaternion()
