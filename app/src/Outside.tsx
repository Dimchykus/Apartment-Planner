import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useThree } from '@react-three/fiber'
import { Sky, Stars } from '@react-three/drei'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useUI, isTouch } from './ui/uiStore'
import { B, Baked, Bx, Cy, Loft, shade } from './modelKit'
import { rng } from './lib/geo'
import { rooms, insetRoom, initialNodes, m } from './plan'

export type EnvId = 'day' | 'sunset' | 'night' | 'off'
export const ENVS: { id: EnvId; label: string }[] = [
  { id: 'off', label: 'Studio (clean background)' }, { id: 'day', label: 'Day' }, { id: 'sunset', label: 'Sunset' }, { id: 'night', label: 'Night' },
]

/** sun = direction (x east, z south), envI = soft light of the panels, hemi = light of the sky. */
export const ENV_SETTINGS: Record<EnvId, {
  sun: [number, number, number]; sunColor: string; sunI: number; envI: number; hemi: number; fog: string; sky: { turbidity: number; rayleigh: number; mie: number }; stars: boolean
}> = {
  off: { sun: [0.42, 0.95, 0.52], sunColor: '#fff7ee', sunI: 2.6, envI: 0.42, hemi: 0.7, fog: '#e9ecef', sky: { turbidity: 5, rayleigh: 1.3, mie: 0.004 }, stars: false },
  day: { sun: [0.6, 0.85, 0.42], sunColor: '#fff5e8', sunI: 2.9, envI: 0.4, hemi: 0.68, fog: '#d9e6f0', sky: { turbidity: 4, rayleigh: 1.1, mie: 0.004 }, stars: false },
  sunset: { sun: [0.9, 0.3, 0.45], sunColor: '#ff9d5c', sunI: 2.9, envI: 0.2, hemi: 0.3, fog: '#f0c9ab', sky: { turbidity: 10, rayleigh: 3, mie: 0.01 }, stars: false },
  night: { sun: [-0.4, 0.9, 0.3], sunColor: '#8ea6e0', sunI: 0.55, envI: 0.07, hemi: 0.3, fog: '#0c1322', sky: { turbidity: 0.5, rayleigh: 0.1, mie: 0.001 }, stars: true },
}

const canvas = (n: number) => { const c = document.createElement('canvas'); c.width = c.height = n; return { c, g: c.getContext('2d')! } }
const texture = (c: HTMLCanvasElement, rep = 1) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t }

/** Part of a façade: 4 bays × 4 floors (12.8 × 12 m) with window frames, sills, curtains and some balconies. The second picture has only the lit windows. */
function facade(seed: number) {
  const { c, g } = canvas(1024), { c: lc, g: l } = canvas(1024), r = rng(seed), S = 256
  g.fillStyle = '#f2efe9'; g.fillRect(0, 0, 1024, 1024); l.fillStyle = '#000'; l.fillRect(0, 0, 1024, 1024)
  for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(90,80,70,${r() * 0.03})`; g.fillRect(r() * 1024, r() * 1024, 40 * r(), 3) }
  for (let y = 0; y < 4; y++) {
    g.fillStyle = 'rgba(80,72,62,.16)'; g.fillRect(0, y * S, 1024, 5); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, y * S + 5, 1024, 3)
    for (let x = 0; x < 4; x++) {
      const bal = (x + seed) % 4 === 1, w = bal ? 168 : 124, h = bal ? 196 : 136, X0 = x * S + (S - w) / 2, Y0 = y * S + (bal ? 52 : 56), lit = r() < 0.42
      g.fillStyle = 'rgba(60,54,48,.28)'; g.fillRect(X0 - 4, Y0 - 5, w + 12, h + 14)
      g.fillStyle = '#fbfaf7'; g.fillRect(X0 - 6, Y0 - 6, w + 12, h + 12)
      const gr = g.createLinearGradient(X0, Y0, X0 + w * 0.5, Y0 + h); gr.addColorStop(0, '#9db6c6'); gr.addColorStop(0.5, '#5f7888'); gr.addColorStop(1, '#41545f'); g.fillStyle = gr; g.fillRect(X0, Y0, w, h)
      if (r() < 0.6) { g.fillStyle = 'rgba(240,236,226,.5)'; const cw = w * (0.14 + r() * 0.16); g.fillRect(X0, Y0, cw, h); g.fillRect(X0 + w - cw, Y0, cw, h) }
      if (lit) { l.fillStyle = ['#ffd596', '#ffe3b4', '#f7c27d', '#dfe6f2'][Math.floor(r() * 4)]; l.fillRect(X0, Y0, w, h) }
      for (const q of [g, l]) { q.fillStyle = q === g ? '#f7f5f1' : '#000'; q.fillRect(X0 + w / 2 - 4, Y0, 8, h); if (!bal) q.fillRect(X0, Y0 + h * 0.3, w, 6) }
      g.fillStyle = '#d8d3ca'; g.fillRect(X0 - 12, Y0 + h + 4, w + 24, 8); g.fillStyle = 'rgba(60,54,48,.22)'; g.fillRect(X0 - 12, Y0 + h + 12, w + 24, 6)
      if (bal) { const by = Y0 + h - 78; g.fillStyle = 'rgba(70,76,82,.35)'; g.fillRect(X0 - 24, by, w + 48, 82); g.fillStyle = '#4b5157'; g.fillRect(X0 - 26, by - 4, w + 52, 7); for (let k = 0; k <= 12; k++) g.fillRect(X0 - 26 + (k * (w + 48)) / 12, by, 3, 82); g.fillStyle = '#cfcac1'; g.fillRect(X0 - 30, by + 82, w + 60, 12); l.fillStyle = 'rgba(0,0,0,.5)'; l.fillRect(X0 - 24, by, w + 48, 82) }
    }
  }
  return { map: texture(c), lit: texture(lc) }
}
const BAY = 12.8, FLOORS4 = 12
/** Building block whose sides carry the façade at its real scale; the roof is a separate geometry. `down` = height of its foot. */
function block(x: number, z: number, w: number, h: number, d: number, down: number, tint: string) {
  const side = new THREE.BufferGeometry(), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color(tint)
  const faces: [number, number, number, number, number, number, number][] = [[-w / 2, d / 2, w / 2, d / 2, 0, 1, w], [w / 2, d / 2, w / 2, -d / 2, 1, 0, d], [w / 2, -d / 2, -w / 2, -d / 2, 0, -1, w], [-w / 2, -d / 2, -w / 2, d / 2, -1, 0, d]]
  faces.forEach(([x0, z0, x1, z1, nx, nz, len], i) => {
    const n = Math.max(1, Math.round((len / BAY) * 4)) / 4, v = h / FLOORS4, top = 1 - 0 // whole bays, storeys counted from the roof
    pos.push(x + x0, down, z + z0, x + x1, down, z + z1, x + x1, down + h, z + z1, x + x0, down + h, z + z0)
    uv.push(i * 0.25, top - v, i * 0.25 + n, top - v, i * 0.25 + n, top, i * 0.25, top)
    for (let k = 0; k < 4; k++) { nor.push(nx, 0, nz); col.push(c.r, c.g, c.b) }
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
  })
  side.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); side.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  side.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); side.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); side.setIndex(idx)
  return side
}
const boxAt = (x: number, y: number, z: number, w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)

function grassTexture() {
  const { c, g } = canvas(512), r = rng(7)
  g.fillStyle = '#a3ab90'; g.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 60; i++) for (const ox of [0, 512]) for (const oy of [0, 512]) { const x = ((i * 197) % 512) - ox + 128, y = ((i * 331) % 512) - oy + 128, R = 50 + ((i * 53) % 110), gr = g.createRadialGradient(x, y, 0, x, y, R), t = i % 2 ? '176,182,156' : '136,148,120'; gr.addColorStop(0, `rgba(${t},.28)`); gr.addColorStop(1, `rgba(${t},0)`); g.fillStyle = gr; g.fillRect(0, 0, 512, 512) }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `hsla(${78 + r() * 20},${12 + r() * 8}%,${46 + r() * 20}%,.35)`; g.fillRect(r() * 512, r() * 512, 1.5, 3) }
  return texture(c, 110)
}

/** Key light aimed at the flat so shadows follow the chosen time of day. */
export type LiveSun = { dir: [number, number, number]; color: string; power: number }
export const SunLight = memo(function SunLight({ env, cx, cz, quality = 'med', live }: { env: EnvId; cx: number; cz: number; quality?: 'low' | 'med' | 'high'; live?: LiveSun /* sun simulation */ }) {
  const e = live ? { sun: live.dir, sunColor: live.color, sunI: live.power } : ENV_SETTINGS[env]
  const ref = useRef<THREE.DirectionalLight>(null)
  const target = useMemo(() => new THREE.Object3D(), [])
  useEffect(() => { target.position.set(cx, 0, cz); target.updateMatrixWorld(); if (ref.current) ref.current.target = target }, [cx, cz, target])
  const d = new THREE.Vector3(...e.sun).normalize().multiplyScalar(28)
  const sm = isTouch ? 1024 : quality === 'high' ? 4096 : 2048
  return (
    <>
      <primitive object={target} />
      <directionalLight ref={ref} castShadow={quality !== 'low' || !!live} position={[cx + d.x, live ? d.y : Math.max(d.y, 2.5), cz + d.z]} intensity={e.sunI} color={e.sunColor}
        shadow-mapSize={[sm, sm]} shadow-bias={-0.0003} shadow-normalBias={0.018}
        shadow-camera-left={-13} shadow-camera-right={13} shadow-camera-top={13} shadow-camera-bottom={-13} shadow-camera-far={70} />
    </>
  )
})

/** Studio: a soft gradient behind the flat and a floor that only shows its shadow, like a photographed scale model. */
export const Studio = memo(function Studio({ cx, cz, fw, fh, dark, plain, sky }: { cx: number; cz: number; fw: number; fh: number; dark: boolean; plain?: boolean; sky?: string /* three colours from the middle outwards, "a,b,c" */ }) {
  const scene = useThree((s) => s.scene), invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const { c, g } = canvas(256), gr = g.createRadialGradient(128, 112, 10, 128, 128, 190)
    if (sky) sky.split(',').forEach((c, i) => gr.addColorStop(i * 0.5, c))
    else if (dark) { gr.addColorStop(0, '#6a6e74'); gr.addColorStop(0.55, '#4d5156'); gr.addColorStop(1, '#303338') } else { gr.addColorStop(0, '#f6f7f8'); gr.addColorStop(0.55, '#e6e9ec'); gr.addColorStop(1, '#c9cfd6') }
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
    scene.background = t; invalidate()
    return () => { scene.background = null; t.dispose() }
  }, [scene, invalidate, dark, sky])
  const contact = useMemo(() => {
    const { c, g } = canvas(256), b = 52
    g.filter = 'blur(15px)'; g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(b, b, 256 - 2 * b, 256 - 2 * b)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
  if (plain) return null
  const k = 256 / (256 - 104)
  return (<>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.252, cz]} renderOrder={-2}>
      <planeGeometry args={[(fw + 0.3) * k, (fh + 0.3) * k]} /><meshBasicMaterial map={contact} transparent opacity={dark ? 0.75 : 0.42} depthWrite={false} toneMapped={false} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.25, cz]} receiveShadow renderOrder={-1}>
      <circleGeometry args={[40, 48]} /><shadowMaterial transparent opacity={dark ? 0.4 : 0.2} depthWrite={false} />
    </mesh>
  </>)
})

const CAR_COLORS = ['#e3e6e8', '#a4abb1', '#3a3f46', '#27415e', '#8a2a2a', '#3d5746', '#cfc3b1', '#1b1c1f', '#5a7f9c']
const GLASS = { c: '#232b33', rough: 0.08, metal: 0.4 }

/** Parked car (4.4 × 1.85 m) resting at y = 0 in local coords. Front is +z. */
const Car = memo(function Car({ x, z, y, rot, color, lit }: { x: number; z: number; y: number; rot: number; color: string; lit: boolean }) {
  const X = Math.PI / 2, paint = { c: color, metal: 0.35, rough: 0.28 }
  return (
    <group position={[x, y, z]} rotation={[0, rot, 0]}>
      <Baked deps={[color, lit]}>
        <Loft seg={40} rings={[{ y: 0.22, x: 0.82, z: 2.02, e: 4.5 }, { y: 0.34, x: 0.9, z: 2.15, e: 5 }, { y: 0.6, x: 0.91, z: 2.18, e: 5 }, { y: 0.76, x: 0.87, z: 2.1, e: 4.6 }, { y: 0.84, x: 0.8, z: 1.95, e: 4.2 }, { y: 0.87, x: 0.7, z: 1.7, e: 4 }]} {...paint} />
        <Loft seg={40} rings={[{ y: 0.84, x: 0.8, z: 1.22, e: 5, cz: -0.25 }, { y: 1.1, x: 0.71, z: 0.98, e: 5, cz: -0.3 }, { y: 1.36, x: 0.62, z: 0.74, e: 4.6, cz: -0.36 }]} {...GLASS} />
        <Loft seg={40} rings={[{ y: 1.345, x: 0.645, z: 0.8, e: 4.6, cz: -0.36 }, { y: 1.4, x: 0.6, z: 0.74, e: 4.4, cz: -0.36 }, { y: 1.425, x: 0.45, z: 0.55, e: 3.6, cz: -0.36 }]} {...paint} />
        {[[-0.82, 1.32], [0.82, 1.32], [-0.82, -1.32], [0.82, -1.32]].map(([wx, wz], i) => (<group key={i}>
          <Cy p={[wx, 0.32, wz]} rot={[0, 0, X]} r={0.32} h={0.22} seg={22} c="#1a1b1d" rough={0.8} tex="plain" /><Cy p={[wx * 1.13, 0.32, wz]} rot={[0, 0, X]} r={0.2} h={0.04} seg={18} c="#b4b9bd" metal={0.8} rough={0.3} />
        </group>))}
        {[-1, 1].map((s) => <B key={s} p={[s * 0.62, 0.64, 2.1]} s={[0.36, 0.12, 0.1]} c="#fff9db" r={0.03} rough={0.2} tex="plain" />)}
        {lit && [-1, 1].map((s) => <Bx key={s} p={[s * 0.62, 0.64, 2.155]} s={[0.28, 0.07, 0.01]} c="#fff3b0" glow="#fff3b0" gi={1.5} />)}
        {[-1, 1].map((s) => <Bx key={s} p={[s * 0.6, 0.66, -2.12]} s={[0.4, 0.1, 0.06]} c="#b3201c" glow={lit ? '#ef4444' : undefined} gi={1.2} rough={0.3} />)}
        <Bx p={[0, 0.42, 2.17]} s={[0.9, 0.16, 0.03]} c="#1c1d20" /><Bx p={[0, 0.5, -2.185]} s={[0.46, 0.1, 0.01]} c="#eef0f1" />
        {[-1, 1].map((s) => <B key={s} p={[s * 0.96, 0.92, 0.52]} s={[0.16, 0.1, 0.08]} c={shade(color, 0.9)} r={0.03} rough={0.3} tex="plain" />)}
      </Baked>
    </group>
  )
})

/** Crown of a tree: overlapping round clumps with an uneven surface. */
function crown(seed: number, tall: boolean, far = false) {
  const r = rng(seed), parts: THREE.BufferGeometry[] = [], n = far || isTouch ? 6 : 11, c = new THREE.Color(), v = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, t = i / n, R = (tall ? 0.95 : 1.25) * (1 - t * 0.35) * (0.85 + r() * 0.3), o = (tall ? 0.55 : 1.15) * (1 - t * 0.65)
    const ico = new THREE.IcosahedronGeometry(R * (far ? 1.15 : 1), far ? 1 : 2); ico.deleteAttribute('uv'); ico.deleteAttribute('normal')
    const g = mergeVertices(ico, 1e-4), p = g.attributes.position, col = new Float32Array(p.count * 3)
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k)
      const q = 1 + 0.09 * Math.sin(v.x * 6 + seed + i) * Math.cos(v.y * 7 + i) + 0.06 * Math.sin(v.z * 11 + v.x * 9)
      v.multiplyScalar(q)
      const shadeUp = 0.72 + 0.34 * Math.max(0, Math.min(1, (v.y / R + 1) / 2)) + (r() - 0.5) * 0.05
      c.setRGB(shadeUp, shadeUp, shadeUp); col.set([c.r, c.g, c.b], k * 3)
      p.setXYZ(k, v.x + Math.cos(a) * o, v.y + 3.1 + t * (tall ? 3.6 : 2.3), v.z + Math.sin(a) * o)
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals()
    parts.push(g)
  }
  return mergeGeometries(parts)
}

/** Two shapes of tree, each near and far (`far` = simple geometry beyond 45 m, where nobody sees the difference). */
function Trees({ list, y, cx, cz }: { list: { x: number; z: number; s: number; t: number }[]; y: number; cx: number; cz: number }) {
  const geo = useMemo(() => ({ crowns: [crown(3, false), crown(8, true), crown(3, false, true), crown(8, true, true)], trunk: new THREE.CylinderGeometry(0.11, 0.2, 3.2, 8).translate(0, 1.6, 0) }), [])
  const refs = useRef<(THREE.InstancedMesh | null)[]>([])
  const sets = useMemo(() => {
    const far = (t: { x: number; z: number }) => Math.hypot(t.x - cx, t.z - cz) > 45
    return [false, true].flatMap((f) => [list.filter((t) => far(t) === f && t.t < 0.6), list.filter((t) => far(t) === f && t.t >= 0.6)])
  }, [list, cx, cz])
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0)
    sets.forEach((set, k) => set.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, y, t.z), q.setFromAxisAngle(up, t.t * 40), new THREE.Vector3(t.s, t.s * (0.92 + (t.t * 7 % 1) * 0.2), t.s))
      for (const j of [k * 2, k * 2 + 1]) refs.current[j]?.setMatrixAt(i, m)
      refs.current[k * 2]?.setColorAt(i, c.set(['#7d8f6a', '#6d8463', '#a39b62', '#627a5e', '#8d9a70', '#b08f58', '#708a5c'][Math.floor(t.t * 97) % 7]))
    }))
    for (const r of refs.current) if (r) { r.instanceMatrix.needsUpdate = true; if (r.instanceColor) r.instanceColor.needsUpdate = true; r.computeBoundingSphere() }
  }, [sets, y])
  return (<>{sets.map((set, k) => set.length > 0 && (
    <group key={k + '-' + set.length}>
      <instancedMesh ref={(o) => { refs.current[k * 2] = o }} args={[geo.crowns[k], undefined, set.length]}><meshStandardMaterial vertexColors roughness={0.95} /></instancedMesh>
      <instancedMesh ref={(o) => { refs.current[k * 2 + 1] = o }} args={[geo.trunk, undefined, set.length]}><meshStandardMaterial color="#75624c" roughness={0.95} /></instancedMesh>
    </group>
  ))}</>)
}

const TINTS = ['#e6ddcf', '#d3d7da', '#dccbb8', '#c9d0d3', '#e3d6cb']

/** Sky, stars and haze: separate from the street below, because in the sun simulation they change with every minute. */
export function SkyDome({ env, dir, fog }: { env: EnvId; dir?: [number, number, number]; fog?: string }) {
  const e = ENV_SETTINGS[env], haze = fog ?? e.fog, night = env === 'night', sun = dir ?? [e.sun[0], night ? -0.3 : e.sun[1], e.sun[2]]
  const scene = useThree((s) => s.scene)
  useEffect(() => { // far things fade into the sky
    scene.fog = new THREE.Fog(haze, 55, night ? 210 : 330)
    const before = scene.background
    scene.background = new THREE.Color(haze)
    return () => { scene.fog = null; scene.background = before }
  }, [scene, haze, night])
  return (<>
    <Sky distance={3000} sunPosition={[sun[0] * 1000, sun[1] * 1000, sun[2] * 1000]} turbidity={e.sky.turbidity} rayleigh={e.sky.rayleigh} mieCoefficient={e.sky.mie} mieDirectionalG={0.8} />
    {e.stars && <Stars radius={900} depth={60} count={4000} factor={6} fade />}
  </>)
}

/** Street level, the floors below the flat, parking lot with cars, a street, neighbouring buildings, trees. */
export const Outside = memo(function Outside({ env, cx, cz, fw, fh }: { env: EnvId; cx: number; cz: number; fw: number; fh: number }) {
  const grass = useMemo(() => grassTexture(), [])
  const fac = useMemo(() => [facade(5), facade(18)], [])
  const night = env === 'night'
  const lit = night || env === 'sunset'
  const q = useUI((s) => s.quality)
  const floor = useUI((s) => s.floor)
  const totalFloors = useUI((s) => s.totalFloors)
  const parking = useUI((s) => s.parking)
  const ground = -((floor - 1) * 3 + 0.55)
  const nB = q === 'high' ? 16 : q === 'med' ? 12 : 6, nT = q === 'high' ? 90 : q === 'med' ? 54 : 14
  const glow = night ? 1.1 : env === 'sunset' ? 0.4 : 0

  /** Direction of the loggia from the middle of the flat: it looks over a park instead of the next house. */
  const park = useMemo(() => {
    const r = rooms.find((q) => q.floor === 'loggia')
    if (!r) return null
    const p = insetRoom(r, initialNodes)
    return Math.atan2(m(p.reduce((s, q) => s + q[1], 0) / p.length) - cz, m(p.reduce((s, q) => s + q[0], 0) / p.length) - cx)
  }, [cx, cz])
  const inPark = (a: number) => park !== null && Math.abs(Math.atan2(Math.sin(a - park), Math.cos(a - park))) < 1.05

  const shaft = useMemo(() => (floor > 1 ? block(cx, cz, fw + 1.2, -0.25 - ground, fh + 1.2, ground, '#e3dccf') : null), [cx, cz, fw, fh, floor, ground])
  const city = useMemo(() => {
    const r = rng(42), walls: THREE.BufferGeometry[][] = [[], []], roofs: THREE.BufferGeometry[] = []
    const baseH = Math.max(2, totalFloors)
    for (let i = 0; i < nB; i++) {
      const ang = (i / nB) * Math.PI * 2 + r() * 0.25, rad = 42 + r() * 42
      const w = 3.2 * Math.round(4 + r() * 4), d = 3.2 * Math.round(4 + r() * 3), h = 3 * Math.max(2, Math.round(baseH * (0.6 + r() * 0.7)))
      const x = cx + Math.cos(ang) * rad, z = cz + Math.sin(ang) * rad
      if (inPark(ang)) continue
      walls[i % 2].push(block(x, z, w, h, d, ground, TINTS[i % TINTS.length]))
      roofs.push(boxAt(x, ground + h + 0.15, z, w + 0.5, 0.5, d + 0.5), boxAt(x + w * 0.2, ground + h + 1.2, z - d * 0.15, 3.2, 2, 3.2), boxAt(x - w * 0.22, ground + h + 0.8, z + d * 0.2, 1.6, 1, 2.2))
    }
    return { walls: walls.map((w) => (w.length ? mergeGeometries(w) : null)), roofs: roofs.length ? mergeGeometries(roofs) : null }
  }, [cx, cz, nB, totalFloors, ground, park]) // eslint-disable-line react-hooks/exhaustive-deps

  // Parking bays and cars arranged cleanly around all 4 sides of the building
  const parkW = fw + 15, parkD = fh + 15
  const { stripes, cars, lamps } = useMemo(() => {
    const r = rng(123), st: THREE.BufferGeometry[] = [], cs: { x: number; z: number; rot: number; color: string }[] = []
    const bay = 2.75, fillChance = q === 'high' ? 0.74 : q === 'med' ? 0.55 : 0.35
    const row = (n: number, at: (i: number, jitter: number) => [number, number], line: (i: number) => [number, number, number, number], rot: number) => {
      for (let i = 0; i <= n; i++) { const [x, z, w, d] = line(i); st.push(boxAt(x, ground + 0.064, z, w, 0.004, d)) }
      for (let i = 0; i < n; i++) if (r() < fillChance) { const [x, z] = at(i, (r() - 0.5) * 0.16); cs.push({ x, z, rot: rot + (r() < 0.5 ? 0 : Math.PI), color: CAR_COLORS[Math.floor(r() * CAR_COLORS.length)] }) }
    }
    const nCols = Math.max(2, Math.floor((fw + 6) / bay)), startX = cx - ((nCols - 1) * bay) / 2
    const nRows = Math.max(2, Math.floor((fh + 2) / bay)), startZ = cz - ((nRows - 1) * bay) / 2
    for (const side of [-1, 1]) {
      const rowZ = cz + side * (fh / 2 + 4.8), colX = cx + side * (fw / 2 + 4.8)
      row(nCols, (i, j) => [startX + i * bay + j, rowZ], (i) => [startX - bay / 2 + i * bay, rowZ, 0.1, 4.8], side === 1 ? 0 : Math.PI)
      row(nRows, (i, j) => [colX, startZ + i * bay + j], (i) => [colX, startZ - bay / 2 + i * bay, 4.8, 0.1], (side * Math.PI) / 2)
    }
    const lp = [-1, 1].flatMap((a) => [-1, 1].map((b) => [cx + a * (parkW / 2 - 1.2), cz + b * (parkD / 2 - 1.2)] as [number, number]))
    return { stripes: mergeGeometries(st), cars: cs, lamps: lp }
  }, [cx, cz, fw, fh, parkW, parkD, q, ground])

  // a street on the south side with pavements and a dashed middle line
  const roadZ = cz + parkD / 2 + 7.5
  const dashes = useMemo(() => mergeGeometries(Array.from({ length: 60 }, (_, i) => boxAt(cx - 177 + i * 6, ground + 0.05, roadZ, 2.6, 0.004, 0.14))), [cx, roadZ, ground])

  const trees = useMemo(() => {
    const r = rng(9), out: { x: number; z: number; s: number; t: number }[] = []
    const clearX = parking ? parkW / 2 + 2.6 : fw / 2 + 5, clearZ = parking ? parkD / 2 + 2.6 : fh / 2 + 5
    for (let i = 0; i < nT * 2 && out.length < nT; i++) {
      const a = r() * Math.PI * 2, rad = 13 + r() * 46, x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad
      if (Math.abs(x - cx) < clearX && Math.abs(z - cz) < clearZ) continue // keep clear of building & parking
      if (Math.abs(z - roadZ) < 5.6) continue
      out.push({ x, z, s: 0.65 + r() * 0.5, t: r() })
    }
    for (let i = -9; i <= 9; i++) if (i) out.push({ x: cx + i * 7, z: roadZ + 6, s: 0.72, t: 0.3 }) // a row along the street
    if (park !== null) { // lawn first, then a belt of trees that closes the view
      const n = q === 'high' ? 170 : q === 'med' ? 110 : 40
      for (let i = 0; i < n; i++) {
        const a = park + (r() - 0.5) * 2.1, rad = 40 + Math.pow(r(), 0.8) * 62, x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad
        if (Math.abs(z - roadZ) > 5.6) out.push({ x, z, s: 0.95 + r() * 0.75, t: r() })
      }
      for (let i = 0; i < n; i++) { // and the woods behind it, up to the haze
        const a = park + (r() - 0.5) * 2.5, rad = 105 + r() * 130
        out.push({ x: cx + Math.cos(a) * rad, z: cz + Math.sin(a) * rad, s: 1.5 + r() * 0.9, t: r() })
      }
    }
    return out
  }, [cx, cz, fw, fh, parkW, parkD, parking, nT, roadZ, park, q])

  return (
    <group>
      {/* at sunset the long shadow would be cut off where the shadow map ends */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, ground, cz]} receiveShadow={env !== 'sunset'}>
        <circleGeometry args={[900, 48]} />
        <meshStandardMaterial map={grass} roughness={1} color={night ? '#7d8a90' : '#ffffff'} />
      </mesh>
      <mesh position={[cx, ground + 0.02, roadZ]} receiveShadow><boxGeometry args={[360, 0.05, 7]} /><meshStandardMaterial color="#6a6e73" roughness={0.95} /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[cx, ground + 0.06, roadZ + s * 4.5]} receiveShadow><boxGeometry args={[360, 0.14, 1.9]} /><meshStandardMaterial color="#c6c3bc" roughness={0.95} /></mesh>)}
      <mesh geometry={dashes}><meshStandardMaterial color="#e9e9e6" roughness={0.9} /></mesh>

      {/* the floors under our flat, with a ledge around the roof we stand on */}
      {shaft && <mesh geometry={shaft} castShadow receiveShadow><meshStandardMaterial map={fac[0].map} vertexColors roughness={0.9} emissive="#ffffff" emissiveMap={fac[0].lit} emissiveIntensity={glow} /></mesh>}
      <mesh position={[cx, floor > 1 ? -0.35 : (ground - 0.25) / 2, cz]} castShadow receiveShadow>
        <boxGeometry args={[fw + 1.5, floor > 1 ? 0.2 : Math.max(0.1, -0.25 - ground), fh + 1.5]} /><meshStandardMaterial color="#cbc6bc" roughness={0.95} />
      </mesh>

      {parking && (
        <group>
          <mesh position={[cx, ground + 0.03, cz]} receiveShadow={env !== 'sunset'}><boxGeometry args={[parkW, 0.06, parkD]} /><meshStandardMaterial color="#70757b" roughness={0.95} /></mesh>
          <mesh position={[cx, ground + 0.03, cz + parkD / 2 + 2]} receiveShadow><boxGeometry args={[6, 0.062, 4.2]} /><meshStandardMaterial color="#70757b" roughness={0.95} /></mesh>
          <mesh position={[cx, ground + 0.075, cz]} receiveShadow><boxGeometry args={[fw + 3.4, 0.09, fh + 3.4]} /><meshStandardMaterial color="#cdc9c1" roughness={0.95} /></mesh>
          <mesh geometry={stripes}><meshStandardMaterial color="#e9eaec" roughness={0.9} /></mesh>
          {cars.map((c, i) => <Car key={i} x={c.x} z={c.z} y={ground + 0.06} rot={c.rot} color={c.color} lit={lit} />)}
          {lamps.map(([lx, lz], i) => (
            <group key={i} position={[lx, ground + 0.06, lz]}>
              <mesh position={[0, 2.6, 0]}><cylinderGeometry args={[0.05, 0.08, 5.2, 10]} /><meshStandardMaterial color="#4b5158" metalness={0.5} roughness={0.5} /></mesh>
              <mesh position={[lx < cx ? 0.35 : -0.35, 5.2, 0]}><boxGeometry args={[0.9, 0.07, 0.16]} /><meshStandardMaterial color="#4b5158" metalness={0.5} roughness={0.5} /></mesh>
              <mesh position={[lx < cx ? 0.55 : -0.55, 5.155, 0]}><boxGeometry args={[0.42, 0.03, 0.12]} /><meshStandardMaterial color="#fef3c7" emissive="#fde0a0" emissiveIntensity={lit ? 2.5 : 0.1} /></mesh>
            </group>
          ))}
        </group>
      )}

      {city.walls.map((g, i) => g && <mesh key={i} geometry={g}><meshStandardMaterial map={fac[i].map} vertexColors roughness={0.9} emissive="#ffffff" emissiveMap={fac[i].lit} emissiveIntensity={glow} /></mesh>)}
      {city.roofs && <mesh geometry={city.roofs}><meshStandardMaterial color="#bdb9b1" roughness={0.95} /></mesh>}
      <Trees list={trees} y={ground} cx={cx} cz={cz} />
    </group>
  )
})
