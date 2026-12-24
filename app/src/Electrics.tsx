import { memo, useMemo } from 'react'
import * as THREE from 'three'
import { Line } from '@react-three/drei'
import { rooms, insetRoom, m, CEILING } from './plan'
import { useStore } from './store'
import { useUI, isTouch, simDark } from './ui/uiStore'
import { lightKey, type Light, type LightGroup } from './wiring'
import { attach, shown, wallAt } from './lib/cutaway'
import { useNets } from './useNets'
import { Fittings } from './Fittings'
import { TRIM } from './materials'
import { Baked } from './modelKit'
import { defaultKind } from './autofurnish'

const WARM = '#ffd9a0'

/** Is this room light group on? Automatic (on at dusk / night) until a switch has been used. */
export function useLightOn() {
  const lightOv = useStore((s) => s.lightOv)
  const env = useUI((s) => s.env)
  const sim = useUI((s) => s.sunOn), dark = useUI((s) => s.sunOn && simDark(s)), simLights = useUI((s) => s.simLights)
  const auto = env === 'night' || env === 'sunset'
  // the sun simulation switches every lamp by daylight; what is saved with the flat is left alone
  return (room: string, group: LightGroup) => (sim ? simLights[lightKey(room, group)] ?? dark : lightOv[lightKey(room, group)] ?? auto)
}

function Fixture({ l, on, ceiling, kind }: { l: Light; on: boolean; ceiling: boolean; kind?: string /* what the room is used for: living rooms and bedrooms get their own lamp */ }) {
  const glow = { emissive: on ? WARM : '#000000', emissiveIntensity: on ? 2.2 : 0 }
  const brass = <meshStandardMaterial color="#b9975b" metalness={0.8} roughness={0.3} />
  const bulb = (p: [number, number, number], r: number) => <mesh position={p}><sphereGeometry args={[r, 16, 12]} /><meshStandardMaterial color="#fdf8ee" roughness={0.4} {...glow} /></mesh>
  if (l.kind === 'pendant' && kind === 'bedroom') return ( // brass branches with a small cone lamp at each end
    <Baked deps={[on, ceiling, l.x, l.y, l.z]}><group position={[l.x, l.y - 0.02, l.z]}>
      {ceiling && <mesh position={[0, CEILING - l.y + 0.008, 0]}><cylinderGeometry args={[0.06, 0.06, 0.024, 28]} />{brass}</mesh>}
      <mesh position={[0, (CEILING - l.y) / 2, 0]}><cylinderGeometry args={[0.007, 0.007, CEILING - l.y, 8]} />{brass}</mesh>
      {[[0.1, 0.22, 0.05], [1.35, -0.18, -0.03], [2.5, 0.2, -0.1]].map(([yaw, tilt, y], i) => (
        <group key={i} position={[0, y, 0]} rotation={[0, yaw, tilt]}>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.009, 0.009, 0.8, 10]} />{brass}</mesh>
          {[-1, 1].map((s) => <group key={s} position={[s * 0.42, 0, 0]} rotation={[0, 0, (-s * Math.PI) / 2]}>
            <mesh castShadow><cylinderGeometry args={[0.032, 0.014, 0.17, 20]} />{brass}</mesh>{bulb([0, 0.088, 0], 0.03)}
          </group>)}
        </group>
      ))}
      <mesh><sphereGeometry args={[0.026, 16, 12]} />{brass}</mesh>
    </group></Baked>
  )
  if (l.kind === 'pendant' && (kind === 'open' || kind === 'living')) return ( // slim brass frame under the ceiling with six spots
    <Baked deps={[on, ceiling, l.x, l.z]}><group position={[l.x, CEILING - 0.13, l.z]}>
      {[-1, 1].map((s) => <mesh key={s} position={[0, 0, s * 0.45]} castShadow><boxGeometry args={[1.62, 0.028, 0.022]} />{brass}</mesh>)}
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.8, 0, 0]} castShadow><boxGeometry args={[0.022, 0.028, 0.9]} />{brass}</mesh>)}
      {[[-0.55, -0.45], [0.55, -0.45], [-0.55, 0.45], [0.55, 0.45], [-0.8, 0], [0.8, 0]].map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, -0.02, 0]} castShadow><boxGeometry args={[0.1, 0.1, 0.1]} />{brass}</mesh>
          <mesh position={[0, -0.072, 0]}><boxGeometry args={[0.078, 0.004, 0.078]} /><meshStandardMaterial color="#fdf8ee" {...glow} /></mesh>
          {ceiling && <mesh position={[0, 0.075, 0]}><cylinderGeometry args={[0.005, 0.005, 0.11, 8]} />{brass}</mesh>}
        </group>
      ))}
    </group></Baked>
  )
  if (l.kind === 'pendant') return (
    <group position={[l.x, l.y, l.z]}>
      {ceiling && <mesh position={[0, CEILING - l.y - 0.012, 0]}><cylinderGeometry args={[0.055, 0.055, 0.024, 28]} />{brass}</mesh>}
      <mesh position={[0, (CEILING - l.y) / 2 + 0.04, 0]}><cylinderGeometry args={[0.0045, 0.0045, CEILING - l.y - 0.08, 6]} /><meshStandardMaterial color="#444" /></mesh>
      <mesh position={[0, 0.075, 0]}><cylinderGeometry args={[0.022, 0.026, 0.05, 16]} />{brass}</mesh>
      <mesh castShadow><cylinderGeometry args={[0.2, 0.23, 0.13, 48, 1, true]} /><meshStandardMaterial color="#efe7d8" roughness={0.9} side={THREE.DoubleSide} emissive={on ? WARM : '#000000'} emissiveIntensity={on ? 0.55 : 0} /></mesh>
      {[[0.065, 0.2], [-0.065, 0.23]].map(([y, r]) => <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[r, 0.0035, 6, 48]} />{brass}</mesh>)}
      <mesh position={[0, -0.035, 0]} castShadow><cylinderGeometry args={[0.212, 0.215, 0.008, 40]} /><meshStandardMaterial color="#fbf7ee" roughness={0.5} {...glow} /></mesh>
    </group>
  )
  if (l.kind === 'sconce') return (
    <group ref={attach(wallAt(l.x, l.z, 0.3), 'on')} position={[l.x, l.y, l.z]}>
      <mesh><cylinderGeometry args={[0.045, 0.055, 0.12, 24, 1, true]} /><meshStandardMaterial color="#f1ede4" side={THREE.DoubleSide} {...glow} emissiveIntensity={on ? 1.1 : 0} /></mesh>
      <mesh position={[0, -0.08, 0]}><cylinderGeometry args={[0.012, 0.012, 0.05, 12]} />{brass}</mesh>
    </group>
  )
  if (l.kind === 'strip') return ( // aluminium profile with a frosted cover under the wall cabinets; it goes down with the wall they hang on
    <group ref={attach(wallAt(l.x, l.z, 0.4), 'on')} position={[l.x, l.y, l.z]} rotation={[0, l.rot ?? 0, 0]}>
      <mesh><boxGeometry args={[l.w ?? 1, 0.012, 0.03]} /><meshStandardMaterial color="#c9ccd0" metalness={0.7} roughness={0.35} /></mesh>
      <mesh position={[0, -0.007, 0.002]}><boxGeometry args={[(l.w ?? 1) - 0.01, 0.004, 0.022]} /><meshStandardMaterial color="#fffaf0" {...glow} /></mesh>
    </group>
  )
  if (l.kind === 'down') return (
    <group position={[l.x, CEILING, l.z]}>
      <mesh position={[0, -0.05, 0]}>{/* no shadow: seen from above without the ceiling it would be a blot on the cabinets */}<cylinderGeometry args={[0.04, 0.04, 0.1, 28]} /><meshStandardMaterial color="#26282c" roughness={0.5} metalness={0.2} /></mesh>
      <mesh position={[0, -0.1005, 0]}><cylinderGeometry args={[0.031, 0.031, 0.002, 24]} /><meshStandardMaterial color="#fffaf0" {...glow} /></mesh>
    </group>
  )
  if (!ceiling) return null // a spot without the ceiling it sits in is only a disc in the air
  return (
    <group position={[l.x, l.y, l.z]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.05, 0.008, 8, 28]} /><meshStandardMaterial color="#f7f5f0" roughness={0.4} /></mesh>
      <mesh><cylinderGeometry args={[0.045, 0.045, 0.006, 24]} /><meshStandardMaterial color="#f7f5f0" {...glow} /></mesh>
    </group>
  )
}

/** Real light of the kitchen lamps: pools under the downlights, an even glow along the worktop. Only while they are on, and fewer where the graphics are weak. */
function KitchenLight({ lights, dusk, few }: { lights: Light[]; dusk: boolean; few: boolean }) {
  const strips = lights.filter((l) => l.kind === 'strip'), downs = lights.filter((l) => l.kind === 'down').filter((_, i) => !few || i % 2 === 0), n = few ? 3 : 5
  return (<>
    {strips.flatMap((l) => Array.from({ length: n }, (_, i) => {
      const o = ((i + 0.5) / n - 0.5) * (l.w ?? 1), r = l.rot ?? 0, f = 0.2 // in front of the strip: an even glow on the tiles instead of bright spots
      return <pointLight key={l.id + i} position={[l.x + Math.cos(r) * o + Math.sin(r) * f, l.y - 0.06, l.z - Math.sin(r) * o + Math.cos(r) * f]} intensity={(dusk ? 1.1 : 1.6) / n} distance={1.7} decay={2} color={WARM} />
    }))}
    {downs.map((l) => <Down key={l.id} l={l} power={(dusk ? 5 : 4) * (few ? 1.7 : 1)} />)}
  </>)
}
function Down({ l, power }: { l: Light; power: number }) {
  const target = useMemo(() => { const o = new THREE.Object3D(); o.position.set(l.x, 0, l.z); o.updateMatrixWorld(); return o }, [l.x, l.z])
  return <><primitive object={target} /><spotLight position={[l.x, CEILING - 0.11, l.z]} target={target} angle={0.52} penumbra={0.75} intensity={power} distance={4.5} decay={2} color="#ffe6c2" /></>
}

/** Ceiling lights (with real light when on), wall switches, and in the 2D view the lighting plan with switch wiring. */
export const Electrics = memo(function Electrics({ view2d, ceiling2d, ceiling, pendants }: { view2d: boolean; ceiling2d: boolean; ceiling: boolean /* the lamps in the ceiling are drawn */; pendants: boolean }) {
  const lights = useStore((s) => s.lights)
  const plan = useNets(), switches = plan.points.filter((q) => q.kind === 'switch') // the same ones as in the Utilities mode
  const mode = useStore((s) => s.mode)
  const q = useUI((s) => s.quality)
  const isOn = useLightOn()
  const roomKinds = useStore((s) => s.roomKinds)
  const kindOf = (id: string) => { const r = rooms.find((q) => q.id === id); return roomKinds[id] ?? (r ? defaultKind(r) : undefined) }
  const env = useUI((s) => s.env), dusk = useUI((s) => (s.sunOn ? simDark(s) : env === 'night' || env === 'sunset')) // by day a lamp only adds a little

  // one real light per room (the pendant / first spot): enough to light the room, cheap enough for phones
  const sources = useMemo(() => {
    const first = new Map<string, Light>()
    for (const l of lights) if (l.group === 'main' && (!first.has(l.room) || (l.kind === 'pendant' && first.get(l.room)!.kind !== 'pendant'))) first.set(l.room, l)
    return [...first.values()]
  }, [lights])
  const maxSources = q === 'low' ? 0 : isTouch ? 3 : q === 'med' ? 6 : 12 // every real light makes every pixel dearer

  const act = (e: { stopPropagation: () => void }, s: (typeof switches)[number]) => { e.stopPropagation(); for (const r of s.rooms ?? []) useStore.getState().toggleLight(r, s.group as LightGroup) }
  const clickable = mode === 'view' || mode === 'sun' || mode === 'walk' || mode === 'fly'

  return (
    <group>
      {lights.map((l) => (pendants || (l.kind !== 'pendant' && l.kind !== 'down')) && <Fixture key={l.id} l={l} on={isOn(l.room, l.group)} ceiling={ceiling} kind={kindOf(l.room)} />)}
      {/* only lamps that are on: one at intensity 0 costs every pixel as much as a lit one, and past a dozen lights the frame rate drops sharply */}
      {sources.slice(0, maxSources).filter((l) => isOn(l.room, 'main')).map((l) => <pointLight key={l.id} position={[l.x, 2.3, l.z]} intensity={dusk ? 5.5 : 1.8} distance={9} decay={2} color={dusk ? WARM : '#ffe8cb'} />)}

      {q !== 'low' && <KitchenLight lights={lights.filter((l) => (l.group === 'counter' || l.group === 'kitchen') && isOn(l.room, l.group))} dusk={dusk} few={isTouch || q === 'med'} />}

      {mode !== 'utilities' && <Fittings plan={plan} />}
      {mode !== 'utilities' && switches.map((s) => {
        const on = !!s.rooms?.some((r) => isOn(r, s.group as LightGroup))
        return (
          <group key={s.id} ref={attach(s.wall ?? null, 'on')} position={[s.x, s.y, s.z]} rotation={[0, Math.atan2(s.nx, s.nz), 0]} userData={{ interact: { type: 'switch', rooms: s.rooms, group: s.group } }}>
            <mesh castShadow onClick={clickable ? (e) => { if (shown(e.eventObject)) act(e, s) } : undefined} userData={{ interact: { type: 'switch', rooms: s.rooms, group: s.group } }}>
              <boxGeometry args={[0.085, 0.085, 0.01]} /><meshStandardMaterial color={TRIM} roughness={0.35} />
            </mesh>
            <mesh visible={false} position={[0, -0.04, 0.05]} userData={{ interact: { type: 'switch', rooms: s.rooms, group: s.group } }}><boxGeometry args={[0.3, 0.4, 0.1]} /><meshBasicMaterial /></mesh>
            <mesh position={[0, on ? 0.012 : -0.012, 0.009]}><boxGeometry args={[0.05, 0.034, 0.006]} /><meshStandardMaterial color="#ecebe5" roughness={0.4} /></mesh>
            <mesh position={[0.03, 0.03, 0.008]}><sphereGeometry args={[0.005, 8, 6]} /><meshStandardMaterial color={on ? '#ffb000' : '#999'} emissive={on ? '#ffb000' : '#000'} emissiveIntensity={on ? 2 : 0} /></mesh>
          </group>
        )
      })}

      {view2d && <LightingPlan2D ceiling={ceiling2d} />}
    </group>
  )
})

/** 2D lighting plan: ceiling light symbols, switches on the walls and thin wires from each switch to the lights it controls. */
function LightingPlan2D({ ceiling }: { ceiling: boolean }) {
  const lights = useStore((s) => s.lights)
  const plan = useNets(), switches = plan.points.filter((q) => q.kind === 'switch' && q.rooms?.length)
  const nodes = useStore((s) => s.nodes)
  const isOn = useLightOn()
  const Y = CEILING + 0.4
  return (
    <group>
      {ceiling && rooms.filter((r) => !r.skip).map((r) => {
        const shape = new THREE.Shape(insetRoom(r, nodes).map(([x, y]) => new THREE.Vector2(m(x), m(y))))
        return <mesh key={r.id} rotation={[Math.PI / 2, 0, 0]} position={[0, CEILING + 0.05, 0]}><shapeGeometry args={[shape]} /><meshBasicMaterial color="#f4efe3" transparent opacity={0.72} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      })}
      {switches.map((s) => {
        const p: [number, number] = [s.x, s.z]
        // wiring: switch -> nearest lamp -> next nearest ... (one run per room, like a real circuit)
        const left = lights.filter((l) => s.rooms!.includes(l.room) && l.group === s.group)
        const pts: [number, number, number][] = [[p[0], Y, p[1]]]
        let cur: [number, number] = p
        while (left.length) {
          let bi = 0
          left.forEach((l, i) => { if (Math.hypot(l.x - cur[0], l.z - cur[1]) < Math.hypot(left[bi].x - cur[0], left[bi].z - cur[1])) bi = i })
          const [l] = left.splice(bi, 1)
          pts.push([l.x, Y, l.z]); cur = [l.x, l.z]
        }
        return pts.length > 1 ? <Line key={s.id} points={pts} color="#c0392b" lineWidth={1.2} dashed dashSize={0.12} gapSize={0.08} transparent opacity={0.8} /> : null
      })}
      {lights.map((l) => {
        const on = isOn(l.room, l.group), r = l.kind === 'pendant' ? 0.2 : l.kind === 'sconce' ? 0.09 : 0.1
        if (l.kind === 'strip') return <mesh key={l.id} position={[l.x, Y, l.z]} rotation={[-Math.PI / 2, 0, l.rot ?? 0]}><planeGeometry args={[l.w ?? 1, 0.06]} /><meshBasicMaterial color={on ? '#d98a00' : '#777'} depthTest={false} /></mesh>
        return (
          <group key={l.id} position={[l.x, Y, l.z]} rotation={[-Math.PI / 2, 0, 0]}>
            <mesh><ringGeometry args={[r * 0.8, r, 24]} /><meshBasicMaterial color={on ? '#d98a00' : '#444'} depthTest={false} /></mesh>
            <mesh><circleGeometry args={[r * 0.8, 24]} /><meshBasicMaterial color={on ? '#ffd24a' : '#d8d8d8'} depthTest={false} transparent opacity={0.9} /></mesh>
            {l.kind === 'pendant' && [0, 1, 2, 3].map((i) => <mesh key={i} rotation={[0, 0, (i * Math.PI) / 4]}><planeGeometry args={[r * 2.8, 0.02]} /><meshBasicMaterial color={on ? '#d98a00' : '#444'} depthTest={false} /></mesh>)}
          </group>
        )
      })}
      {switches.map((s) => <mesh key={s.id} position={[s.x, Y, s.z]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.2, 0.2]} /><meshBasicMaterial color="#c0392b" depthTest={false} /></mesh>)}
    </group>
  )
}
