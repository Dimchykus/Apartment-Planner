import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { useStore } from './store'
import { sizeOf, CATALOG, type Furn } from './catalog'
import { ACTS, pet, type Being } from './lib/life'
import { roomAt } from './lib/lifeWorld'
import { attach, facesWall, wallOfItem } from './lib/cutaway'
import { PersonFigure, PetFigure, type Figure } from './lifeFigure'
import { advance, order, SPEEDS, theLife, useLife, useLifeWorld } from './lifeRun'

const noHit = () => {}

/** A click on furniture opens the list of what the chosen resident can do there. */
export function pickItem(ids: string[]) {
  const s = theLife(), l = useLife.getState(), who = s?.beings.find((b) => b.id === l.sel && !pet(b)) ?? s?.beings.find((b) => !pet(b) && !b.away) ?? s?.beings.find((b) => !pet(b)), id = who && ids.find((q) => s!.options(who, q).length)
  useLife.setState(id && who ? { menu: l.menu === id ? null : id, sel: who.id } : { menu: null })
}

/** Residents, their labels, running screens, the ways on the floor. */
export function LifeView({ walk, plan2d }: { walk: boolean; plan2d: boolean }) {
  useLifeWorld()
  const play = useLife((s) => s.play), trail = useLife((s) => s.trail), ids = useLife((s) => s.list.map((b) => b.id).join()), version = useLife((s) => s.version)
  const { invalidate, scene, gl, controls } = useThree(), figures = useRef(new Map<string, Figure>()), group = useRef<THREE.Group>(null), chairs = useRef(new Map<string, { o: THREE.Object3D; k: number }>())

  useEffect(() => { // where nothing else drives the canvas: 30 frames a second are plenty for people
    if (!play) return
    const id = setInterval(() => invalidate(), 1000 / 30)
    return () => clearInterval(id)
  }, [play, invalidate])
  useEffect(() => { invalidate() }, [ids, trail, version, invalidate])
  useEffect(() => { // the figures and the moved chairs go with this view
    const f = figures.current, c = chairs.current
    return () => {
      f.forEach((q) => { q.root.removeFromParent(); q.dispose() }); f.clear()
      const items = useStore.getState().furniture
      c.forEach(({ o }, id) => { const q = items.find((x) => x.id === id); if (q) { o.position.x = q.x; o.position.z = q.z } }); c.clear()
      gl.shadowMap.autoUpdate = true; gl.shadowMap.needsUpdate = true
    }
  }, [gl])

  useFrame((_, dt) => {
    gl.shadowMap.autoUpdate = false // drawn again when the sun has moved (SunScene) or a wall goes down, not for every step of a person
    advance(dt)
    const s = theLife(), g = group.current, l = useLife.getState()
    if (!s || !g) return
    const d = l.play ? Math.min(dt, 0.1) : 0, pace = l.fast ? 3 : SPEEDS.find((q) => q.v === l.speed)?.pace ?? 1, map = figures.current
    for (const b of s.beings) {
      let f = map.get(b.id)
      if (f && f.root.userData.look !== b.r) { f.root.removeFromParent(); f.dispose(); map.delete(b.id); f = undefined } // new clothes
      if (!f) { f = pet(b) ? new PetFigure(b) : new PersonFigure(b); f.root.userData = { look: b.r, being: b.id }; map.set(b.id, f); g.add(f.root) }
      if (f instanceof PersonFigure) f.talking = b.hello > s.t
      f.update(b, d, pace)
    }
    for (const [id, f] of map) if (!s.beings.some((b) => b.id === id)) { f.root.removeFromParent(); f.dispose(); map.delete(id) }
    slide(chairs.current, s.beings, scene, d)
    if (l.follow && l.sel && !walk) {
      const b = s.beings.find((q) => q.id === l.sel), c = controls as unknown as { target?: THREE.Vector3; object?: THREE.Camera; update?: () => void } | null
      if (b && !b.away && c?.target && c.object) { const k = 1 - Math.exp(-3 * Math.min(dt, 0.1)), dx = (b.x - c.target.x) * k, dz = (b.z - c.target.z) * k; c.target.x += dx; c.target.z += dz; c.object.position.x += dx; c.object.position.z += dz; c.update?.() }
    }
  }, -1)

  const click = (e: { object: THREE.Object3D; delta: number; stopPropagation: () => void }) => {
    let o: THREE.Object3D | null = e.object; while (o && !o.userData.being) o = o.parent
    if (!o || !o.visible || e.delta > 5) return
    e.stopPropagation(); const id = o.userData.being as string; useLife.setState((l) => ({ sel: l.sel === id ? null : id, menu: null }))
  }
  return (<>
    <group ref={group} onClick={click} />
    {ids.split(',').filter(Boolean).map((id) => <Label key={id} id={id} figures={figures.current} walk={walk} />)}
    <Screens />
    <Menu />
    {trail && <Trail plan2d={plan2d} />}
  </>)
}

/** Chairs at a table are pulled out for whoever sits down, and pushed back afterwards. Only the picture moves, not the flat. */
function slide(map: Map<string, { o: THREE.Object3D; k: number }>, beings: Being[], scene: THREE.Scene, dt: number) {
  const items = theLife()!.w.items, used = new Map(beings.filter((b) => (b.phase === 'in' || b.phase === 'act') && !b.away && b.step?.spot.chair).map((b) => [b.step!.spot.chair!.id, b.step!.spot.chair!]))
  for (const id of used.keys()) if (!map.has(id)) { let o: THREE.Object3D | undefined; scene.traverse((q) => { if (q.userData.furnId === id) o ??= q }); if (o) map.set(id, { o, k: 0 }) }
  for (const [id, c] of map) {
    const q = items.get(id), to = used.get(id)
    if (!q || !c.o.parent) { map.delete(id); continue }
    if (to) c.o.userData.pull = [to.x, to.z]
    c.k += Math.max(-dt * 3, Math.min(dt * 3, (to ? 1 : 0) - c.k))
    const [x, z] = (c.o.userData.pull as [number, number] | undefined) ?? [q.x, q.z]
    c.o.position.x = q.x + (x - q.x) * c.k; c.o.position.z = q.z + (z - q.z) * c.k
    if (!to && c.k <= 0) map.delete(id)
  }
}

/** What somebody is doing, over the head; with the name for the chosen one. */
function Label({ id, figures, walk }: { id: string; figures: Map<string, Figure>; walk: boolean }) {
  const b = useLife((s) => s.list.find((q) => q.id === id)), on = useLife((s) => s.sel === id), labels = useLife((s) => s.labels), g = useRef<THREE.Group>(null), el = useRef<HTMLDivElement>(null), show = !!b && !b.away && (labels || on)
  useFrame(({ camera }) => {
    const f = figures.get(id), s = theLife(), q = s?.beings.find((x) => x.id === id); if (!f || !s || !q || !g.current) return
    g.current.position.set(q.x, q.y + f.height() + 0.12, q.z)
    if (el.current) el.current.style.visibility = walk && roomAt(s.w, q.x, q.z) !== roomAt(s.w, camera.position.x, camera.position.z) ? 'hidden' : '' // on foot there is a wall in between
  })
  return <group ref={g}><Html center zIndexRange={[7, 0]} style={{ pointerEvents: 'none' }}>{show && <div ref={el} className={'life-lbl' + (on ? ' on' : '')}><i>{b.icon}</i>{on && <span><b>{b.r.name}</b>{b.text}</span>}</div>}</Html></group>
}

/** A TV somebody is watching flickers. */
function Screens() {
  const on = useLife((s) => s.screens), furniture = useStore((s) => s.furniture), list = useMemo(() => furniture.filter((q) => on.split(',').includes(q.id)), [on, furniture])
  return <>{list.map((q) => <Screen key={q.id} q={q} />)}</>
}
const HUES = ['#7fb4ff', '#ffd9a8', '#9be8c2', '#f7a6b5', '#cfd8ff', '#ffe98f', '#86c5ff']
function Screen({ q }: { q: Furn }) {
  const mat = useRef<THREE.MeshBasicMaterial>(null), n = useRef(0), next = useMemo(() => new THREE.Color(HUES[0]), []), s = sizeOf(q), c = CATALOG[q.type], kx = s.w / c.w, ky = s.h / c.h, kz = s.d / c.d
  const [w, h, y, z] = q.type === 'tvUnit' ? [1.26, 0.71, 0.893, -0.03] : q.type === 'projectorScreen' ? [2.02, 1.1, 0.625, 0.016] : [1.18, 0.674, 0.353, 0.024]
  useFrame((_, dt) => { if (!useLife.getState().play || !mat.current) return; n.current -= dt; if (n.current < 0) { n.current = 0.4 + Math.random() * 2; next.set(HUES[Math.floor(Math.random() * HUES.length)]).multiplyScalar(0.7 + Math.random() * 0.5) } mat.current.color.lerp(next, Math.min(1, dt * 7)) })
  return (
    <group ref={attach(wallOfItem(q), 'on')} position={[q.x, q.y ?? 0, q.z]} rotation={[0, q.rot + (facesWall(q) ? Math.PI : 0), 0]}>
      <mesh position={[0, y * ky, z * kz + 0.004]} raycast={noHit}><planeGeometry args={[w * kx, h * ky]} /><meshBasicMaterial ref={mat} transparent opacity={0.55} toneMapped={false} /></mesh>
    </group>
  )
}

/** The menu of a clicked piece of furniture. */
function Menu() {
  const id = useLife((s) => s.menu), sel = useLife((s) => s.sel), q = useStore((s) => s.furniture.find((f) => f.id === id)), sim = theLife(), b = sim?.beings.find((x) => x.id === sel)
  if (!q || !sim || !b) return null
  return (
    <Html center position={[q.x, (q.y ?? 0) + Math.min(1.6, sizeOf(q).h) + 0.2, q.z]} zIndexRange={[30, 20]}>
      <div className="life-menu" role="menu" aria-label={CATALOG[q.type].label} onPointerDown={(e) => e.stopPropagation()}>
        <b>{b.r.name}</b>
        {sim.options(b, q.id).map((a) => <button key={a} role="menuitem" onClick={() => order(a, q.id)}><i>{ACTS[a].icon}</i>{ACTS[a].name}</button>)}
      </div>
    </Html>
  )
}

/** Where people walk: the more often, the brighter. */
function Trail({ plan2d }: { plan2d: boolean }) {
  const w = theLife()?.w, last = useRef(-1), tex = useMemo(() => { if (!w) return null; const t = new THREE.DataTexture(new Uint8Array(w.nx * w.nz * 4), w.nx, w.nz); t.magFilter = t.minFilter = THREE.LinearFilter; return t }, [w])
  useEffect(() => () => tex?.dispose(), [tex])
  useFrame(() => {
    const s = theLife()
    if (!s || !tex || s.w !== w || (last.current >= 0 && Math.abs(s.t - last.current) < 5)) return
    last.current = s.t
    const v = s.stats.trail, d = tex.image.data as Uint8Array, { nx, nz } = s.w, max = Math.max(4, v.reduce((a, b) => Math.max(a, b), 0))
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let q = 0, n = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const k = (j + y) * nx + i + x; if (j + y >= 0 && j + y < nz && i + x >= 0 && i + x < nx) { q += v[k] * (x || y ? 1 : 3); n += x || y ? 1 : 3 } }
      const a = Math.min(1, Math.sqrt(q / n / max) * 1.5), k = (j * nx + i) * 4
      d[k] = 255; d[k + 1] = 190 - a * 150; d[k + 2] = 40; d[k + 3] = a < 0.06 ? 0 : 50 + a * 180
    }
    tex.needsUpdate = true
  })
  if (!w || !tex) return null
  return <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[1, -1, 1]} position={[w.x0 + (w.nx * w.h) / 2, plan2d ? 0.04 : 0.028, w.z0 + (w.nz * w.h) / 2]} raycast={noHit} renderOrder={2}><planeGeometry args={[w.nx * w.h, w.nz * w.h]} /><meshBasicMaterial map={tex} transparent depthWrite={false} toneMapped={false} side={THREE.DoubleSide} /></mesh>
}
