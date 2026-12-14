import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { roundedBox, softBox, pillow, drape, loft, tube, type Ring, type Soft } from './lib/geo'
import { bake } from './lib/bake'

/** Building blocks of the furniture models (Models.tsx, ModelsMore.tsx). A model is written as many small parts; <Baked> then merges
 *  them into one mesh per kind of material, so an item costs a handful of draw calls however detailed it is. */

export const FurnOpacity = createContext(1)
export const FurnFinish = createContext<string | undefined>(undefined)
/** Id of the wall the item stands against: what hangs on it (wall cabinets, a mirror) goes away with it in the cutaway view. */
export const HostWall = createContext<string | null>(null)

export type V3 = [number, number, number]
export type Tex = 'wood' | 'fabric' | 'marble' | 'plain'   // surface detail; without it bake() decides from the colour and roughness
export type MatP = { c: string; rough?: number; metal?: number; glow?: string; gi?: number; side?: boolean; alpha?: number; map?: THREE.Texture }

export function Mat({ c, rough = 0.6, metal = 0, glow, gi = 0.6, side, alpha = 1, map }: MatP) {
  const op = useContext(FurnOpacity) * alpha
  return <meshStandardMaterial color={c} map={map ?? null} roughness={rough} metalness={metal} emissive={glow ?? '#000000'} emissiveMap={glow && map ? map : null} emissiveIntensity={glow ? gi : 0}
    side={side ? THREE.DoubleSide : THREE.FrontSide} transparent={op < 0.99} opacity={op} depthWrite={op >= 0.99} />
}

const finishRough = (fin: string | undefined, rough: number) => (fin === 'matte' ? Math.max(rough, 0.86) : fin === 'gloss' ? Math.min(rough, 0.18) : fin === 'satin' ? 0.5 : rough)

type BProps = { p: V3; s: V3; c: string; r?: number; rough?: number; metal?: number; rot?: V3; tex?: Tex; soft?: Soft }
/** Rounded box. Cloth (rough ≥ 0.9) that is thick enough gets filled, cushion-like faces by itself; `soft` sets them by hand. */
export const B = ({ p, s, c, r = 0.02, rough = 0.7, metal = 0, rot, tex, soft }: BProps) => {
  const fin = useContext(FurnFinish)
  const mn = Math.min(...s), rr = Math.min(r, mn / 2.01)
  const sf = soft ?? (rough >= 0.9 && mn >= 0.07 && r >= 0.03 ? { puff: [0.012, 0.016, 0.012] as V3 } : undefined)
  return (
    <mesh position={p} rotation={rot} geometry={sf ? softBox(s, rr, sf) : roundedBox(s, rr)} userData={{ prim: { k: 'box', s, r: rr, rough }, tex }} castShadow receiveShadow>
      <Mat c={c} rough={finishRough(fin, rough)} metal={metal} />
    </mesh>
  )
}

/** Upholstered cushion: filled faces and a piped seam around the middle. `up` = axis of its thickness. */
export function Cushion({ p, s, c, rot, puff = 0.025, pipe = true, up = 'y', seed = 1 }: { p: V3; s: V3; c: string; rot?: V3; puff?: number; pipe?: boolean; up?: 'y' | 'z'; seed?: number }) {
  const r = Math.min(...s) * 0.42
  const [a, b] = up === 'y' ? [s[0], s[2]] : [s[0], s[1]]
  return (
    <group position={p} rotation={rot}>
      <B p={[0, 0, 0]} s={s} c={c} r={r} rough={0.95} tex="fabric" soft={{ puff: up === 'y' ? [0.008, puff, 0.008] : [0.008, 0.008, puff], wrinkle: 0.002, seed }} />
      {pipe && <mesh rotation={up === 'y' ? undefined : [Math.PI / 2, 0, 0]} geometry={seam(a, b)} castShadow><Mat c={shade(c, 0.88)} rough={0.95} /></mesh>}
    </group>
  )
}
function seam(a: number, b: number) {
  const pts: V3[] = [], n = 28, e = 2 / 7
  for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t); pts.push([Math.sign(cs) * Math.pow(Math.abs(cs), e) * (a / 2 + 0.002), 0, Math.sign(sn) * Math.pow(Math.abs(sn), e) * (b / 2 + 0.002)]) }
  return tube(pts, 0.0055, 5)
}

export const Pillow = ({ p, s, c, rot, seed = 1 }: { p: V3; s: V3 /* w, thickness, d (lying flat) */; c: string; rot?: V3; seed?: number }) => (
  <mesh position={p} rotation={rot} geometry={pillow(s[0], s[1], s[2], seed)} userData={{ tex: 'fabric' }} castShadow receiveShadow><Mat c={c} rough={0.96} /></mesh>
)
export const Drape = ({ p, w, d, drop, c, rot, ...o }: { p: V3; w: number; d: number; drop: number; c: string; rot?: V3; seed?: number; sides?: [boolean, boolean, boolean, boolean]; folds?: number; thick?: number }) => (
  <mesh position={p} rotation={rot} geometry={drape(w, d, drop, o)} userData={{ tex: 'fabric' }} castShadow receiveShadow><Mat c={c} rough={0.96} side /></mesh>
)
export const Loft = ({ rings, p = [0, 0, 0], rot, caps, seg, grain, ...m }: { rings: Ring[]; p?: V3; rot?: V3; caps?: boolean; seg?: number; grain?: boolean /* wood grain when its colour is a wood colour */ } & MatP) => (
  <mesh position={p} rotation={rot} geometry={loft(rings, seg, caps)} userData={grain ? { grain } : { tex: 'plain' }} castShadow receiveShadow><Mat {...m} /></mesh>
)
export const Tube = ({ pts, r, seg, curve, p, rot, ...m }: { pts: V3[]; r: number; seg?: number; curve?: boolean; p?: V3; rot?: V3 } & MatP) => (
  <mesh position={p} rotation={rot} geometry={tube(pts, r, seg, curve)} castShadow receiveShadow><Mat {...m} /></mesh>
)
export const Geo = ({ g, p, rot, sc, tex = 'plain', ...m }: { g: THREE.BufferGeometry; p?: V3; rot?: V3; sc?: V3; tex?: Tex } & MatP) => (
  <mesh position={p} rotation={rot} scale={sc} geometry={g} userData={{ tex }} castShadow receiveShadow><Mat {...m} /></mesh>
)

/** Flat picture facing +z: a screen that is on (`glow`) or a print. `plain` = the colour the Blender render uses in its place. */
export const Picture = ({ p, w, h, map, glow, rot, plain }: { p: V3; w: number; h: number; map: THREE.Texture; glow?: number; rot?: V3; plain: { c: string; r: number; e?: string; ei?: number } }) => (
  <mesh position={p} rotation={rot} userData={{ prim: { k: 'box', s: [w, h, 0.002], r: 0, rough: plain.r }, look: { m: 0, a: 1, ...plain } }}>
    <planeGeometry args={[w, h]} /><Mat c={glow ? '#8c8c8c' : '#ffffff'} map={map} rough={glow ? 0.2 : 0.85} glow={glow ? '#ffffff' : undefined} gi={glow} />
  </mesh>
)

/** plain box (cheaper than the rounded B for small parts) */
export const Bx = ({ p, s, rot, tex, ...m }: { p: V3; s: V3; rot?: V3; tex?: Tex } & MatP) => <mesh position={p} rotation={rot} userData={{ tex }} castShadow receiveShadow><boxGeometry args={s} /><Mat {...m} /></mesh>
export const Cy = ({ p, r, r2, h, seg = 24, rot, open, sc, tex, ...m }: { p: V3; r: number; r2?: number; h: number; seg?: number; rot?: V3; open?: boolean; sc?: V3; tex?: Tex } & MatP) => (
  <mesh position={p} rotation={rot} scale={sc} userData={{ tex }} castShadow receiveShadow><cylinderGeometry args={[r, r2 ?? r, h, seg, 1, open]} /><Mat {...m} side={m.side ?? open} /></mesh>
)
export const Sp = ({ p, r, sc, rot, cap, ...m }: { p: V3; r: number; sc?: V3; rot?: V3; cap?: number } & MatP) => (
  <mesh position={p} scale={sc} rotation={rot} userData={{ tex: 'plain' }} castShadow><sphereGeometry args={[r, 24, 16, 0, Math.PI * 2, 0, cap ?? Math.PI]} /><Mat {...m} side={m.side ?? !!cap} /></mesh>
)
export const Torus = ({ p, r, t, rot, sc, seg = 40, ...m }: { p: V3; r: number; t: number; rot?: V3; sc?: V3; seg?: number } & MatP) => (
  <mesh position={p} rotation={rot} scale={sc} castShadow receiveShadow><torusGeometry args={[r, t, 8, seg]} /><Mat {...m} /></mesh>
)
const lathes = new Map<string, THREE.LatheGeometry>()
/** Turned shape from a [radius, height] profile. */
export const Turned = ({ pts, p, sc, seg = 40, ...m }: { pts: [number, number][]; p?: V3; sc?: V3; seg?: number } & MatP) => {
  const k = seg + pts.join()
  if (!lathes.has(k)) lathes.set(k, new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg))
  return <mesh position={p} scale={sc} geometry={lathes.get(k)} userData={{ tex: 'plain' }} castShadow receiveShadow><Mat {...m} side={m.side ?? true} /></mesh>
}

/** Four tapered legs. `x`, `z` = half distances between them at the floor, splay = how far they lean in towards the top. */
export const Legs = ({ x, z, h, r = 0.022, r2 = 0.013, splay = 0, ...m }: { x: number; z: number; h: number; r?: number; r2?: number; splay?: number } & MatP) => (<>
  {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
    <Cy key={i} p={[sx * (x - splay / 2), h / 2, sz * (z - splay / 2)]} rot={[-sz * Math.atan2(splay, h), 0, sx * Math.atan2(splay, h)]} r={r} r2={r2} h={h * 1.01} seg={14} {...m} />
  ))}
</>)

const _c = new THREE.Color()
/** Lighter (f > 1) or darker (f < 1) version of a colour. */
export const shade = (c: string, f: number) => { _c.set(c); const h = { h: 0, s: 0, l: 0 }; _c.getHSL(h); _c.setHSL(h.h, h.s, Math.max(0.02, Math.min(0.97, h.l * f))); return '#' + _c.getHexString() }

/** Draws its children as merged meshes. `deps` = everything the children depend on. The parts themselves stay in the scene, hidden:
 *  clicks and the Blender export (lib/renderExport.ts) work with them. */
export function Baked({ deps, children }: { deps: unknown[]; children: ReactNode }) {
  const src = useRef<THREE.Group>(null), out = useRef<THREE.Group>(null)
  const invalidate = useThree((s) => s.invalidate)
  useLayoutEffect(() => {
    const from = src.current!, to = out.current!
    const b = bake(from)
    to.add(...b.meshes)
    from.visible = false
    invalidate()
    return () => { to.remove(...b.meshes); b.dispose() }
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  return (<>
    <group ref={src} userData={{ parts: true }}>{children}</group>
    <group ref={out} userData={{ baked: true }} />
  </>)
}
