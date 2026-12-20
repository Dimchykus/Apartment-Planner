import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import * as THREE from 'three'
import { CEILING } from './plan'
import { isTouch, useUI } from './ui/uiStore'
import { advance, placeAc, simStamp, theSim, useClimate, useClimateLive } from './climateRun'
import type { Conditions, Grid } from './lib/climate'
import { HEAT, HEAT_SPAN, heatFrom, heatPos } from './lib/climateRamp'
import { roomMask } from './lib/roomMask'
import { useStore } from './store'
import { Icon } from './ui/Icon'

const noHit = () => {}
const RAMP = HEAT.map((c) => new THREE.Color(c))

const FLOOR_V = /* glsl */ `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const FLOOR_F = /* glsl */ `
  uniform sampler2D uMap, uMask, uSun; uniform vec4 uGrid, uBox; uniform vec3 uRamp[${HEAT.length}]; uniform float uFrom; varying vec2 vP;
  void main() {
    float m = texture2D(uMask, (vP - uBox.xy) * uBox.zw).r;
    if (m < 0.02) discard;
    float t = texture2D(uMap, (vP - uGrid.xy) * uGrid.zw).r, q = clamp((t - uFrom) / ${HEAT_SPAN.toFixed(1)}, 0.0, 1.0) * ${(HEAT.length - 1).toFixed(1)};
    vec3 c = uRamp[0]; for (int i = 1; i < ${HEAT.length}; i++) c = mix(c, uRamp[i], clamp(q - float(i - 1), 0.0, 1.0));
    float w = fwidth(t), line = 1.0 - smoothstep(0.0, 1.3, abs(fract(t - 0.5) - 0.5) / max(w, 1e-4)); // a thin line at every whole degree
    c = mix(c, vec3(0.08), line * 0.22 * (1.0 - smoothstep(0.15, 0.6, w)));
    float sun = clamp(texture2D(uSun, (vP - uGrid.xy) * uGrid.zw).r, 0.0, 1.0), stripe = smoothstep(0.35, 0.65, abs(fract((vP.x + vP.y) * 5.0) - 0.5) * 2.0);
    c = mix(c, vec3(1.0, 0.78, 0.16), sun * (0.35 + 0.45 * stripe)); // patches of sunlight: yellow stripes
    gl_FragColor = vec4(c, m * 0.92);
    #include <colorspace_fragment>
  }`

/** The floor in the colours of the temperature. */
function HeatMap({ grid }: { grid: Grid }) {
  const [x0, z0, x1, z1] = grid.box, w = x1 - x0, d = z1 - z0
  const { tex, data, near, sunTex, sunData } = useMemo(() => {
    const n = grid.nx * grid.nz, layer = () => { const data = new Uint16Array(n), tex = new THREE.DataTexture(data, grid.nx, grid.nz, THREE.RedFormat, THREE.HalfFloatType); tex.magFilter = tex.minFilter = THREE.LinearFilter; return { data, tex } }, { data, tex } = layer(), sun = layer()
    // cells in the walls and outside show the nearest room, so that the colours reach the edge
    const near = Int32Array.from({ length: n }, (_, k) => { if (grid.room[k] >= 0) return k; for (const o of [1, -1, grid.nx, -grid.nx, grid.nx + 1, grid.nx - 1, -grid.nx + 1, -grid.nx - 1]) if (grid.room[k + o] >= 0) return k + o; return -1 })
    return { tex, data, near, sunTex: sun.tex, sunData: sun.data }
  }, [grid])
  const mask = useMemo(() => roomMask(grid.rooms, grid.box), [grid])
  const geo = useMemo(() => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x0 + w / 2, 0.02, z0 + d / 2), [w, d, x0, z0])
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: FLOOR_V, fragmentShader: FLOOR_F, transparent: true, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uMap: { value: tex }, uMask: { value: mask }, uSun: { value: sunTex }, uGrid: { value: new THREE.Vector4(grid.x0, grid.z0, 1 / (grid.nx * grid.h), 1 / (grid.nz * grid.h)) }, uBox: { value: new THREE.Vector4(x0, z0, 1 / w, 1 / d) }, uRamp: { value: RAMP }, uFrom: { value: 0 } } }), [tex, sunTex, mask, grid, x0, z0, w, d])
  useEffect(() => () => { tex.dispose(); sunTex.dispose(); mask.dispose() }, [tex, sunTex, mask])
  useEffect(() => () => geo.dispose(), [geo])
  useEffect(() => () => mat.dispose(), [mat])
  const seen = useRef(-1), lit = useRef<unknown>(null)
  useFrame(() => {
    const s = theSim()
    if (!s || s.g !== grid) return
    mat.uniforms.uFrom.value = heatFrom(s.c.mode)
    const y = useUI.getState().climate.y, now = simStamp() + y / 10
    if (seen.current === now) return
    seen.current = now
    const layers = grid.rooms.map((r, i) => (r.open ? 0 : s.layer(i)))
    for (let k = 0; k < data.length; k++) { const q = near[k]; data[k] = THREE.DataUtils.toHalfFloat(q < 0 ? 0 : s.T[q] + (grid.rooms[grid.room[q]].open ? 0 : s.lift(q, y, layers[grid.room[q]]))) }
    tex.needsUpdate = true
    if (lit.current === s.light) return
    lit.current = s.light
    for (let k = 0; k < sunData.length; k++) sunData[k] = THREE.DataUtils.toHalfFloat(s.light.beam[k] / (grid.h * grid.h) / 260)
    sunTex.needsUpdate = true
  })
  return <mesh geometry={geo} material={mat} raycast={noHit} renderOrder={-1} />
}

const TRAIL = 9
/** The moving air: short ribbons that drift with it, in the colour of its temperature. Cold air sinks to the floor, warm air is blown down and rises again. */
function Air({ grid, cond, plan2d }: { grid: Grid; cond: Conditions; plan2d: boolean }) {
  const low = useUI((s) => s.quality === 'low') || isTouch, N = low ? 260 : 800
  const st = useMemo(() => {
    const pos = new Float32Array(N * TRAIL * 6), col = new Float32Array(N * TRAIL * 8), idx = new Uint32Array(N * (TRAIL - 1) * 6)
    for (let i = 0, q = 0; i < N; i++) for (let t = 0; t < TRAIL - 1; t++) { const a = (i * TRAIL + t) * 2; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], q); q += 6 }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(new THREE.BufferAttribute(idx, 1))
    return { pos, col, geo, x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N), age: new Float32Array(N), life: new Float32Array(N), jet: new Int16Array(N).fill(-1), hist: new Float32Array(N * TRAIL * 3), clock: 0 }
  }, [N])
  useEffect(() => () => st.geo.dispose(), [st])
  const air = useMemo(() => grid.rooms.filter((r) => !r.open).flatMap((r) => r.cells), [grid])
  useFrame((_, raw) => {
    const s = theSim(), dt = Math.min(raw, 0.05)
    if (!s || s.g !== grid || !air.length) return
    const { pos, col, hist } = st, kind = cond.mode === 'cool' ? -1 : 1, jets = s.jets.filter((j) => !j.u.off), shift = (st.clock += dt) > 0.045
    const gaps = grid.panes.filter((p) => p.state && p.back < 0), hot = s.warmers.filter((q) => !q.floor && q.watts > 120).flatMap((q) => cond.rads.filter((r) => r.id === q.id)), all = jets.length + gaps.length + hot.length
    if (shift) st.clock = 0
    const c = new THREE.Color()
    for (let i = 0; i < N; i++) {
      if (st.age[i] >= st.life[i]) { // a new one: most come out of the units
        const j = all && Math.random() < 0.62 ? Math.floor(Math.random() * all) : -1, gap = gaps[j - jets.length], rad = hot[j - jets.length - gaps.length]
        st.jet[i] = j; st.age[i] = 0; st.life[i] = 3 + Math.random() * 4
        if (gap) { const o = (Math.random() - 0.5) * gap.sash + (gap.sash - gap.w) / 2; st.x[i] = gap.x + gap.u[0] * o + gap.n[0] * (gap.off + 0.1); st.z[i] = gap.z + gap.u[1] * o + gap.n[1] * (gap.off + 0.1); st.y[i] = gap.y0 + (cond.out < s.meanOf(gap.room) ? 0.45 : 1) * Math.random() * (gap.y1 - gap.y0) } // cold air comes in below
        else if (rad) { const o = (Math.random() - 0.5) * rad.w, f = rad.d / 2 + 0.03; st.x[i] = rad.x + Math.sin(rad.rot) * f + Math.cos(rad.rot) * o; st.z[i] = rad.z + Math.cos(rad.rot) * f - Math.sin(rad.rot) * o; st.y[i] = 0.35 + Math.random() * 0.4 }
        else if (j >= 0) { const u = jets[j].u, o = (Math.random() - 0.5) * u.w * 0.85, f = u.d / 2 + 0.06 + Math.random() * 0.1; st.x[i] = u.x + Math.sin(u.rot) * f + Math.cos(u.rot) * o; st.z[i] = u.z + Math.cos(u.rot) * f - Math.sin(u.rot) * o; st.y[i] = u.y + 0.02 }
        else { const k = air[Math.floor(Math.random() * air.length)]; st.x[i] = grid.x0 + ((k % grid.nx) + Math.random()) * grid.h; st.z[i] = grid.z0 + (Math.floor(k / grid.nx) + Math.random()) * grid.h; st.y[i] = 0.3 + Math.random() * 1.9 }
        for (let t = 0; t < TRAIL; t++) hist.set([st.x[i], st.y[i], st.z[i]], (i * TRAIL + t) * 3)
      }
      const here = s.at(st.x[i], st.z[i], st.y[i]), age = (st.age[i] += dt)
      if (!here || here.room.open) { st.age[i] = st.life[i]; col.fill(0, i * TRAIL * 8, (i + 1) * TRAIL * 8); continue }
      const k = Math.floor((st.z[i] - grid.z0) / grid.h) * grid.nx + Math.floor((st.x[i] - grid.x0) / grid.h), [vx, vz] = s.wind(k), from = st.jet[i], j = from >= 0 ? jets[from] : undefined, gap = gaps[from - jets.length], rises = from >= jets.length + gaps.length
      const nx = st.x[i] + vx * dt * 1.7, nz = st.z[i] + vz * dt * 1.7, there = Math.floor((nz - grid.z0) / grid.h) * grid.nx + Math.floor((nx - grid.x0) / grid.h), dk = there - k
      // walls stop it
      const ok = !dk || (Math.abs(dk) === 1 ? grid.fx[Math.max(k, there)] : Math.abs(dk) === grid.nx ? grid.fz[Math.max(k, there)] : 0) > 0
      if (ok) { st.x[i] = nx; st.z[i] = nz } else st.age[i] += dt * 4
      const goal = gap ? (cond.out < here.t ? 0.2 : 2.2) : rises ? 2.45 : !j ? st.y[i] : kind < 0 ? 0.25 : age < 1.6 ? 0.3 : 2.35
      st.y[i] += (goal - st.y[i]) * Math.min(1, dt * (gap || rises ? 0.6 : kind < 0 ? 0.55 : age < 1.6 ? 1.1 : 0.4))
      if (shift) hist.copyWithin((i * TRAIL + 1) * 3, i * TRAIL * 3, ((i + 1) * TRAIL - 1) * 3)
      hist[i * TRAIL * 3] = st.x[i]; hist[i * TRAIL * 3 + 1] = st.y[i]; hist[i * TRAIL * 3 + 2] = st.z[i]
      const t = here.t + (j ? kind * Math.min(9, j.watts / 260) * Math.exp(-age / 1.3) : gap ? (cond.out - here.t) * Math.exp(-age / 1.6) : rises ? 9 * Math.exp(-age / 1.5) : 0), q = heatPos(t, cond.mode) * (RAMP.length - 1), a = Math.min(RAMP.length - 2, Math.floor(q))
      c.copy(RAMP[a]).lerp(RAMP[a + 1], q - a)
      const show = Math.min(1, age / 0.3) * Math.min(1, Math.max(0, st.life[i] - age) / 0.8) * Math.min(1, (rises || gap ? 0.75 : 0.15) + here.speed * 5), fat = plan2d ? 0.016 : 0.012
      for (let n = 0; n < TRAIL; n++) {
        const h = (i * TRAIL + n) * 3, b = (i * TRAIL + Math.min(TRAIL - 1, n + 1)) * 3, f = (i * TRAIL + Math.max(0, n - 1)) * 3
        let dx = hist[f] - hist[b], dz = hist[f + 2] - hist[b + 2]
        if (Math.abs(dx) + Math.abs(dz) < 0.004) { dx = 0.7; dz = 0.7 } // straight up: the ribbon still needs a width
        const L = Math.hypot(dx, dz), g = fat * (1 - n / TRAIL), v = (i * TRAIL + n) * 2, y = plan2d ? 0.2 : hist[h + 1]
        pos.set([hist[h] - (dz / L) * g, y, hist[h + 2] + (dx / L) * g, hist[h] + (dz / L) * g, y, hist[h + 2] - (dx / L) * g], v * 3)
        const al = show * (1 - n / (TRAIL - 1)) * 0.95
        col.set([c.r, c.g, c.b, al, c.r, c.g, c.b, al], v * 4)
      }
    }
    st.geo.attributes.position.needsUpdate = true; st.geo.attributes.color.needsUpdate = true
  })
  return <mesh geometry={st.geo} frustumCulled={false} raycast={noHit} renderOrder={15}><meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} /></mesh>
}

const deg = (t: number) => t.toFixed(1) + '°'
/** Temperatures written on the floor, about one to every square metre. */
function Numbers({ grid }: { grid: Grid }) {
  const spots = useMemo(() => {
    const out: [number, number][] = [], gap = isTouch ? 1.5 : 1.15
    for (const r of grid.rooms) {
      if (r.open) continue
      const xs = r.full.map((p) => p[0]), zs = r.full.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, d = Math.max(...zs) - z0, nx = Math.max(1, Math.round(w / gap)), nz = Math.max(1, Math.round(d / gap)), mine = new Set(r.cells)
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = x0 + (w * (i + 0.5)) / nx, z = z0 + (d * (j + 0.5)) / nz, k = Math.floor((z - grid.z0) / grid.h) * grid.nx + Math.floor((x - grid.x0) / grid.h); if ([0, 2, -2, 2 * grid.nx, -2 * grid.nx].every((o) => mine.has(k + o))) out.push([x, z]) }
    }
    return out
  }, [grid])
  const els = useRef<(HTMLDivElement | null)[]>([]), last = useRef(0)
  const write = () => { const s = theSim(), y = useUI.getState().climate.y; if (s?.g === grid) spots.forEach(([x, z], i) => { const e = els.current[i], v = s.at(x, z, y); if (e && v) { const t = deg(v.t); if (e.textContent !== t) e.textContent = t } }) }
  useFrame(() => { const t = performance.now(); if (t - last.current > 300) { last.current = t; write() } })
  return <>{spots.map(([x, z], i) => <Html key={x + ',' + z} center position={[x, 0.06, z]} style={{ pointerEvents: 'none' }} zIndexRange={[8, 0]}><div ref={(e) => { els.current[i] = e }} className="clim-n" /></Html>)}</>
}

/** The units on the walls, with what they are set to. */
function Units({ cond, plan2d }: { cond: Conditions; plan2d: boolean }) {
  const live = useClimateLive((s) => s.units)
  return <>{cond.units.map((u) => {
    const l = live.find((q) => q.id === u.id), works = !u.off && !!l && l.watts > 120
    return (
      <group key={u.id} position={[u.x, plan2d ? CEILING + 0.2 : u.y, u.z]} rotation={[0, u.rot, 0]}>
        <mesh position={[0, 0.15, 0]} renderOrder={20} raycast={noHit}><boxGeometry args={[u.w, plan2d ? 0.02 : 0.28, u.d]} /><meshStandardMaterial color="#f4f6f8" roughness={0.4} transparent depthTest={!plan2d} /></mesh>
        <mesh position={[0, 0.05, u.d / 2 + 0.003]} renderOrder={21} raycast={noHit}><boxGeometry args={[u.w * 0.8, 0.018, 0.004]} /><meshBasicMaterial color={u.off ? '#8a929c' : cond.mode === 'cool' ? '#3f8fe0' : '#e2703a'} toneMapped={false} transparent depthTest={!plan2d} /></mesh>
        <Html center position={[0, 0.5, 0]} style={{ pointerEvents: 'none' }} zIndexRange={[13, 0]}><div className={'lbl net ' + (u.off ? '' : cond.mode === 'cool' ? 'clim-cool' : 'clim-heat')}>{u.off ? 'Off' : `${u.target}°${works ? '' : l?.room === null ? ' · outside' : ' · resting'}`}</div></Html>
      </group>
    )
  })}</>
}

/** Radiators that work, and the areas of floor heating. */
function Warm({ cond, plan2d }: { cond: Conditions; plan2d: boolean }) {
  const live = useClimateLive((s) => s.warmers), zones = useStore((s) => s.nets.heat), kw = (w: number) => (w / 1000).toFixed(1) + ' kW'
  return (<>
    {cond.rads.map((r) => {
      const w = live.find((q) => q.id === r.id)?.watts ?? 0, on = r.on && w > 60
      return (
        <group key={r.id} position={[r.x, plan2d ? CEILING + 0.2 : 0.45, r.z]} rotation={[0, r.rot, 0]}>
          <mesh renderOrder={20} raycast={noHit}><boxGeometry args={[r.w, plan2d ? 0.02 : 0.58, r.d + 0.01]} /><meshStandardMaterial color={on ? '#ff9a6b' : '#eceff2'} emissive={on ? '#c2410c' : '#000'} emissiveIntensity={on ? Math.min(0.9, w / 1400) : 0} roughness={0.5} transparent opacity={0.9} depthTest={!plan2d} /></mesh>
          {on && <Html center position={[0, plan2d ? 0 : 0.48, 0]} style={{ pointerEvents: 'none' }} zIndexRange={[12, 0]}><div className="lbl net clim-heat small">{kw(w)}</div></Html>}
        </group>
      )
    })}
    {zones?.map((z) => <Line key={z.id} points={[...z.pts, z.pts[0]].map(([x, q]) => [x, 0.035, q] as [number, number, number])} color="#e8590c" lineWidth={2} dashed dashSize={0.12} gapSize={0.08} depthTest={false} transparent renderOrder={16} raycast={noHit} />)}
  </>)
}

const feels = (t: number, v: number, mode: string) => (v > 0.3 && mode === 'cool' ? 'cold draught' : t < 18 ? 'cold' : t < (mode === 'cool' ? 21.5 : 20) ? 'cool' : t <= 25.5 ? 'pleasant' : t < 28 ? 'warm' : 'hot')
/** The temperature under the pointer; while a unit is being placed the next click hangs it on the nearest wall. */
function Probe({ grid, cond }: { grid: Grid; cond: Conditions }) {
  const place = useUI((s) => s.climate.place), [at, setAt] = useState<[number, number] | null>(null), box = useRef<HTMLDivElement>(null), [x0, z0, x1, z1] = grid.box
  const write = () => {
    const s = theSim(), v = at && s?.g === grid ? s.at(at[0], at[1], useUI.getState().climate.y) : null
    if (box.current) { box.current.style.display = v || place ? '' : 'none'; if (v && !place) box.current.innerHTML = `<b>${deg(v.t)}C · ${v.room.open ? 'street' : feels(v.t, v.speed, cond.mode)}</b><span>air ${v.speed < 0.05 ? 'still' : v.speed.toFixed(2) + ' m/s'}</span>` }
  }
  useFrame(write)
  const put = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return
    setAt([e.point.x, e.point.z])
    if (!place) return
    e.stopPropagation()
    if (placeAc(e.point.x, e.point.z, place)) useUI.getState().setClimateView({ place: null })
    else useUI.getState().showToast('Click inside a room with a free piece of wall')
  }
  return (<>
    <mesh ref={(o) => { o?.updateMatrixWorld() }} rotation={[-Math.PI / 2, 0, 0]} position={[(x0 + x1) / 2, 0.02, (z0 + z1) / 2]} onClick={put} onPointerMove={(e) => setAt([e.point.x, e.point.z])} onPointerOut={() => setAt(null)}>
      <planeGeometry args={[40, 40]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
    {at && (<group position={[at[0], 0.12, at[1]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={noHit} renderOrder={22}><ringGeometry args={[0.07, 0.1, 28]} /><meshBasicMaterial color="#1b222c" depthTest={false} transparent toneMapped={false} /></mesh>
      <Html style={{ pointerEvents: 'none', transform: 'translate(14px, -50%)' }} zIndexRange={[15, 14]}>{place ? <div className="lbl net wifi-tip"><b>On the nearest wall</b></div> : <div ref={box} className="lbl net wifi-tip" />}</Html>
    </group>)}
  </>)
}

/** Where the sun stands, at the edge of the flat. */
function SunMark({ grid, cond, plan2d }: { grid: Grid; cond: Conditions; plan2d: boolean }) {
  const pos = useClimateLive((s) => s.sun), [x0, z0, x1, z1] = grid.box, a = ((pos.az + cond.north) * Math.PI) / 180, R = Math.hypot(x1 - x0, z1 - z0) / 2 + 0.5
  if (pos.alt < 0 || cond.sun === 0) return null
  return <Html center position={[(x0 + x1) / 2 + Math.sin(a) * R, plan2d ? 0.1 : 0.2 + Math.min(3, Math.tan((pos.alt * Math.PI) / 180) * 1.5), (z0 + z1) / 2 - Math.cos(a) * R]} style={{ pointerEvents: 'none' }} zIndexRange={[9, 0]}><div className="clim-sun"><Icon n="sun" size={17} />{Math.round(pos.alt)}°</div></Html>
}

/** Climate mode: temperature map, moving air, numbers on the floor and the air conditioners. */
export function ClimateView({ plan2d }: { plan2d: boolean }) {
  const { grid, cond } = useClimate(), flow = useUI((s) => s.climate.flow), play = useUI((s) => s.climate.play), numbers = useUI((s) => s.climate.numbers), invalidate = useThree((s) => s.invalidate), gl = useThree((s) => s.gl), busy = useClimateLive((s) => s.busy), time = useClimateLive((s) => s.time), moving = flow || play, n = useRef(0)
  useEffect(() => { invalidate() }, [grid, cond, busy, time, invalidate])
  useFrame((_, dt) => {
    advance(dt)
    if (!moving) return
    invalidate()
    gl.shadowMap.autoUpdate = false; if (n.current++ % 12 === 0) gl.shadowMap.needsUpdate = true // nothing here casts a shadow; only a door that opens needs a new one
  }, -1)
  useEffect(() => () => { gl.shadowMap.autoUpdate = true; gl.shadowMap.needsUpdate = true }, [gl, moving])
  return (
    <group>
      <HeatMap grid={grid} />
      {flow && <Air grid={grid} cond={cond} plan2d={plan2d} />}
      {numbers && <Numbers grid={grid} />}
      <Units cond={cond} plan2d={plan2d} />
      <Warm cond={cond} plan2d={plan2d} />
      <SunMark grid={grid} cond={cond} plan2d={plan2d} />
      <Probe grid={grid} cond={cond} />
    </group>
  )
}
