import { useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { openingsOf, m, PX_PER_M, doorSwing, rooms } from './plan'
import { useStore, useAllWalls } from './store'
import { useUI } from './ui/uiStore'
import { doorKey } from './wiring'
import { CASING, TRIM } from './materials'
import { wallSides } from './lib/wallGeom'
import { roundedBox } from './lib/geo'
import { attach, shown } from './lib/cutaway'
import { Baked } from './modelKit'
import { sashes } from './lib/climate'
import { lifeDoor } from './lifeRun'

const FRAME = TRIM, LEAF = '#c3b7a2', ENTRANCE = '#3d3c3e', PANE = '#3c4046', RAIL = '#b49c82', BRASS = '#b3924f'
const HW = { c: '#2b2c30', metal: 0.75, rough: 0.35 }   // handles and hinges
const DOOR_ANGLE = [0, Math.PI / 4, Math.PI / 2]

function Glass({ w, h, fancy }: { w: number; h: number; fancy: boolean }) {
  return (
    <mesh position={[0, h / 2, 0]}>
      <boxGeometry args={[w, h, 0.012]} />
      {/* thin glass: almost clear, with reflections of the light panels (real refraction would cost a second render of the scene) */}
      <meshStandardMaterial color={fancy ? '#dcecf2' : '#bfdcea'} roughness={0.03} metalness={fancy ? 0.35 : 0.2} transparent opacity={fancy ? 0.16 : 0.26} depthWrite={false} />
    </mesh>
  )
}
type V3 = [number, number, number]
const Bar = ({ p, s, c = FRAME, rough = 0.42, metal = 0 }: { p: V3; s: V3; c?: string; rough?: number; metal?: number }) => (
  <mesh position={p} castShadow receiveShadow geometry={roundedBox(s, 0.004)} userData={{ tex: c === CASING || c === LEAF ? 'wood' : 'plain' }}><meshStandardMaterial color={c} roughness={rough} metalness={metal} /></mesh>
)
/** Four bars around an opening w × h that starts at y = 0. */
const Ring = ({ w, h, f, t, z = 0, c, bottom = true }: { w: number; h: number; f: number; t: number; z?: number; c?: string; bottom?: boolean }) => (<>
  <Bar p={[-w / 2 + f / 2, h / 2, z]} s={[f, h, t]} c={c} /><Bar p={[w / 2 - f / 2, h / 2, z]} s={[f, h, t]} c={c} />
  <Bar p={[0, h - f / 2, z]} s={[w - 2 * f, f, t]} c={c} />{bottom && <Bar p={[0, f / 2, z]} s={[w - 2 * f, f, t]} c={c} />}
</>)

/** One sash with its profile, glass and handle; its middle is at x = 0, its lower edge at y = 0. `open`: the side of the handle. */
function Sash({ w, h, t, at, fancy, open, handle }: { w: number; h: number; t: number; at: number /* height of the handle */; fancy: boolean; open: 1 | -1; handle: boolean }) {
  const f = 0.05
  return (<>
    <Ring w={w - 0.006} h={h} f={f} t={t * 0.72} />
    <group position={[0, f, 0]}><Glass w={w - 2 * f} h={h - 2 * f} fancy={fancy} /></group>
    {[-1, 1].map((s) => <Bar key={s} p={[s * (w / 2 - f - 0.003), h / 2, 0]} s={[0.006, h - 2 * f, 0.022]} c={PANE} />)}
    {[0, 1].map((k) => <Bar key={k} p={[0, k ? h - f - 0.003 : f + 0.003, 0]} s={[w - 2 * f, 0.006, 0.022]} c={PANE} />)}
    {handle && [1, -1].map((z) => <group key={z} position={[open * (w / 2 - f / 2), at, z * (t * 0.36 + 0.004)]}>
      <Bar p={[0, 0, 0]} s={[0.024, 0.07, 0.008]} c="#d4d6d8" /><Bar p={[0, -0.045, z * 0.02]} s={[0.018, 0.12, 0.012]} c="#d4d6d8" />
    </group>)}
  </>)
}

/** Frame, sashes, inner window board and outer sill. The first sash opens into the room: tilted (1) or turned (2). `into`: the side of the room, +1 or -1 along z. */
function WindowMesh({ w, sill, top, thick, fancy, state, into, keyId, interactive }: { w: number; sill: number; top: number; thick: number; fancy: boolean; state: 0 | 1 | 2; into: 1 | -1; keyId: string; interactive: boolean }) {
  const h = top - sill, f = 0.045, t = Math.min(thick, 0.08), n = sashes(w), iw = w - 2 * f, sw = iw / n, sh = h - 2 * f, at = Math.min(sh * 0.45, Math.max(0.2, 1.05 - sill))
  const turn = useRef<THREE.Group>(null), tilt = useRef<THREE.Group>(null), cur = useRef<[number, number] | null>(null), invalidate = useThree((s) => s.invalidate)
  useFrame((_, dt) => {
    const live = lifeDoor(keyId), to: [number, number] = [live !== undefined ? (live * Math.PI) / 2 : state === 2 ? 1.35 : 0, state === 1 && !live ? 0.13 : 0], c = (cur.current ??= [...to])
    if (live !== undefined) c[0] = to[0] // a resident goes through: exactly as far as the simulation has it
    for (const k of [0, 1] as const) { const d = to[k] - c[k]; if (Math.abs(d) > 0.001) { c[k] += d * Math.min(1, dt * 6); invalidate() } else c[k] = to[k] }
    if (turn.current) turn.current.rotation.y = -into * c[0] // the hinges are on the left
    if (tilt.current) tilt.current.rotation.x = into * c[1]
  })
  const cycle = interactive ? (e: ThreeEvent<MouseEvent>) => { if (e.delta > 5 || !shown(e.eventObject.parent)) return; e.stopPropagation(); const s = useStore.getState(); s.setDoor(keyId, { state: (((s.doorState[keyId]?.state ?? 0) + 1) % 3) as 0 | 1 | 2 }) } : undefined
  return (
    <group position={[0, sill, 0]}>
      <Baked deps={[w, sill, top, thick, fancy]}>
        <Ring w={w} h={h} f={f} t={t} />
        {Array.from({ length: n - 1 }, (_, q) => q + 1).map((i) => <group key={i} position={[-iw / 2 + sw * (i + 0.5), f, 0]}><Sash w={sw} h={sh} t={t} at={at} fancy={fancy} open={i % 2 === 0 ? 1 : -1} handle={i < n - 1 || n % 2 === 0} /></group>)}
        {sill > 0.3 && [1, -1].map((z) => <Bar key={z} p={[0, -0.012, z * (thick / 2 + 0.02)]} s={[w + 0.1, 0.03, 0.18 + 0.04 * z]} />)}
      </Baked>
      <group ref={turn} position={[-iw / 2, f, 0]}><group ref={tilt}><group position={[sw / 2, 0, 0]}><Baked deps={[w, sill, top, thick, fancy]}><Sash w={sw} h={sh} t={t} at={at} fancy={fancy} open={1} handle /></Baked></group></group></group>
      <mesh visible={false} position={[0, h / 2, 0]} onClick={cycle} userData={{ interact: { type: 'window', key: keyId } }}><boxGeometry args={[w, h, 0.1]} /><meshBasicMaterial /></mesh>
    </group>
  )
}

/** Railing of an open balcony side: posts, a handrail and flat horizontal slats, as wide as the opening. */
function Railing({ w }: { w: number }) {
  const n = Math.max(1, Math.round(w / 1.05)), H = 1.1
  return (<>
    {Array.from({ length: n + 1 }, (_, i) => <Bar key={i} p={[-w / 2 + (i * w) / n, H / 2 - 0.02, 0]} s={[0.055, H + 0.04, 0.055]} c={RAIL} rough={0.6} />)}
    <Bar p={[0, H + 0.015, 0]} s={[w + 0.06, 0.035, 0.085]} c={RAIL} rough={0.6} />
    {Array.from({ length: 7 }, (_, i) => <Bar key={i} p={[0, 0.1 + i * 0.145, 0]} s={[w, 0.062, 0.022]} c={RAIL} rough={0.6} />)}
  </>)
}

/** Lever handle on a round plate. `dir` = the way the lever points. */
const Lever = ({ z, dir, m = HW }: { z: 1 | -1; dir: number; m?: typeof HW }) => (
  <group position={[0, 0, z * 0.021]}>
    <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, z * 0.003]}><cylinderGeometry args={[0.026, 0.026, 0.008, 24]} /><meshStandardMaterial color={m.c} metalness={m.metal} roughness={m.rough} /></mesh>
    <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, z * 0.025]}><cylinderGeometry args={[0.009, 0.009, 0.045, 12]} /><meshStandardMaterial color={m.c} metalness={m.metal} roughness={m.rough} /></mesh>
    <Bar p={[dir * 0.055, 0, z * 0.046]} s={[0.13, 0.018, 0.012]} {...m} />
    <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.1, z * 0.003]}><cylinderGeometry args={[0.021, 0.021, 0.008, 24]} /><meshStandardMaterial color={m.c} metalness={m.metal} roughness={m.rough} /></mesh>
  </group>
)

function DoorMesh({ w, top, thick, state, hinge, swing, glass, slide, roto, keyId, fancy, interactive, entrance }: { slide?: boolean; roto?: boolean; w: number; top: number; thick: number; state: 0 | 1 | 2; hinge: 'a' | 'b'; swing: 1 | -1; glass?: boolean; keyId: string; fancy: boolean; interactive: boolean; entrance: boolean }) {
  const pivot = useRef<THREE.Group>(null)
  const invalidate = useThree((s) => s.invalidate)
  const cur = useRef<number | null>(null)
  const left = DOOR_ANGLE[state]
  const lw = w - 0.07, lh = top - 0.045, t = thick, dir = hinge === 'a' ? 1 : -1
  useFrame((_, dt) => {
    const live = lifeDoor(keyId), target = live === undefined ? left : DOOR_ANGLE[2] * live
    if (cur.current === null || live !== undefined) cur.current = target // residents wait for exactly this leaf
    const d = target - cur.current
    if (Math.abs(d) > 0.002) { cur.current += d * Math.min(1, dt * 7); invalidate() } else cur.current = target
    if (!pivot.current) return
    const edge = hinge === 'a' ? -w / 2 + 0.035 : w / 2 - 0.035
    const rotY = (hinge === 'a' ? -swing : swing) * cur.current
    if (roto && !slide) {
      // roto door: pivots around its centre while sliding to the hinge jamb (half leaf protrusion on each side)
      const cx = (edge + dir * 0.03) * (1 - Math.cos(cur.current))
      pivot.current.rotation.y = rotY
      pivot.current.position.x = cx - (dir * lw / 2) * Math.cos(cur.current)
      pivot.current.position.z = (dir * lw / 2) * Math.sin(rotY)
    } else {
      // sliding: the leaf runs on the wall face towards the hinge end; swinging: it turns around the hinge
      pivot.current.rotation.y = slide ? 0 : rotY
      pivot.current.position.x = slide ? edge - dir * lw * (cur.current / DOOR_ANGLE[2]) : edge
      pivot.current.position.z = slide ? swing * (thick / 2 + 0.035) : 0
    }
  })
  const cycle = interactive ? (e: ThreeEvent<MouseEvent>) => { if (!shown(e.eventObject)) return; e.stopPropagation(); const s = useStore.getState(); const c = s.doorState[keyId]; s.setDoor(keyId, { state: (((c?.state ?? state) + 1) % 3) as 0 | 1 | 2 }) } : undefined
  const color = entrance ? ENTRANCE : LEAF, casing = entrance ? ENTRANCE : CASING, groove = entrance ? '#262628' : '#948873', st = 0.105 // stile of a glazed leaf
  return (
    <group>
      <Baked deps={[w, top, thick, slide, roto, swing, dir]}>
      {/* frame through the wall and casing on both faces */}
      <Ring w={w} h={top} f={0.035} t={t + 0.012} bottom={false} c={casing} />
      {[1, -1].map((z) => slide && z === swing ? null : <group key={z} position={[0, 0, z * (thick / 2 + 0.008)]}>
        {[-1, 1].map((s) => <Bar key={s} p={[s * (w / 2 + 0.024), (top + 0.06) / 2, 0]} s={[0.075, top + 0.06, 0.018]} c={casing} />)}
        <Bar p={[0, top + 0.024, 0]} s={[w - 0.027, 0.075, 0.018]} c={casing} />
      </group>)}
      {slide && <><Bar p={[-dir * w / 2, top + 0.05, swing * (thick / 2 + 0.03)]} s={[w * 2, 0.035, 0.03]} {...HW} />{[-0.95, -0.35, 0.35, 0.95].map((k) => <Bar key={k} p={[-dir * w / 2 + k * w, top + 0.05, swing * (thick / 2 + 0.02)]} s={[0.04, 0.05, 0.04]} {...HW} />)}</>}
      {roto && !slide && <Bar p={[0, top - 0.038, 0]} s={[lw, 0.016, 0.026]} {...HW} />}
      </Baked>
      <group ref={pivot} position={[hinge === 'a' ? -w / 2 + 0.035 : w / 2 - 0.035, 0, 0]} userData={{ interact: { type: 'door', key: keyId } }}>
        <group position={[dir * lw / 2, lh / 2 + 0.01, 0]}><Baked deps={[lw, lh, dir, slide, roto, swing, glass, entrance, fancy]}>
          {glass ? (
            <group onClick={cycle} userData={{ interact: { type: 'door', key: keyId } }}>
              {[-1, 1].map((s) => <Bar key={s} p={[s * (lw / 2 - st / 2), 0, 0]} s={[st, lh, 0.04]} c={FRAME} />)}
              <Bar p={[0, lh / 2 - st / 2, 0]} s={[lw - 2 * st, st, 0.04]} c={FRAME} /><Bar p={[0, -lh / 2 + 0.09, 0]} s={[lw - 2 * st, 0.18, 0.04]} c={FRAME} />
              <group position={[0, -lh / 2 + 0.18, 0]}><Glass w={lw - 2 * st} h={lh - st - 0.18} fancy={fancy} /></group>
            </group>
          ) : (
            <group>
              <mesh castShadow receiveShadow onClick={cycle} geometry={roundedBox([lw, lh, 0.04], 0.003)} userData={{ interact: { type: 'door', key: keyId }, tex: entrance ? 'plain' : 'wood' }}>
                <meshStandardMaterial color={color} roughness={0.5} />
              </mesh>
              {[1, -1].map((z) => <group key={z} position={[0, 0, z * 0.0203]}>
                {entrance
                  ? [-0.36, -0.18, 0, 0.18, 0.36].map((y) => <mesh key={y} position={[0, y * lh, 0]}><boxGeometry args={[lw - 0.16, 0.008, 0.002]} /><meshStandardMaterial color={groove} roughness={0.7} /></mesh>)
                  : [[lh * 0.205, lh * 0.45], [-lh * 0.26, lh * 0.36]].map(([y, h], i) => <group key={i} position={[0, y, 0]}>
                    {[-1, 1].map((s) => <mesh key={s} position={[s * (lw / 2 - 0.115), 0, 0]}><boxGeometry args={[0.007, h, 0.002]} /><meshStandardMaterial color={groove} roughness={0.7} /></mesh>)}
                    {[-1, 1].map((s) => <mesh key={s} position={[0, s * h / 2, 0]}><boxGeometry args={[lw - 0.223, 0.007, 0.002]} /><meshStandardMaterial color={groove} roughness={0.7} /></mesh>)}
                  </group>)}
              </group>)}
              {entrance && <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, lh * 0.25, 0]}><cylinderGeometry args={[0.014, 0.014, 0.046, 16]} /><meshStandardMaterial color={BRASS} metalness={0.8} roughness={0.3} /></mesh>}
            </group>
          )}
          {slide
            ? <Bar p={[dir * (lw / 2 - 0.06), -lh / 2 + 1.0, swing * 0.035]} s={[0.018, 0.3, 0.022]} {...HW} />
            : <group position={[dir * (lw / 2 - 0.06), -lh / 2 + 1.0, 0]}><Lever z={1} dir={-dir} m={entrance ? { ...HW, c: BRASS } : HW} /><Lever z={-1} dir={-dir} m={entrance ? { ...HW, c: BRASS } : HW} /></group>}
          {!slide && !roto && [-0.38, 0, 0.38].map((y) => <Bar key={y} p={[-dir * (lw / 2 + 0.004), y * lh, swing * 0.018]} s={[0.014, 0.09, 0.014]} {...HW} />)}
          {roto && !slide && <Bar p={[0, lh / 2 + 0.012, 0]} s={[0.05, 0.024, 0.024]} {...HW} />}
        </Baked></group>
      </group>
    </group>
  )
}

/** Every window and door of the flat: frames, glass, sashes and door leaves (closed / tilted or half open / open), click targets for the "Doors & windows" mode. */
export function Openings() {
  const nodes = useStore((s) => s.nodes)
  const walls = useAllWalls()
  const openings = useStore((s) => s.openings)
  const doorState = useStore((s) => s.doorState)
  const mode = useStore((s) => s.mode)
  const tool = useStore((s) => s.openingTool)
  const wallTool = useStore((s) => s.tool)
  const sel = useStore((s) => s.selOpening)
  const fancy = useUI((s) => s.quality) === 'high'
  const sides = useMemo(() => wallSides(walls, nodes), [walls, nodes])
  const live = mode === 'view' || mode === 'sun' || mode === 'wifi' || mode === 'climate' || mode === 'life' // doors and windows open with a click; while walking with E
  const indoor = (id: string | null | undefined) => !!id && rooms.find((r) => r.id === id)?.floor !== 'loggia'
  const editing = mode === 'openings' || (mode === 'walls' && wallTool === 'move')
  const canSelect = mode === 'openings' ? tool === 'select' : mode === 'walls' && wallTool === 'move'

  return (
    <group>
      {walls.flatMap((w) => {
        const A = nodes[w.a], B = nodes[w.b], L = Math.hypot(B[0] - A[0], B[1] - A[1])
        if (L < 1) return []
        const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, ang = Math.atan2(uy, ux), thick = m(w.thick)
        void openings
        return openingsOf(w, nodes).map((o) => {
          const i = o.i ?? 0, key = doorKey(w.id, i)
          const s = (o.from + o.to) / 2, width = m(o.to - o.from)
          const cx = m(A[0] + ux * s), cz = m(A[1] + uy * s)
          const isSel = sel?.wall === w.id && sel.i === i
          const cfg = doorState[key]
          const state = cfg?.state ?? (w.thick / PX_PER_M >= 0.21 ? 0 : 1)
          const hinge = cfg?.hinge ?? 'a'
          const swing = doorSwing(w, o, nodes, doorState)
          return (
            <group key={key} ref={attach(o.rail ? null : w.id, 'on')} position={[cx, 0, cz]} rotation={[0, -ang, 0]}>
              {o.rail ? <Baked deps={[width]}><Railing w={width} /></Baked>
                : o.kind === 'window'
                ? <WindowMesh w={width} sill={o.sill} top={o.top} thick={thick} fancy={fancy} state={cfg?.state ?? 0} into={indoor(sides[w.id]?.[0]) || !indoor(sides[w.id]?.[1]) ? 1 : -1} keyId={key} interactive={live} />
                : mode === 'utilities' ? null /* a door leaf would hide the wires and the panel behind it */
                : <DoorMesh w={width} top={o.top} thick={thick} state={state} hinge={hinge} swing={swing} glass={o.glass} slide={cfg?.slide} roto={cfg?.roto} keyId={key} fancy={fancy} interactive={live} entrance={!o.glass && (w.thick / PX_PER_M >= 0.21 || !sides[w.id]?.[0] || !sides[w.id]?.[1])} />}
              {editing && ((hi: number) => (
                <>
                  <mesh position={[0, (o.sill + hi) / 2, 0]} onPointerDown={canSelect ? (e) => { e.stopPropagation(); useStore.getState().select(null); useStore.getState().selectOpening({ wall: w.id, i }) } : undefined}>
                    <boxGeometry args={[width, hi - o.sill, thick + 0.02]} />
                    <meshBasicMaterial color={isSel ? '#ff8a00' : '#1e90ff'} transparent opacity={isSel ? 0.28 : 0.1} depthWrite={false} />
                  </mesh>
                  {isSel && (
                    <lineSegments position={[0, (o.sill + hi) / 2, 0]} raycast={() => {}}>
                      <edgesGeometry args={[new THREE.BoxGeometry(width + 0.006, hi - o.sill + 0.006, thick + 0.025)]} /><lineBasicMaterial color="#ff8a00" depthTest={false} />
                    </lineSegments>
                  )}
                </>
              ))(o.rail ? 1.15 : o.top)}
            </group>
          )
        })
      })}
    </group>
  )
}
