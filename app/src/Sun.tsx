import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import * as THREE from 'three'
import { useStore } from './store'
import { useUI } from './ui/uiStore'
import { clock, sunDay, sunPosition, sunVector } from './lib/sun'
import { Outside, SkyDome, Studio, SunLight, type EnvId } from './Outside'

const mix = (stops: [number, string][], v: number) => {
  let i = 0
  while (i < stops.length - 2 && v > stops[i + 1][0]) i++
  const [a, ca] = stops[i], [b, cb] = stops[i + 1], t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return '#' + new THREE.Color(ca).lerp(new THREE.Color(cb), t).getHexString()
}
const step = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Everything about the light at the chosen moment. */
export function useSunNow() {
  const place = useUI((s) => s.sunPlace), day = useUI((s) => s.sunDay), hour = useUI((s) => s.sunHour)
  const north = useStore((s) => s.north) ?? 0
  return useMemo(() => {
    const pos = sunPosition({ place, day, hour }), a = pos.alt, up = a > -0.8, dir = sunVector(pos, north)
    const moon: [number, number, number] = [-dir[0] * 0.5, 0.8, -dir[2] * 0.5]
    const env: EnvId = a < -6 ? 'night' : a < 7 ? 'sunset' : 'day'
    return {
      pos, dir, env,
      // the sun is strong against the light of the sky, so that its patches on the floor stand out;
      // below the horizon a faint moon takes over; at the change both are dark
      live: up ? { dir, color: mix([[0, '#ff7a35'], [6, '#ffb071'], [16, '#ffe0b8'], [35, '#fff4e4']], a), power: 6.5 * step(-0.8, 8, a) } : { dir: moon, color: '#8ea6e0', power: 0.5 * step(-3, -9, a) },
      hemi: 0.2 + 0.42 * step(-8, 14, a), envI: 0.05 + 0.3 * step(-7, 16, a),
      top: mix([[-12, '#8fa3d6'], [-2, '#b9bfe0'], [4, '#f3dcc8'], [16, '#f6f9ff']], a),
      fog: mix([[-12, '#0c1322'], [-5, '#2b3350'], [0, '#c98f78'], [6, '#eec8a8'], [16, '#d9e6f0']], a),
      sky: ([[[-12, '#39445c'], [-4, '#5d6486'], [1, '#e2b397'], [8, '#f3e3d0'], [18, '#f6f7f8']], [[-12, '#1f2738'], [-4, '#3d4564'], [1, '#b98d86'], [8, '#e3d6c9'], [18, '#e6e9ec']], [[-12, '#10151f'], [-4, '#222840'], [1, '#6d6678'], [8, '#b9b6b8'], [18, '#c9cfd6']]] as [number, string][][]).map((s) => mix(s, Math.round(a * 2) / 2)).join(),
    }
  }, [place, day, hour, north])
}

type Size = { cx: number; cz: number; fw: number; fh: number }

/** Light, sky and background of the sun simulation (takes the place of the chosen time of day). */
export function SunScene({ cx, cz, fw, fh, quality, street, flat2d, indoor }: Size & { quality: 'low' | 'med' | 'high'; street: boolean; flat2d: boolean; indoor: boolean /* standing in a room */ }) {
  const s = useSunNow(), scene = useThree((t) => t.scene), gl = useThree((t) => t.gl)
  const envI = s.envI * (indoor ? 1.5 : 1)
  useFrame(() => { scene.environmentIntensity = envI }) // every frame: <Environment> writes its own value when it loads
  useEffect(() => { gl.shadowMap.needsUpdate = true }, [gl, s])
  return (<>
    <hemisphereLight args={[s.top, '#d8d0c5', s.hemi * (indoor ? 1.6 : 1) + (quality === 'low' ? 0.5 * step(-7, 16, s.pos.alt) : 0)]} />
    <SunLight env="day" cx={cx} cz={cz} quality={quality} live={s.live} />
    {street ? (<><SkyDome env={s.env} dir={s.dir} fog={s.fog} /><Outside env={s.env} cx={cx} cz={cz} fw={fw} fh={fh} /></>)
      : <Studio cx={cx} cz={cz} fw={fw} fh={fh} dark={s.pos.alt < -2} plain={flat2d} sky={s.sky} />}
  </>)
}

function compassTexture(dark: boolean) {
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N
  const g = c.getContext('2d')!, ink = dark ? '235,238,245' : '40,46,56'
  g.translate(N / 2, N / 2)
  g.strokeStyle = `rgba(${ink},.45)`; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 452, 0, 7); g.stroke()
  for (let i = 0; i < 72; i++) { g.save(); g.rotate((i * 5 * Math.PI) / 180); g.strokeStyle = `rgba(${ink},${i % 9 ? 0.35 : 0.8})`; g.lineWidth = i % 9 ? 2 : 5; g.beginPath(); g.moveTo(0, -452); g.lineTo(0, i % 9 ? -438 : i % 18 ? -428 : -424); g.stroke(); g.restore() }
  g.textAlign = 'center'; g.textBaseline = 'middle'
  for (const [i, t] of ['N', 'E', 'S', 'W'].entries()) {
    g.save(); g.rotate((i * Math.PI) / 2); g.translate(0, -482)
    if (!i) { g.fillStyle = '#e5383b'; g.beginPath(); g.moveTo(0, 58 - 26); g.lineTo(-24, 58 + 24); g.lineTo(24, 58 + 24); g.fill() }
    g.fillStyle = i ? `rgba(${ink},.9)` : '#e5383b'; g.font = '700 46px system-ui, sans-serif'; g.fillText(t, 0, 0)
    g.restore()
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

/** Compass around the flat, the path of the sun on that day and the sun itself. */
export function SunPath({ cx, cz, fw, fh, flat2d }: Size & { flat2d: boolean }) {
  const place = useUI((s) => s.sunPlace), day = useUI((s) => s.sunDay)
  const north = useStore((s) => s.north) ?? 0
  const now = useSunNow(), R = Math.hypot(fw, fh) / 2 + 1.15, dark = now.pos.alt < 2
  const ring = useMemo(() => compassTexture(dark), [dark])
  useEffect(() => () => ring.dispose(), [ring])
  const { path, hours } = useMemo(() => {
    const { rise, set } = sunDay(place, day), a = rise ?? 0, b = set ?? 24, at = (hour: number) => { const v = sunVector(sunPosition({ place, day, hour }), north); return [v[0] * R, Math.max(0, v[1]) * R, v[2] * R] as [number, number, number] }
    return { path: Array.from({ length: 65 }, (_, i) => at(a + ((b - a) * i) / 64)), hours: Array.from({ length: 23 }, (_, i) => i + 1).filter((h) => h > a + 0.3 && h < b - 0.3).map((h) => ({ h, p: at(h) })) }
  }, [place, day, north, R])
  const p = now.dir.map((v) => v * R) as [number, number, number], ball = useRef<THREE.Group>(null)
  useFrame(({ camera }) => ball.current?.quaternion.copy(camera.quaternion))
  const halo = useMemo(() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 8, 64, 64, 64); r.addColorStop(0, 'rgba(255,220,130,.95)'); r.addColorStop(0.3, 'rgba(255,200,90,.45)'); r.addColorStop(1, 'rgba(255,190,80,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c) }, [])
  return (
    <group position={[cx, 0, cz]}>
      <group rotation={[0, (-north * Math.PI) / 180, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.2, 0]} raycast={() => {}} renderOrder={1}><planeGeometry args={[R * 2.265, R * 2.265]} /><meshBasicMaterial map={ring} transparent depthWrite={false} toneMapped={false} fog={false} /></mesh>
      </group>
      <Line points={path} color="#f2a531" lineWidth={2} transparent opacity={0.6} raycast={() => {}} />
      {hours.map(({ h, p: q }) => (<group key={h} position={q}>
        <mesh raycast={() => {}}><sphereGeometry args={[h % 3 ? 0.035 : 0.06, 12, 8]} /><meshBasicMaterial color="#f2a531" toneMapped={false} fog={false} /></mesh>
        {h % 3 === 0 && !flat2d && <Html center position={[0, 0.3, 0]} zIndexRange={[4, 0]} style={{ pointerEvents: 'none' }}><div className="sun-h">{clock(h)}</div></Html>}
      </group>))}
      {now.pos.alt > -0.8 && (
        <group position={p}>
          <mesh raycast={() => {}}><sphereGeometry args={[0.24, 24, 16]} /><meshBasicMaterial color="#ffd257" toneMapped={false} fog={false} /></mesh>
          <group ref={ball}><mesh raycast={() => {}}><planeGeometry args={[1.9, 1.9]} /><meshBasicMaterial map={halo} transparent depthWrite={false} toneMapped={false} fog={false} /></mesh></group>
        </group>
      )}
    </group>
  )
}
