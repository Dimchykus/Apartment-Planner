import { useEffect, useMemo, useState } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import * as THREE from 'three'
import { flat, m } from './plan'
import { useStore } from './store'
import { isTouch, useUI } from './ui/uiStore'
import { addZone, patchZone } from './heatActions'
import { floorDrag } from './floorDrag'
import { areaOf, inside, layHeat, moveCorner, moveSide, moveZone, rect, valid, type HeatLayout } from './lib/floorHeat'
import { COLORS, type NetPlan, type V3 } from './lib/nets'

type V = [number, number]
const noHit = () => {}, pairs = (pts: V3[]) => pts.slice(1).flatMap((p, i) => [pts[i], p])
const ready = (o: THREE.Mesh | null) => { o?.updateMatrixWorld() }
/** A click on an area or a handle must not reach the floor under it, where it would take the selection away. */
const keep = (e: ThreeEvent<MouseEvent>) => { if (useUI.getState().net.edit === 'select' && !useUI.getState().net.place) e.stopPropagation() }
const r5 = (v: number) => Math.round(v * 20) / 20

/** The filled shape of an area. */
function Shape({ pts, opacity, color = COLORS.heat, down }: { pts: V[]; opacity: number; color?: string; down?: (e: ThreeEvent<PointerEvent>) => void }) {
  const geo = useMemo(() => new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)))), [pts])
  useEffect(() => () => geo.dispose(), [geo])
  return (
    <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.022, 0]} geometry={geo} renderOrder={6} raycast={down ? THREE.Mesh.prototype.raycast : noHit /* leaving the prop out would not bring the rays back */} onPointerDown={down} onClick={down && keep}
      onPointerOver={down && (() => { document.body.style.cursor = 'move' })} onPointerOut={down && (() => { document.body.style.cursor = '' })}>
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  )
}

/** The heating cable as it lies, loop by loop. */
function Cable({ lay, dim }: { lay: HeatLayout; dim: boolean }) {
  const pts = useMemo(() => lay.loops.flatMap((l) => pairs(l.map(([x, z]) => [x, 0.03, z] as V3))), [lay])
  return pts.length ? <Line segments points={pts} color={COLORS.heat} lineWidth={2.6} transparent opacity={dim ? 0.12 : 1} depthWrite={false} renderOrder={7} raycast={noHit} /> : null
}

/** A round handle at a corner, a bar in the middle of a side. */
function Handle({ x, z, turn, grab }: { x: number; z: number; turn?: number; grab: (e: ThreeEvent<PointerEvent>) => void }) {
  const [hov, setHov] = useState(false), side = turn !== undefined, k = (isTouch ? 1.5 : 1) * (hov ? 1.25 : 1), mat = (c: string) => <meshBasicMaterial color={c} depthTest={false} transparent toneMapped={false} side={THREE.DoubleSide} />
  return (
    <group position={[x, 0.05, z]} rotation={[0, -(turn ?? 0), 0]} scale={k}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={30} raycast={noHit}>{side ? <planeGeometry args={[0.2, 0.08]} /> : <circleGeometry args={[0.075, 28]} />}{mat('#ffffff')}</mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={31} raycast={noHit}>{side ? <planeGeometry args={[0.16, 0.045]} /> : <circleGeometry args={[0.05, 28]} />}{mat('#2563eb')}</mesh>
      <mesh visible={false} onPointerDown={grab} onClick={keep} onPointerOver={(e) => { e.stopPropagation(); setHov(true); document.body.style.cursor = 'pointer' }} onPointerOut={() => { setHov(false); document.body.style.cursor = '' }}><sphereGeometry args={[0.13, 10, 8]} /><meshBasicMaterial /></mesh>
    </group>
  )
}

/** Draws the floor heating of the plan; in its editing mode the areas can be drawn, moved and stretched. */
export function FloorHeat({ plan, dim }: { plan: NetPlan; dim: (room: string | null) => boolean }) {
  const edit = useUI((s) => s.net.edit), sel = useUI((s) => s.net.zone), placing = useUI((s) => !!s.net.place), setNet = useUI((s) => s.setNet), furniture = useStore((s) => s.furniture)
  const get = useThree((s) => s.get), [draft, setDraft] = useState<{ id: string; pts: V[] } | null>(null)
  useEffect(() => () => { document.body.style.cursor = '' }, [])
  /** Changes the shape while the pointer is down, saves it once when it is let go. */
  const pull = (e: ThreeEvent<PointerEvent>, id: string, to: (dx: number, dz: number) => V[]) => {
    if (useUI.getState().net.place || useUI.getState().net.edit !== 'select' || e.button > 0) return
    e.stopPropagation(); setNet({ zone: id, point: null })
    let last: V[] | null = null
    floorDrag(get(), e.nativeEvent, 0.03, (dx, dz) => { last = to(dx, dz); setDraft({ id, pts: last }) }, (moved) => { if (moved && last) patchZone(id, { pts: last }); setDraft(null) })
  }
  return (<>
    {plan.heat.map((h, i) => {
      const own = draft?.id === h.zone.id, pts = own ? draft.pts : h.zone.pts, t = plan.points.find((q) => q.id === 'thermo:' + h.room)
      const lay = own ? layHeat({ ...h.zone, pts }, plan.heatRooms, furniture, t && [t.x, t.z], plan.heat.slice(0, i).map((q) => q.zone.pts)) : h
      const on = !!edit && sel === h.zone.id, faint = !edit && dim(h.room), c: V = [(Math.min(...pts.map((p) => p[0])) + Math.max(...pts.map((p) => p[0]))) / 2, (Math.min(...pts.map((p) => p[1])) + Math.max(...pts.map((p) => p[1]))) / 2]
      return (
        <group key={h.zone.id}>
          <Shape pts={pts} opacity={faint ? 0.03 : on ? 0.3 : edit ? 0.18 : 0.12} down={edit ? (e) => pull(e, h.zone.id, (dx, dz) => moveZone(h.zone.pts, dx, dz)) : undefined} />
          <Cable lay={lay} dim={faint} />
          {!own && h.leads.map((l, k) => <Line key={k} points={l} color="#8c2f0d" lineWidth={3} transparent opacity={faint ? 0.12 : 1} depthWrite={false} renderOrder={8} raycast={noHit} />)}
          {!own && h.sensor && !faint && <mesh position={h.sensor} rotation={[-Math.PI / 2, 0, 0]} renderOrder={9} raycast={noHit}><circleGeometry args={[0.04, 20]} /><meshBasicMaterial color="#1c7ed6" depthTest={false} transparent toneMapped={false} /></mesh>}
          {edit && <Line points={[...pts, pts[0]].map(([x, z]) => [x, 0.035, z] as V3)} color={on ? '#2563eb' : COLORS.heat} lineWidth={on ? 3 : 1.8} dashed={!on} dashSize={0.1} gapSize={0.06} depthTest={false} transparent renderOrder={28} raycast={noHit} />}
          {edit && <Html center position={[c[0], 0.06, c[1]]} style={{ pointerEvents: 'none' }} zIndexRange={[12, 0]}><div className="lbl net heat">{lay.area ? `${lay.area.toFixed(1)} m² · ${lay.watts} W` : 'No free floor here'}</div></Html>}
          {on && edit === 'select' && !placing && (<>
            {pts.map((p, k) => { const q = pts[(k + 1) % pts.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.45 && <Handle key={'s' + k} x={(p[0] + q[0]) / 2} z={(p[1] + q[1]) / 2} turn={Math.atan2(q[1] - p[1], q[0] - p[0])} grab={(e) => pull(e, h.zone.id, (dx, dz) => moveSide(h.zone.pts, k, dx, dz))} /> })}
            {pts.map((p, k) => <Handle key={k} x={p[0]} z={p[1]} grab={(e) => pull(e, h.zone.id, (dx, dz) => moveCorner(h.zone.pts, k, h.zone.pts[k][0] + dx, h.zone.pts[k][1] + dz))} />)}
          </>)}
        </group>
      )
    })}
    {edit && !placing && <DrawFloor key={edit} plan={plan} />}
  </>)
}

/** The floor under the pointer while an area is drawn. */
function DrawFloor({ plan }: { plan: NetPlan }) {
  const tool = useUI((s) => s.net.edit), setNet = useUI((s) => s.setNet), get = useThree((s) => s.get), [pts, setPts] = useState<V[]>([]), [at, setAt] = useState<V | null>(null)
  const roomHere = (p: V) => plan.heatRooms.find((r) => inside(p[0], p[1], r.poly)), over = at && tool === 'room' ? roomHere(at) : null
  const close = (l: V[]) => { setPts([]); if (valid(l)) addZone(l, plan.heatRooms); else useUI.getState().showToast('That shape is too small, or its sides cross') }
  /** Corners fall on a 5 cm grid, and nearly straight sides become straight. */
  const snap = (p: V): V => { const a = pts.at(-1), f = pts[0], q: V = [r5(p[0]), r5(p[1])]; for (const c of [f, a]) if (c) { if (Math.abs(p[0] - c[0]) < 0.12) q[0] = c[0]; else if (Math.abs(p[1] - c[1]) < 0.12) q[1] = c[1] } return q }
  const home = (p: V) => pts.length > 2 && Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < 0.2
  useEffect(() => {
    if (tool !== 'shape') return
    const h = (e: KeyboardEvent) => { if (e.key === 'Enter' && pts.length > 2) close(pts); else if (e.key === 'Backspace' && pts.length) setPts(pts.slice(0, -1)) }
    addEventListener('keydown', h)
    return () => removeEventListener('keydown', h)
  })
  const down = (e: ThreeEvent<PointerEvent>) => {
    if (tool !== 'rect' || e.button > 0) return
    e.stopPropagation()
    const a: V = [e.point.x, e.point.z]
    let r: V[] | null = null
    floorDrag(get(), e.nativeEvent, 0.01, (_dx, _dz, x, z) => { r = rect(a, [x, z]); setPts(r) }, (moved) => {
      setPts([])
      if (moved && r) { if (areaOf(r) >= 0.2) addZone(r, plan.heatRooms); else useUI.getState().showToast('That area is too small') }
      else { const z = plan.heat.find((h) => inside(a[0], a[1], h.zone.pts)); if (z) setNet({ zone: z.zone.id, edit: 'select' }) } // a click on an area selects it
    })
  }
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return
    const p: V = [e.point.x, e.point.z]
    if (tool === 'select') return setNet({ zone: null })
    e.stopPropagation()
    if (tool === 'shape') { if (home(p)) close(pts); else setPts([...pts, snap(p)]) }
    if (tool === 'room') { const r = roomHere(p); if (r) addZone(r.poly.map(([x, z]) => [x, z]), plan.heatRooms); else useUI.getState().showToast('Click inside a room') }
  }
  const line = tool === 'shape' && at && pts.length ? [...pts, home(at) ? pts[0] : snap(at)] : tool === 'rect' && pts.length ? [...pts, pts[0]] : null, area = line && pts.length > 2 ? areaOf(tool === 'rect' ? pts : line) : 0
  return (<>
    <mesh ref={ready} rotation={[-Math.PI / 2, 0, 0]} position={[m(flat.imgW) / 2, tool === 'select' ? 0.005 : 0.04, m(flat.imgH) / 2]} onPointerDown={down} onClick={click} onPointerMove={tool === 'select' ? undefined : (e) => setAt([e.point.x, e.point.z])} onPointerOut={() => setAt(null)}>
      <planeGeometry args={[60, 60]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
    {over && <Shape pts={over.poly} opacity={0.25} color="#2563eb" />}
    {tool === 'rect' && pts.length > 2 && <Shape pts={pts} opacity={0.25} color="#2563eb" />}
    {line && <Line points={line.map(([x, z]) => [x, 0.05, z] as V3)} color="#2563eb" lineWidth={3} depthTest={false} transparent renderOrder={32} raycast={noHit} />}
    {tool === 'shape' && pts.map((p, i) => <mesh key={i} position={[p[0], 0.05, p[1]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={33} raycast={noHit}><circleGeometry args={[i || pts.length < 3 ? 0.05 : 0.09, 24]} /><meshBasicMaterial color={i || pts.length < 3 ? '#2563eb' : '#16a34a'} depthTest={false} transparent toneMapped={false} /></mesh>)}
    {at && (tool === 'rect' || tool === 'shape') && <mesh position={[at[0], 0.05, at[1]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={34} raycast={noHit}><ringGeometry args={[0.05, 0.075, 28]} /><meshBasicMaterial color="#2563eb" depthTest={false} transparent toneMapped={false} /></mesh>}
    {at && area > 0.05 && <Html position={[at[0], 0.05, at[1]]} style={{ pointerEvents: 'none', transform: 'translate(14px, 8px)' }} zIndexRange={[14, 13]}><div className="lbl net">{area.toFixed(1)} m²</div></Html>}
  </>)
}
