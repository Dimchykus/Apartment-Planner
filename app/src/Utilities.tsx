import { memo, useMemo, useState } from 'react'
import { Html, Line } from '@react-three/drei'
import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { CEILING, flat, m } from './plan'
import { useStore } from './store'
import { useUI, type NetView } from './ui/uiStore'
import { useNets } from './useNets'
import { FanGrille, Thermostat } from './Fittings'
import { FloorHeat } from './FloorHeat'
import { batteryUnit, inverterUnit } from './lib/panel'
import { COLORS, SOCKET_STEP, metres, type Layer, type NetPlan, type NetPoint, type Run, type V3 } from './lib/nets'

const CORES = ['#8a5a2b', '#2f7de1', '#9ccc1f'] // L brown, N blue, PE yellow-green
const LANE = 0.02 // cables that share a wall are drawn side by side
const layerOn = (n: NetView, l: Layer) => (l === 'cold' || l === 'hot' ? n.water : n[l])
const noHit = () => {}

/** Moves a run into its lane, but keeps its ends at the socket and at the panel. */
const shift = (pts: V3[], k: number): V3[] => (k ? [pts[0], ...pts.map(([x, y, z]) => [x + k, y - Math.abs(k) * 0.4, z + k] as V3), pts.at(-1)!] : pts)
const pairs = (pts: V3[]) => pts.slice(1).flatMap((p, i) => [pts[i], p])

/** All cables and pipes. Everything on one circuit is one object, so a whole flat is a few dozen lines. */
const Runs = memo(function Runs({ plan, view, faint }: { plan: NetPlan; view: NetView; faint: boolean /* the way of one point is shown over them */ }) {
  const lines = useMemo(() => {
    const by = new Map<string, { layer: Layer; line: string; color: string; size: string; runs: Run[] }>()
    for (const r of plan.runs) if (r.layer !== 'drain') { const k = r.line + r.size; const g = by.get(k) ?? { layer: r.layer, line: r.line, color: r.color, size: r.size, runs: [] }; g.runs.push(r); by.set(k, g) }
    const ids = [...new Set(plan.runs.filter((r) => r.layer === 'power' || r.layer === 'light' || r.layer === 'vent' || r.layer === 'heat' || r.layer === 'feed').map((r) => r.line))]
    const lane = (g: { layer: Layer; line: string }) => (g.layer === 'cold' ? -0.03 : g.layer === 'hot' ? 0.03 : g.layer === 'earth' ? 0.05 : (ids.indexOf(g.line) - (ids.length - 1) / 2) * LANE)
    return [...by.values()].map((g) => ({ ...g, key: g.line + g.size, lane: lane(g) }))
  }, [plan])
  return (<>
    {lines.filter((g) => layerOn(view, g.layer)).map((g) => {
      const sel = view.line === g.line, dim = !!view.line && !sel, pipe = g.layer === 'cold' || g.layer === 'hot'
      const width = (pipe ? (g.size === 'PEX 20' ? 5 : 3.5) : g.layer === 'feed' ? 4 : 2.4) * (sel ? 1.5 : 1)
      const wires = view.cores && !pipe && g.layer !== 'earth' ? CORES.slice(0, parseInt(g.size)).map((color, i) => ({ color, k: g.lane + (i - 1) * 0.007 })) : [{ color: g.color, k: g.lane }]
      return wires.map((w, i) => (
        <Line key={g.key + i + wires.length} segments points={g.runs.flatMap((r) => pairs(shift(r.pts, w.k)))} color={w.color} lineWidth={wires.length > 1 ? Math.max(1.4, width * 0.6) : width} transparent opacity={dim ? 0.1 : faint ? 0.22 : 1} depthWrite={false} renderOrder={sel ? 9 : 8} raycast={noHit} />
      ))
    })}
  </>)
})

const UP = new THREE.Vector3(0, 1, 0)
/** The sewer in its real thickness. Runs are stored from the riser outwards, the water goes the other way: the arrows show it. */
const Sewer = memo(function Sewer({ runs, dim }: { runs: Run[]; dim: boolean }) {
  const parts = useMemo(() => runs.flatMap((r) => {
    const rad = Number(r.size.replace(/\D/g, '')) / 2000
    return r.pts.slice(1).map((b, i) => {
      const a = new THREE.Vector3(...r.pts[i]), e = new THREE.Vector3(...b), dir = a.clone().sub(e), len = dir.length()
      return { key: r.id + ':' + i, rad, len, mid: a.clone().add(e).multiplyScalar(0.5), end: e, q: new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()), arrow: len > 0.45, flat: Math.abs(dir.y) < 0.5 }
    })
  }), [runs])
  const mat = <meshStandardMaterial color={COLORS.drain} roughness={0.45} transparent opacity={dim ? 0.08 : 0.95} depthWrite={!dim} />
  return (<>
    {parts.map((p) => (
      <group key={p.key}>
        <mesh position={p.mid} quaternion={p.q} raycast={noHit} renderOrder={7}><cylinderGeometry args={[p.rad, p.rad, p.len, 20]} />{mat}</mesh>
        <mesh position={p.end} raycast={noHit} renderOrder={7}><sphereGeometry args={[p.rad * 1.04, 16, 12]} />{mat}</mesh>
        {p.arrow && !dim && <mesh position={[p.mid.x, p.mid.y + (p.flat ? p.rad + 0.05 : 0), p.mid.z]} quaternion={p.q} raycast={noHit} renderOrder={13}><coneGeometry args={[0.04, 0.13, 14]} /><meshBasicMaterial color={COLORS.drain} depthTest={false} transparent toneMapped={false} /></mesh>}
      </group>
    ))}
  </>)
})

const KIND = { fan: COLORS.vent, thermo: COLORS.heat, socket: '#ffffff', outlet: '#ffe3b8', light: '#ffd24a', switch: '#e7ecf5', bond: COLORS.bond } as const

function Point({ q, color, sel, dim, label, plan2d }: { q: NetPoint; color: string; sel: boolean; dim: boolean; label: string | null; plan2d: boolean /* seen from above: lies flat in front of its wall, over everything */ }) {
  const [hov, setHov] = useState(false)
  const pick = (e: ThreeEvent<MouseEvent>) => { const u = useUI.getState(); if (u.net.place || e.delta > 5) return; e.stopPropagation(); u.setNet({ point: q.id, line: null }) }
  const wide = ((q.n ?? 1) - 1) * SOCKET_STEP
  const lamp = q.kind === 'light', mat = (c: string) => <meshBasicMaterial color={c} transparent opacity={dim ? 0.15 : 1} toneMapped={false} />
  return (
    <group position={plan2d && !lamp ? [q.x + q.nx * 0.12, CEILING + 0.3, q.z + q.nz * 0.12] : [q.x, q.y, q.z]} rotation={plan2d ? [-Math.PI / 2, 0, 0] : [0, Math.atan2(q.nx, q.nz), 0]} scale={sel || hov ? 1.35 : 1}>
      {q.kind === 'fan' ? <FanGrille dim={dim} /> : q.kind === 'thermo' ? <group scale={1.5}><Thermostat dim={dim} /></group> : lamp ? <mesh renderOrder={10}><sphereGeometry args={[0.055, 16, 12]} />{mat(KIND.light)}</mesh> : (<>
        <mesh renderOrder={10}><boxGeometry args={[0.12 + wide, 0.12, 0.016]} />{mat(color)}</mesh>
        <mesh renderOrder={11} position={[0, 0, 0.008]}><boxGeometry args={[0.088 + wide, 0.088, 0.016]} />{mat(KIND[q.kind])}</mesh>
        {q.kind === 'switch' ? <mesh renderOrder={12} position={[0, 0.012, 0.018]}><boxGeometry args={[0.05, 0.036, 0.008]} />{mat('#8fa0b8')}</mesh>
          : Array.from({ length: q.n ?? 1 }, (_, i) => (i - ((q.n ?? 1) - 1) / 2) * SOCKET_STEP).flatMap((x) => [-1, 1].map((s) => x + s * 0.018)).map((x) => <mesh key={x} renderOrder={12} position={[x, 0, 0.018]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.008, 0.008, 0.006, 10]} />{mat('#333a45')}</mesh>)}
      </>)}
      {sel && <mesh renderOrder={9}><sphereGeometry args={[0.12, 20, 14]} /><meshBasicMaterial color={color} transparent opacity={0.3} depthWrite={false} /></mesh>}
      <mesh visible={false} onClick={pick} onPointerOver={(e) => { e.stopPropagation(); setHov(true) }} onPointerOut={() => setHov(false)}><sphereGeometry args={[0.13, 8, 6]} /><meshBasicMaterial /></mesh>
      {(label || hov) && <Html center position={[0, plan2d ? 0.2 : 0.17, 0]} style={{ pointerEvents: 'none' }} zIndexRange={[12, 0]}><div className="lbl net">{label ?? q.name}</div></Html>}
    </group>
  )
}

/** A plain box on the wall: what is inside it is on its own page. */
function PanelBox({ plan }: { plan: NetPlan }) {
  const q = plan.panelAt, [hov, setHov] = useState(false), h = 0.12 + 0.15 * plan.panel.rows.length, w = 0.1 + plan.panel.slots * 0.0178
  return (
    <group position={[q.x, q.y, q.z]} rotation={[0, Math.atan2(q.nx, q.nz), 0]}
      onClick={(e) => { const u = useUI.getState(); if (u.net.place || e.delta > 5) return; e.stopPropagation(); u.setPage('panel') }}
      onPointerOver={(e) => { e.stopPropagation(); setHov(true); document.body.style.cursor = 'pointer' }} onPointerOut={() => { setHov(false); document.body.style.cursor = '' }}>
      <mesh renderOrder={10}><boxGeometry args={[w, h, 0.09]} /><meshStandardMaterial color={hov ? '#ffffff' : '#eceff3'} roughness={0.5} /></mesh>
      <mesh renderOrder={11} position={[0, 0, 0.047]}><boxGeometry args={[w - 0.04, h - 0.04, 0.006]} /><meshStandardMaterial color="#cfd6df" roughness={0.35} /></mesh>
      <mesh renderOrder={12} position={[w / 2 - 0.045, 0, 0.054]}><boxGeometry args={[0.012, 0.06, 0.01]} /><meshStandardMaterial color="#5a6472" /></mesh>
      <Html center position={[0, h / 2 + 0.14, 0]} style={{ pointerEvents: 'none' }} zIndexRange={[12, 0]}><div className="lbl net main">Panel{hov ? ' · click to open' : ''}</div></Html>
    </group>
  )
}

function InverterBox({ plan }: { plan: NetPlan }) {
  const q = plan.inverterAt, inv = plan.inverter
  if (!q || !inv) return null
  const I = inverterUnit(inv), B = batteryUnit(inv), under = q.y - I.h / 2, tag = { pointerEvents: 'none' } as const
  return (
    <group position={[q.x, 0, q.z]} rotation={[0, Math.atan2(q.nx, q.nz), 0]}>
      <group position={[0, q.y, I.d / 2]}>
        <mesh renderOrder={10}><boxGeometry args={[I.w, I.h, I.d]} /><meshStandardMaterial color="#f1f3f5" roughness={0.45} /></mesh>
        <mesh position={[0, I.h * 0.22, I.d / 2 + 0.002]} renderOrder={11}><boxGeometry args={[0.13, 0.085, 0.004]} /><meshBasicMaterial color="#12301f" /></mesh>
        <mesh position={[0, I.h * 0.22, I.d / 2 + 0.005]} renderOrder={12}><boxGeometry args={[0.08, 0.01, 0.003]} /><meshBasicMaterial color="#3ee07f" toneMapped={false} /></mesh>
        <mesh position={[0, -I.h / 2 + 0.048, 0]} renderOrder={11}><boxGeometry args={[I.w + 0.002, 0.1, I.d + 0.002]} /><meshStandardMaterial color="#3b434e" roughness={0.6} /></mesh>
      </group>
      {Array.from({ length: inv.batteries }, (_, i) => ( // on the floor, one in front of the other
        <group key={i} position={[0, B.h / 2, B.d / 2 + i * (B.d + 0.02)]}>
          <mesh renderOrder={10}><boxGeometry args={[B.w, B.h, B.d]} /><meshStandardMaterial color="#e9edf1" roughness={0.45} /></mesh>
          <mesh position={[0, B.h / 2 - 0.028, 0]} renderOrder={11}><boxGeometry args={[B.w + 0.002, 0.06, B.d + 0.002]} /><meshStandardMaterial color={COLORS.battery} roughness={0.5} /></mesh>
          {[0, 1, 2, 3].map((k) => <mesh key={k} position={[-0.054 + k * 0.036, B.h * 0.2, B.d / 2 + 0.002]} renderOrder={12}><boxGeometry args={[0.024, 0.06, 0.004]} /><meshBasicMaterial color="#2fc56d" toneMapped={false} /></mesh>)}
        </group>
      ))}
      {[[0.06, '#d92d2d'], [0.1, '#1b222c']].map(([x, c]) => <Line key={c} points={[[x as number, under, 0.08], [x as number, B.h, 0.08]]} color={c as string} lineWidth={4} raycast={noHit} />)}
      <Html center position={[0, q.y + I.h / 2 + 0.09, 0.1]} style={tag} zIndexRange={[12, 0]}><div className="lbl net">Inverter {inv.kw} kW</div></Html>
      <Html center position={[0, B.h * 0.3, B.d * inv.batteries + 0.05]} style={tag} zIndexRange={[12, 0]}><div className="lbl net bat">Battery {(inv.batteries * inv.kwh).toFixed(1)} kWh</div></Html>
    </group>
  )
}

/** Lets a click hit the new plane at once; otherwise it would lie in the wrong place until the next frame is drawn. */
const ready = (o: THREE.Mesh | null) => { o?.updateMatrixWorld() }
/** While something is being placed: the next click on the floor. The plan then moves it to the nearest wall. */
function PlacePlane({ plan }: { plan: NetPlan }) {
  const place = useUI((s) => s.net.place), [at, setAt] = useState<[number, number] | null>(null)
  if (!place) return null
  const put = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return
    e.stopPropagation()
    const s = useStore.getState(), n = s.nets, r2 = (v: number) => Math.round(v * 100) / 100, p = { x: r2(e.point.x), z: r2(e.point.z) }, u = useUI.getState()
    if (place.what === 'panel' || place.what === 'inverter') s.setNets({ at: { ...n.at, [place.what]: { ...n.at?.[place.what], ...p } } })
    else if (place.what === 'socket') { const id = 'own' + Math.random().toString(36).slice(2, 7); s.setNets({ add: [...(n.add ?? []), { id, ...p, y: 0.3, name: 'Socket' }] }); u.setNet({ point: id }) }
    else if (place.what === 'move' && place.id) {
      if (n.add?.some((q) => q.id === place.id)) s.setNets({ add: n.add.map((q) => (q.id === place.id ? { ...q, ...p } : q)) })
      else s.setNets({ move: { ...n.move, [place.id]: { ...n.move?.[place.id], ...p } } })
    } else if (place.what === 'riser') {
      const now = plan.risers.map(({ id, x, z }) => (id === place.id ? { id, ...p } : { id, x, z }))
      s.setNets({ risers: place.id ? now : [...now, { id: 'riser' + Math.random().toString(36).slice(2, 6), ...p }] })
    }
    u.setNet({ place: null })
  }
  return (<>
    <mesh ref={ready} rotation={[-Math.PI / 2, 0, 0]} position={[m(flat.imgW) / 2, 0.01, m(flat.imgH) / 2]} onClick={put} onPointerMove={(e) => setAt([e.point.x, e.point.z])} onPointerOut={() => setAt(null)}>
      <planeGeometry args={[60, 60]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
    {at && <mesh position={[at[0], 0.05, at[1]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={20} raycast={noHit}><ringGeometry args={[0.1, 0.14, 32]} /><meshBasicMaterial color="#2563eb" depthTest={false} transparent toneMapped={false} /></mesh>}
  </>)
}

/** Utilities mode: every cable from the panel to its sockets, switches and lamps, earthing, the inverter, and the water and drain pipes. */
export function Utilities({ plan2d }: { plan2d: boolean }) {
  const plan = useNets(), net = useUI((s) => s.net), heating = !!net.edit
  const view = useMemo<NetView>(() => (net.edit ? { ...net, power: false, light: false, earth: false, feed: false, water: false, drain: false, vent: false, heat: true, line: null, point: null } : net), [net]) // while the floor heating is edited only its own cables are shown
  const lineOf = useMemo(() => new Map(plan.lines.flatMap((l) => l.points.map((q) => [q.id, l] as const))), [plan])
  const path = useMemo(() => { // the way of the selected point back to the panel, from box to box
    const out: V3[] = [], seen = new Set<string>()
    for (let id: string | null = view.point; id && plan.ways.has(id) && !seen.has(id); id = plan.ways.get(id)!.via) { seen.add(id); const r = plan.runs.find((q) => q.to === id && q.layer !== 'earth'); if (r) out.push(...pairs(r.pts)) }
    return out
  }, [plan, view.point])
  const drains = useMemo(() => plan.runs.filter((r) => r.layer === 'drain'), [plan])
  const selLine = plan.lines.find((l) => l.dev.id === view.line)
  return (
    <group>
      <Runs plan={plan} view={view} faint={path.length > 0} />
      {view.drain && <Sewer runs={drains} dim={(!!view.line && view.line !== 'drain') || path.length > 0} />}
      {plan.points.filter((q) => q.kind !== 'outlet' || q.key !== 'inverter').map((q) => {
        const l = lineOf.get(q.id), lit = q.kind === 'light' || q.kind === 'switch'
        if (!(q.kind === 'thermo' ? view.heat : q.key === 'vent' ? view.vent : lit ? view.light : view.power)) return null
        const sel = view.point === q.id, mine = !!view.line && l?.dev.id === view.line
        return <Point key={q.id} q={q} plan2d={plan2d} color={l?.color ?? '#d92d2d'} sel={sel} dim={!!view.line && !mine} label={sel && plan.ways.has(q.id) ? `${q.name} · ${metres(plan.ways.get(q.id)!.len)} to the panel` : heating ? 'Thermostat' : sel || (mine && !lit) ? `${q.name}${q.n ? ' ×' + q.n : ''} · ${Math.round(q.y * 100)} cm` : null} />
      })}
      {plan.wet.filter((q) => (q.kind === 'drain' ? view.drain : view.water)).map((q) => (
        <mesh key={q.id} position={[q.x, Math.max(q.y, 0.03), q.z]} renderOrder={10} raycast={noHit}><sphereGeometry args={[q.dn > 50 ? 0.055 : q.kind === 'drain' ? 0.035 : 0.025, 14, 10]} /><meshBasicMaterial color={COLORS[q.kind]} transparent opacity={view.line && view.line !== q.kind ? 0.15 : 1} toneMapped={false} /></mesh>
      ))}
      {(view.water || view.drain) && plan.risers.map((r) => (
        <group key={r.id} position={[r.x, CEILING / 2, r.z]}>
          {([['cold', -0.07, 0.016], ['hot', 0.07, 0.016], ['drain', 0, 0.055]] as const).filter(([k]) => (k === 'drain' ? view.drain : view.water && (plan.water.main === null || (k === 'cold' && plan.water.main === r.id)))).map(([k, dx, rad]) => <mesh key={k} position={[dx, 0, 0]} renderOrder={9} raycast={noHit}><cylinderGeometry args={[rad, rad, CEILING, 16]} /><meshStandardMaterial color={COLORS[k]} roughness={0.5} transparent opacity={0.85} /></mesh>)}
          <Html center position={[0, CEILING / 2 + 0.1, 0]} style={{ pointerEvents: 'none' }} zIndexRange={[12, 0]}><div className="lbl net">Riser</div></Html>
        </group>
      ))}
      {/* how long each piece of the chosen circuit is */}
      {(selLine || view.line === 'drain') && plan.runs.filter((r) => r.line === view.line && r.len > (selLine ? 1.2 : 0.5)).map((r) => {
        let d = r.pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1], p[2] - r.pts[i - 1][2]) : 0), 0) / 2, at = r.pts[0]
        for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (d <= L) { const t = L ? d / L : 0; at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; break } d -= L }
        return <Html key={r.id} center position={at} style={{ pointerEvents: 'none' }} zIndexRange={[11, 0]}><div className="lbl net len">{metres(r.len)}</div></Html>
      })}
      {path.length > 0 && <Line segments points={path} color={plan.lines.find((l) => l.points.some((q) => q.id === view.point))?.color ?? '#2563eb'} lineWidth={7} transparent depthWrite={false} renderOrder={9} raycast={noHit} />}
      {view.heat && <FloorHeat plan={plan} dim={(room) => path.length > 0 || (!!view.line && !selLine?.dev.keys?.includes('heat:' + room))} />}
      <PanelBox plan={plan} />
      {view.feed && <InverterBox plan={plan} />}
      <PlacePlane plan={plan} />
    </group>
  )
}
