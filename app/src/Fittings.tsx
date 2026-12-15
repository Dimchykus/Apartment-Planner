import { memo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { attach } from './lib/cutaway'
import { roundedBox } from './lib/geo'
import { SOCKET_STEP, type NetPlan } from './lib/nets'

/** One geometry from coloured parts: every socket is a single mesh. */
function painted(parts: [THREE.BufferGeometry, string][]) {
  return mergeGeometries(parts.map(([src, color]) => {
    const g = src.index ? src.toNonIndexed() : src.clone(), c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3)
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
    for (let i = 0; i < n; i++) c.toArray(a, i * 3)
    return g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  }))
}
const cyl = (r: number, h: number, x: number, y: number, z: number, seg = 24) => new THREE.CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2).translate(x, y, z)
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)

/** Earthed socket 86 × 86 mm, its back at z = -0.01 (the wall). */
const SOCKET = painted([
  [roundedBox([0.086, 0.086, 0.012], 0.004).clone().translate(0, 0, -0.004), '#f4f2ec'], [new THREE.TorusGeometry(0.0235, 0.0028, 8, 32).translate(0, 0, 0.003), '#e2dfd6'], [cyl(0.022, 0.001, 0, 0, 0.0025, 32), '#d5d1c6'],
  ...[-0.0095, 0.0095].map((x) => [cyl(0.003, 0.001, x, 0, 0.0035, 12), '#26282b'] as [THREE.BufferGeometry, string]), ...[-0.0195, 0.0195].map((y) => [box(0.006, 0.005, 0.002, 0, y, 0.0035), '#b9924a'] as [THREE.BufferGeometry, string]),
])
/** Fan in the ventilation opening, 17 cm: frame, dark hole, blades, and the bars in front of them. */
const FAN = painted([
  [roundedBox([0.17, 0.17, 0.022], 0.006).clone().translate(0, 0, 0.001), '#f4f5f5'], [cyl(0.063, 0.001, 0, 0, 0.0126, 40), '#2c3034'],
  ...Array.from({ length: 5 }, (_, i) => [new THREE.BoxGeometry(0.024, 0.05, 0.002).rotateY(0.5).translate(0, 0.034, 0.0165).rotateZ((i * Math.PI * 2) / 5), '#aeb5bb'] as [THREE.BufferGeometry, string]), [cyl(0.014, 0.012, 0, 0, 0.018, 20), '#dfe3e6'],
  [new THREE.TorusGeometry(0.0645, 0.004, 8, 40).translate(0, 0, 0.014), '#e6e9ea'], ...[-0.042, -0.021, 0, 0.021, 0.042].map((y) => [box(2 * Math.sqrt(0.064 ** 2 - y ** 2), 0.004, 0.003, 0, y, 0.026), '#f4f5f5'] as [THREE.BufferGeometry, string]),
])
/** Thermostat of the floor heating, 86 × 86 mm: dark glass with the temperature ring. */
const THERMO = painted([
  [roundedBox([0.086, 0.086, 0.014], 0.005).clone().translate(0, 0, -0.003), '#f4f2ec'], [roundedBox([0.07, 0.07, 0.004], 0.0015).clone().translate(0, 0, 0.005), '#1d2126'],
  [new THREE.TorusGeometry(0.022, 0.0016, 8, 36, Math.PI * 1.5).rotateZ(-Math.PI / 4).translate(0, 0.002, 0.0072), '#ff7a33'], ...[-0.006, 0.006].map((x) => [box(0.007, 0.013, 0.001, x, 0.002, 0.0075), '#e9edf2'] as [THREE.BufferGeometry, string]),
])
const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), FAINT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, transparent: true, opacity: 0.15 })

export const Thermostat = ({ dim = false }: { dim?: boolean }) => <mesh geometry={THERMO} material={dim ? FAINT : MAT} renderOrder={10} />
export const FanGrille = ({ dim = false }: { dim?: boolean }) => <mesh geometry={FAN} material={dim ? FAINT : MAT} renderOrder={10} />

/** Sockets, fans and thermostats as they look on the wall, in every mode except Utilities, which has its own marks for them. Wall switches are in Electrics.tsx. */
export const Fittings = memo(function Fittings({ plan }: { plan: NetPlan }) {
  return (<>
    {plan.points.filter((q) => q.kind === 'socket' || q.kind === 'fan' || q.kind === 'thermo').map((q) => (
      <group key={q.id} ref={attach(q.wall ?? null, 'on')} position={[q.x, q.y, q.z]} rotation={[0, Math.atan2(q.nx, q.nz), 0]}>
        {q.kind !== 'socket' ? <mesh geometry={q.kind === 'fan' ? FAN : THERMO} material={MAT} receiveShadow />
          : Array.from({ length: q.n ?? 1 }, (_, i) => <mesh key={i} geometry={SOCKET} material={MAT} position={[(i - ((q.n ?? 1) - 1) / 2) * SOCKET_STEP, 0, i * 0.0001]} receiveShadow />)}
      </group>
    ))}
  </>)
})
