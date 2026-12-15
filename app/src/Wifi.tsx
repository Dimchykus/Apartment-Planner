import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { CEILING } from './plan'
import { floorDrag } from './floorDrag'
import { useStore } from './store'
import { isTouch, useUI } from './ui/uiStore'
import { useField, useRouter, useWifiScene } from './useWifi'
import { antennaAxes, levelOf, speed, type Field, type Router } from './lib/wifi'
import { RAMP, RAMP_FROM, RAMP_TO } from './lib/wifiRamp'

const noHit = () => {}
const SPEED = 0.75                                  // metres per second the drawn waves travel
const LENGTH = { '2.4': 0.62, '5': 0.275 } as const // drawn wave length, 5 times the real one: 12.3 and 5.5 cm
const LOW = -100, SPAN = 80                         // signal stored in the texture: -100 … -20 dBm
const SHELLS = 3

/** Shared by the floor map and the waves in the air: the signal at a point of the plan and its colour. */
const COMMON = /* glsl */ `
  uniform sampler2D uMap; uniform vec4 uGrid; uniform vec3 uRamp[${RAMP.length}]; uniform vec3 uSrc; uniform float uT, uLen;
  float dbmAt(vec2 p) { return texture2D(uMap, (p - uGrid.xy) * uGrid.zw).r * ${SPAN.toFixed(1)} + ${LOW.toFixed(1)}; }
  float level(float d) { return clamp((d - (${RAMP_FROM.toFixed(1)})) / ${(RAMP_TO - RAMP_FROM).toFixed(1)}, 0.0, 1.0); }
  vec3 ramp(float v) { float q = v * ${(RAMP.length - 1).toFixed(1)}; vec3 c = uRamp[0]; for (int i = 1; i < ${RAMP.length}; i++) c = mix(c, uRamp[i], clamp(q - float(i - 1), 0.0, 1.0)); return c; }
  float crest(vec3 p) { float w = 0.5 + 0.5 * cos(6.28318 * (distance(p, uSrc) - uT * ${SPEED}) / uLen); return w * w * w; }
`
const FLOOR_V = COMMON + /* glsl */ `
  uniform float uLift; varying vec3 vP;
  void main() {
    vec3 p = position; float v = level(dbmAt(p.xz));
    p.y += uLift * v * crest(vec3(p.x, uSrc.y, p.z));
    vP = p; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`
const FLOOR_F = COMMON + /* glsl */ `
  uniform sampler2D uMask; uniform vec4 uBox; uniform float uWaves; varying vec3 vP;
  void main() {
    float m = texture2D(uMask, (vP.xz - uBox.xy) * uBox.zw).r;
    if (m < 0.02) discard;
    float v = level(dbmAt(vP.xz)), c = crest(vec3(vP.x, uSrc.y, vP.z)) * uWaves * smoothstep(0.0, 0.5, v);
    vec3 col = ramp(v);
    col = mix(col, vec3(1.0), c * 0.55);
    gl_FragColor = vec4(col, m * (0.8 + 0.2 * c));
    #include <colorspace_fragment>
  }`
const SHELL_V = /* glsl */ `
  varying vec3 vP, vN;
  void main() { vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; vN = normalize(position); gl_Position = projectionMatrix * viewMatrix * p; }`
const SHELL_F = COMMON + /* glsl */ `
  uniform vec3 uAxes[8]; uniform int uN; uniform float uFade; uniform vec3 uEye; uniform bool uFlat; varying vec3 vP, vN;
  void main() {
    if (vP.y < 0.04) discard;
    vec2 q = (vP.xz - uGrid.xy) * uGrid.zw;
    float in01 = smoothstep(0.0, 0.05, min(min(q.x, q.y), min(1.0 - q.x, 1.0 - q.y)));
    if (in01 <= 0.0) discard;
    float v = level(dbmAt(vP.xz)), gain = 1.0;
    if (uN > 0) { gain = 0.0; for (int i = 0; i < 8; i++) { if (i >= uN) break; float c = min(1.0, abs(dot(uAxes[i], vN))), s = sqrt(1.0 - c * c), f = s < 0.02 ? 0.0 : cos(1.5708 * c) / s; gain += f * f; } gain /= float(uN); }
    vec3 eye = uFlat ? uEye : normalize(uEye - vP);
    float rim = pow(1.0 - abs(dot(eye, vN)), 2.2);
    float a = (0.07 + 0.75 * rim) * smoothstep(0.08, 0.75, v) * (0.15 + 0.85 * gain) * uFade * in01 * (1.0 - smoothstep(${(CEILING * 0.75).toFixed(2)}, ${(CEILING + 0.15).toFixed(2)}, vP.y));
    gl_FragColor = vec4(mix(ramp(v), vec3(1.0), 0.45), min(a, 0.8));
    #include <colorspace_fragment>
  }`

function useSignalTexture(f: Field) {
  const tex = useMemo(() => {
    const px = new Uint8Array(f.nx * f.nz * 4)
    for (let i = 0; i < f.dbm.length; i++) { px[i * 4] = Math.max(0, Math.min(255, ((f.dbm[i] - LOW) / SPAN) * 255)); px[i * 4 + 3] = 255 }
    const t = new THREE.DataTexture(px, f.nx, f.nz)
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true
    return t
  }, [f])
  useEffect(() => () => tex.dispose(), [tex])
  return tex
}

type Share = Record<'uMap' | 'uGrid' | 'uRamp' | 'uSrc' | 'uT' | 'uLen', THREE.IUniform>

/** The coloured floor. In 3D the waves lift it a little, like rings on water. */
function FloorMap({ share, plan2d }: { share: Share; plan2d: boolean }) {
  const scene = useWifiScene(), waves = useUI((s) => s.wifi.waves), low = useUI((s) => s.quality === 'low') || isTouch
  const [x0, z0, x1, z1] = scene.box, w = x1 - x0, d = z1 - z0
  const mask = useMemo(() => { // the rooms, drawn fine, so that the edge is clean
    const k = Math.min(48, 1600 / Math.max(w, d)), c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(d * k)
    const g = c.getContext('2d')!; g.fillStyle = '#fff'
    for (const r of scene.rooms) { g.beginPath(); r.full.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](((x - x0) / w) * c.width, ((z - z0) / d) * c.height)); g.fill() }
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter
    return t
  }, [scene, x0, z0, w, d])
  const geo = useMemo(() => { const n = plan2d || low ? 1 : 22; return new THREE.PlaneGeometry(w, d, Math.ceil(w * n), Math.ceil(d * n)).rotateX(-Math.PI / 2).translate(x0 + w / 2, 0.02, z0 + d / 2) }, [w, d, x0, z0, plan2d, low])
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: FLOOR_V, fragmentShader: FLOOR_F, transparent: true, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { ...share, uMask: { value: null }, uBox: { value: new THREE.Vector4() }, uWaves: { value: 1 }, uLift: { value: 0 } } }), [share])
  useEffect(() => {
    const u = mat.uniforms
    u.uMask.value = mask; u.uBox.value.set(x0, z0, 1 / w, 1 / d); u.uWaves.value = waves ? 1 : 0; u.uLift.value = waves && !plan2d && !low ? 0.11 : 0
  }, [mat, mask, x0, z0, w, d, waves, plan2d, low])
  useEffect(() => () => mask.dispose(), [mask])
  useEffect(() => () => geo.dispose(), [geo])
  useEffect(() => () => mat.dispose(), [mat])
  return <mesh geometry={geo} material={mat} raycast={noHit} renderOrder={-1} /> // first: the glass walls and furniture are drawn over it, the floor under it is not
}

/** Waves in the air: they grow from the router, take the colour of the signal where they are, and are strongest where the antennas send. */
function Shells({ share, r, reach, dark }: { share: Share; r: Router; reach: number; dark: boolean }) {
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const mats = useMemo(() => Array.from({ length: SHELLS }, () => new THREE.ShaderMaterial({ vertexShader: SHELL_V, fragmentShader: SHELL_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { ...share, uAxes: { value: Array.from({ length: 8 }, () => new THREE.Vector3(0, 1, 0)) }, uN: { value: 0 }, uFade: { value: 0 }, uEye: { value: new THREE.Vector3() }, uFlat: { value: false } } })), [share])
  useEffect(() => () => mats.forEach((q) => q.dispose()), [mats])
  useEffect(() => {
    const axes = antennaAxes(r)
    for (const q of mats) { axes.slice(0, 8).forEach((a, i) => q.uniforms.uAxes.value[i].set(...a)); q.uniforms.uN.value = Math.min(8, axes.length); q.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending }
  }, [mats, r, dark])
  useFrame(({ camera }) => {
    const len = share.uLen.value as number, gap = Math.max(1, Math.round(reach / SHELLS / len)) * len, all = gap * SHELLS // on every n-th ring of the floor
    mats.forEach((q, i) => {
      const d = (share.uT.value * SPEED + i * gap) % all, o = refs.current[i]
      o?.scale.setScalar(Math.max(0.01, d))
      q.uniforms.uFade.value = Math.min(1, d / 0.5) * Math.min(1, (all - d) / 1.2)
      const flat = (camera as THREE.OrthographicCamera).isOrthographicCamera
      q.uniforms.uFlat.value = flat
      if (flat) camera.getWorldDirection(q.uniforms.uEye.value).negate(); else q.uniforms.uEye.value.copy(camera.position)
    })
  })
  return <>{mats.map((q, i) => <mesh key={i} ref={(o) => { refs.current[i] = o }} position={[r.x, r.y, r.z]} material={q} raycast={noHit} renderOrder={14 + i} frustumCulled={false}><sphereGeometry args={[1, 72, 48]} /></mesh>)}</>
}

/** The router with its antennas as they are set, a little larger than life. Drag it over the floor. */
function RouterModel({ r, plan2d }: { r: Router; plan2d: boolean }) {
  const get = useThree((s) => s.get), [hov, setHov] = useState(false), dragging = useUI((s) => !!s.wifi.drag), scene = useWifiScene()
  const grab = (e: ThreeEvent<PointerEvent>) => {
    if (useUI.getState().wifi.place || e.button > 0) return
    e.stopPropagation()
    const [x0, z0, x1, z1] = scene.box
    floorDrag(get(), e.nativeEvent, r.y, (dx, dz) => useUI.getState().setWifiView({ drag: { x: Math.max(x0, Math.min(x1, r.x + dx)), z: Math.max(z0, Math.min(z1, r.z + dz)) } }), () => {
      const d = useUI.getState().wifi.drag
      if (d) useStore.getState().setWifi({ x: Math.round(d.x * 100) / 100, z: Math.round(d.z * 100) / 100, y: r.y, rot: r.rot })
      useUI.getState().setWifiView({ drag: null })
    })
  }
  useEffect(() => { document.body.style.cursor = dragging ? 'grabbing' : hov ? 'grab' : ''; return () => { document.body.style.cursor = '' } }, [hov, dragging])
  const n = r.ants.length, w = Math.max(0.2, 0.05 * n + 0.06), k = plan2d ? 2 : 1.5, top = { transparent: true, depthTest: !plan2d } // transparent: drawn after the map and the glass walls
  return (<>
    {!plan2d && <mesh position={[r.x, r.y / 2, r.z]} raycast={noHit} renderOrder={18}><cylinderGeometry args={[0.006, 0.006, r.y, 8]} /><meshBasicMaterial color="#2563eb" transparent opacity={0.7} /></mesh>}
    {!plan2d && <mesh position={[r.x, 0.14, r.z]} rotation={[-Math.PI / 2, 0, 0]} raycast={noHit} renderOrder={18}><ringGeometry args={[0.1, 0.13, 36]} /><meshBasicMaterial color="#2563eb" transparent opacity={0.8} side={THREE.DoubleSide} /></mesh>}
    <group position={[r.x, plan2d ? CEILING + 0.4 : r.y, r.z]} rotation={[0, r.rot, 0]} scale={k * (hov || dragging ? 1.12 : 1)}>
      <mesh renderOrder={20}><boxGeometry args={[w, 0.035, 0.14]} /><meshStandardMaterial color="#20262f" roughness={0.45} {...top} /></mesh>
      <mesh position={[0, 0.004, 0.071]} renderOrder={21}><boxGeometry args={[w * 0.6, 0.006, 0.002]} /><meshBasicMaterial color="#3ee07f" toneMapped={false} {...top} /></mesh>
      {r.ants.map((a, i) => (
        <group key={i} position={[n > 1 ? -w / 2 + 0.03 + (i * (w - 0.06)) / (n - 1) : 0, 0.015, -0.062]} rotation={[0, 0, (-a * Math.PI) / 180]}>
          <mesh position={[0, 0.09, 0]} renderOrder={20}><capsuleGeometry args={[0.0075, 0.17, 4, 10]} /><meshStandardMaterial color="#2c3440" roughness={0.5} {...top} /></mesh>
        </group>
      ))}
      <mesh visible={false} onPointerDown={grab} onPointerOver={(e) => { e.stopPropagation(); setHov(true) }} onPointerOut={() => setHov(false)}><sphereGeometry args={[isTouch ? 0.3 : 0.2, 10, 8]} /><meshBasicMaterial /></mesh>
    </group>
    <Html center position={[r.x, plan2d ? CEILING + 0.4 : r.y + 0.52, plan2d ? r.z - 0.42 : r.z]} style={{ pointerEvents: 'none' }} zIndexRange={[12, 0]}><div className="lbl net">Router{hov && !dragging ? ' · drag me' : ''}</div></Html>
  </>)
}

/** Follows the pointer with the signal under it; while the router is being placed, the next click puts it there. */
function Probe({ f, r }: { f: Field; r: Router }) {
  const band = useUI((s) => s.wifi.band), place = useUI((s) => s.wifi.place), drag = useUI((s) => !!s.wifi.drag), scene = useWifiScene(), [at, setAt] = useState<[number, number] | null>(null)
  const [x0, z0, x1, z1] = scene.box, show = at && !drag && at[0] > x0 && at[0] < x1 && at[1] > z0 && at[1] < z1
  const dbm = show ? f.dbm[Math.round((at[1] - f.z0) / f.step) * f.nx + Math.round((at[0] - f.x0) / f.step)] : 0
  const put = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return
    setAt([e.point.x, e.point.z]) // a tap on a phone
    if (!place) return
    e.stopPropagation()
    const c = (v: number, a: number, b: number) => Math.round(Math.max(a, Math.min(b, v)) * 100) / 100
    useStore.getState().setWifi({ x: c(e.point.x, x0, x1), z: c(e.point.z, z0, z1), y: r.y, rot: r.rot })
    useUI.getState().setWifiView({ place: false })
  }
  return (<>
    <mesh ref={(o) => { o?.updateMatrixWorld() }} rotation={[-Math.PI / 2, 0, 0]} position={[(x0 + x1) / 2, 0.02, (z0 + z1) / 2]} onClick={put} onPointerMove={(e) => setAt([e.point.x, e.point.z])} onPointerOut={() => setAt(null)}>
      <planeGeometry args={[40, 40]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
    {show && (<group position={[at[0], 0.16, at[1]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={noHit} renderOrder={22}><ringGeometry args={[0.07, 0.1, 28]} /><meshBasicMaterial color="#ffffff" depthTest={false} transparent toneMapped={false} /></mesh>
      <Html position={[0, 0, 0]} style={{ pointerEvents: 'none', transform: 'translate(14px, -50%)' }} zIndexRange={[14, 13]}><div className="lbl net wifi-tip">{place ? <b>Put the router here</b> : <><b>{Math.round(dbm)} dBm · {levelOf(dbm).label}</b><span>about {speed(dbm, r, band)} Mbit/s</span></>}</div></Html>
    </group>)}
  </>)
}

/** Wi-Fi mode: signal map on the floor, moving waves, the router and the best places for it. */
export function WifiView({ plan2d, dark }: { plan2d: boolean; dark: boolean }) {
  const view = useUI((s) => s.wifi), low = useUI((s) => s.quality === 'low'), r = useRouter(), f = useField(view.band), tex = useSignalTexture(f), scene = useWifiScene(), invalidate = useThree((s) => s.invalidate)
  const share = useMemo<Share>(() => ({ uMap: { value: null }, uGrid: { value: new THREE.Vector4() }, uRamp: { value: RAMP.map((c) => new THREE.Color(c)) }, uSrc: { value: new THREE.Vector3() }, uT: { value: 2.2 }, uLen: { value: 1 } }), [])
  useEffect(() => {
    share.uMap.value = tex
    share.uGrid.value.set(f.x0 - f.step / 2, f.z0 - f.step / 2, 1 / (f.nx * f.step), 1 / (f.nz * f.step)) // texel centres are on the grid points
    share.uSrc.value.set(r.x, r.y, r.z); share.uLen.value = LENGTH[view.band]
    invalidate()
  }, [share, tex, f, r, view.band, invalidate])
  const gl = useThree((s) => s.gl), frame = useRef(0), moving = view.play && view.waves
  useFrame((_, dt) => {
    if (!moving) return
    share.uT.value += Math.min(dt, 0.05); invalidate()
    gl.shadowMap.autoUpdate = false; if (frame.current++ % 12 === 0) gl.shadowMap.needsUpdate = true // the waves cast no shadow: only a door that opens needs a new one now and then
  }, -1)
  useEffect(() => () => { gl.shadowMap.autoUpdate = true; gl.shadowMap.needsUpdate = true }, [gl, moving])
  const [x0, z0, x1, z1] = scene.box, reach = Math.max(...[[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => Math.hypot(x - r.x, z - r.z)))
  return (
    <group>
      <FloorMap share={share} plan2d={plan2d} />
      {view.waves && !plan2d && !low && <Shells share={share} r={r} reach={reach} dark={dark} />}
      <RouterModel r={r} plan2d={plan2d} />
      <Probe f={f} r={r} />
      {view.best?.list.map((b, i) => Math.hypot(b.x - r.x, b.z - r.z) > 0.15 && (
        <Html key={i} center position={[b.x, plan2d ? CEILING : b.y, b.z]} zIndexRange={[13, 0]}><button className="wifi-pin" title={'Put the router here: ' + b.on} onClick={() => useStore.getState().setWifi({ x: b.x, z: b.z, y: b.y, rot: b.rot })}>{i + 1}</button></Html>
      ))}
    </group>
  )
}
