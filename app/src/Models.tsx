import { useContext } from 'react'
import * as THREE from 'three'
import type { FType } from './store'
import { kitchenPlan } from './catalog'
import { MoreModel } from './ModelsMore'
import { foliage, monstera, rng } from './lib/geo'
import { screenMap, artMap, goldArt, rugMap } from './lib/surfaces'
import { attach } from './lib/cutaway'
import { B, Baked, Bx, Cushion, Cy, Drape, FurnFinish, FurnOpacity, Geo, HostWall, Legs, Loft, Mat, Picture, Pillow, shade, Sp, Torus, Tube, Turned, type V3 } from './modelKit'

/** One parametric model per item type, drawn at the catalog's default size, origin on the floor at the centre, front facing +z. */

type P = { color: string }
type PS = P & { style?: string }
const X = Math.PI / 2
const WALNUT = '#a68a74', WOOD = '#8a6544', OAK = '#b08a5e'
const METAL = '#a4a8ac', STEEL = { c: '#b9bdc1', metal: 0.9, rough: 0.24 }, BLACK = '#0f1013', DARK = '#26272a'
const CHROME = { c: '#d5d9dc', metal: 1, rough: 0.1 }, MATT = { c: DARK, metal: 0.55, rough: 0.42 }
const CERAMIC = { c: '#f7f7f5', rough: 0.14 }
const LINEN = '#f3f0ea'
const GLASS = { c: '#cfe0e6', rough: 0.04, metal: 0.1, alpha: 0.22 }
const GAP = '#1d1c1b' // the shadow line between doors and drawers
const BOOKS = ['#b5584a', '#31506b', '#d1a648', '#5c7f5a', '#7c5f83', '#e4ddcf', '#2d3338', '#c98a6a', '#8ea4b0', '#efe9dc']

/** A row of books from x0 to x1 standing on y, the last ones leaning. */
export function Books({ x0, x1, y, z = 0, h = 0.22, d = 0.16, seed = 1 }: { x0: number; x1: number; y: number; z?: number; h?: number; d?: number; seed?: number }) {
  const r = rng(seed * 7919 + 13), out = []
  let x = x0, i = 0
  while (x < x1 - 0.02) {
    const t = 0.016 + r() * 0.024, hh = h * (0.72 + r() * 0.28), dd = d * (0.84 + r() * 0.16), c = BOOKS[Math.floor(r() * BOOKS.length)]
    if (x + t > x1) break
    out.push(<Bx key={i} p={[x + t / 2, y + hh / 2, z + (dd - d) / 2]} s={[t - 0.002, hh, dd]} c={c} rough={0.72} tex="plain" />)
    out.push(<Bx key={'p' + i} p={[x + t / 2, y + hh + 0.0004, z + (dd - d) / 2 - 0.003]} s={[t - 0.007, 0.002, dd - 0.01]} c="#efe9db" rough={0.86} tex="plain" />)
    if (r() > 0.4) out.push(<Bx key={'b' + i} p={[x + t / 2, y + hh * 0.78, z + dd / 2 + (dd - d) / 2]} s={[t - 0.004, hh * 0.08, 0.002]} c={r() > 0.5 ? '#e9dfc4' : '#c9a24a'} rough={0.5} tex="plain" />)
    x += t; i++
  }
  return <>{out}</>
}
/** Small pot with a bushy or trailing plant. */
export function PotPlant({ p, s = 1, trail, pot = '#e7e1d6', green = '#5d8a55', seed = 3 }: { p: V3; s?: number; trail?: boolean; pot?: string; green?: string; seed?: number }) {
  const g = trail
    ? foliage('trail' + seed, { n: 46, len: 0.05, w: 0.036, seed, at: (i, r) => { const a = (i % 5) * 1.25 + 0.5, t = Math.floor(i / 5) / 9, o = 0.05 + Math.min(t * 3, 1) * 0.035; return { p: [Math.cos(a) * o + (r() - 0.5) * 0.02, 0.095 - Math.max(0, t - 0.2) * 0.3 * (0.6 + (i % 5) * 0.12), Math.abs(Math.sin(a)) * o * 1.15 + (r() - 0.5) * 0.02], yaw: r() * 6.3, pitch: -0.5 + r() * 0.7 } } })
    : foliage('bush' + seed, { n: 34, len: 0.1, w: 0.034, arch: 0.5, seed, at: (_, r) => ({ p: [(r() - 0.5) * 0.03, 0.08, (r() - 0.5) * 0.03], yaw: r() * 6.3, pitch: 0.35 + r() * 1.05, s: 0.75 + r() * 0.6 }) })
  return (
    <group position={p} scale={s}>
      <Turned pts={[[0, 0], [0.042, 0], [0.052, 0.085], [0.054, 0.09], [0.047, 0.09], [0.045, 0.078], [0, 0.078]]} c={pot} rough={0.5} seg={28} />
      <Cy p={[0, 0.077, 0]} r={0.045} h={0.006} seg={18} c="#4a3a2c" rough={0.85} tex="plain" />
      <Geo g={g} c={green} rough={0.6} side />
    </group>
  )
}
/** Bow handle: w along x (or standing when `up`). */
export const Handle = ({ p, w = 0.14, up, c = METAL }: { p: V3; w?: number; up?: boolean; c?: string }) => (
  <group position={p} rotation={up ? [0, 0, X] : undefined}>
    <Cy p={[0, 0, 0.026]} rot={[0, 0, X]} r={0.0055} h={w} seg={10} c={c} metal={0.85} rough={0.3} />
    {[-1, 1].map((s) => <Cy key={s} p={[s * (w / 2 - 0.012), 0, 0.013]} rot={[X, 0, 0]} r={0.0045} h={0.026} seg={8} c={c} metal={0.85} rough={0.3} />)}
  </group>
)
/** Furniture front (door or drawer) with a shadow gap around it, centred at p, face at p.z. */
export const Front = ({ p, w, h, c, rough = 0.45, t = 0.018, frame }: { p: V3; w: number; h: number; c: string; rough?: number; t?: number; frame?: boolean }) => (<>
  <B p={[p[0], p[1], p[2] - t / 2]} s={[w - 0.008, h - 0.008, t]} c={c} r={0.003} rough={rough} />
  {frame && [[0, h / 2 - 0.035, w - 0.004, 0.066], [0, -h / 2 + 0.035, w - 0.004, 0.066], [-w / 2 + 0.035, 0, 0.066, h - 0.14], [w / 2 - 0.035, 0, 0.066, h - 0.14]].map(([x, y, a, b], i) => <B key={i} p={[p[0] + x, p[1] + y, p[2] + 0.002]} s={[a, b, 0.008]} c={c} r={0.002} rough={rough} />)}
</>)
const Tap = ({ p, h = 0.2, reach = 0.14, m = CHROME }: { p: V3; h?: number; reach?: number; m?: typeof CHROME }) => (
  <group position={p}>
    <Cy p={[0, 0.006, 0]} r={0.026} h={0.012} {...m} />
    <Tube pts={[[0, 0, 0], [0, h * 0.6, 0], [0, h * 0.9, reach * 0.12], [0, h, reach * 0.45], [0, h * 0.94, reach * 0.88], [0, h * 0.78, reach]]} r={0.011} seg={12} {...m} />
    <Cy p={[0.03, h * 0.22, 0]} rot={[0, 0, X]} r={0.007} h={0.05} seg={10} {...m} />
    <Bx p={[0.055, h * 0.28, 0]} s={[0.01, 0.05, 0.014]} {...m} />
  </group>
)
/** Screen that shows a picture. */
const Screen = ({ p, w, h, id, glow = 0.55 }: { p: V3; w: number; h: number; id: 'tv' | 'desk' | 'game'; glow?: number }) => (
  <Picture p={p} w={w} h={h} map={screenMap(id)} glow={glow} plain={id === 'tv' ? { c: '#05070a', r: 0.08 } : { c: '#2a63ff', r: 0.1, e: '#2a63ff', ei: 0.9 }} />
)

/* ---------- seating ---------- */

const ACCENT = ['#c08a4e', '#e9e3d7', '#5f7a78']
function Sofa({ color, style }: PS) {
  const dark = shade(color, 0.9)
  if (style === 'modern') return (<>
    <Legs x={0.98} z={0.38} h={0.17} splay={0.03} r={0.018} r2={0.011} c={OAK} />
    <B p={[0, 0.215, 0]} s={[2.16, 0.07, 0.9]} c={OAK} r={0.012} rough={0.5} />
    {[-0.53, 0.53].map((x, i) => <Cushion key={x} p={[x, 0.335, 0.06]} s={[1.05, 0.17, 0.8]} c={color} puff={0.02} seed={i + 1} />)}
    {[-0.53, 0.53].map((x, i) => <Cushion key={x} p={[x, 0.61, -0.31]} s={[1.02, 0.42, 0.2]} rot={[-0.16, 0, 0]} up="z" c={color} puff={0.035} seed={i + 4} />)}
    <B p={[0, 0.46, -0.43]} s={[2.16, 0.5, 0.06]} c={dark} r={0.025} rough={0.95} tex="fabric" soft={{}} />
    {[-1, 1].map((s) => <B key={s} p={[s * 1.07, 0.36, 0]} s={[0.05, 0.3, 0.86]} c={OAK} r={0.018} rough={0.5} />)}
    <Pillow p={[-0.84, 0.6, -0.1]} s={[0.44, 0.15, 0.44]} rot={[1.22, 0.2, 0.12]} c={ACCENT[0]} seed={2} />
    <Pillow p={[0.84, 0.59, -0.12]} s={[0.42, 0.15, 0.42]} rot={[1.25, -0.25, -0.1]} c={ACCENT[1]} seed={3} />
  </>)
  return (<>
    <Legs x={1.0} z={0.39} h={0.1} r={0.024} r2={0.017} c={WOOD} />
    <B p={[0, 0.18, 0.02]} s={[2.14, 0.17, 0.88]} c={dark} r={0.03} rough={0.95} tex="fabric" soft={{}} />
    <B p={[0, 0.5, -0.38]} s={[2.1, 0.62, 0.17]} c={color} r={0.06} rough={0.95} tex="fabric" soft={{ puff: [0, 0.008, 0.012] }} />
    {[-1, 1].map((s) => <B key={s} p={[s * 0.99, 0.37, 0.02]} s={[0.2, 0.5, 0.9]} c={color} r={0.07} rough={0.95} tex="fabric" soft={{ puff: [0.012, 0.018, 0.006] }} />)}
    {[-0.59, 0, 0.59].map((x, i) => <Cushion key={x} p={[x, 0.35, 0.1]} s={[0.585, 0.18, 0.74]} c={color} puff={0.028} seed={i + 1} />)}
    {[-0.59, 0, 0.59].map((x, i) => <Cushion key={x} p={[x, 0.64, -0.21]} s={[0.57, 0.42, 0.19]} rot={[-0.2, 0, 0]} up="z" c={color} puff={0.04} seed={i + 5} />)}
    <Pillow p={[-0.72, 0.6, 0.0]} s={[0.44, 0.16, 0.44]} rot={[1.12, 0.22, 0.16]} c={ACCENT[0]} seed={2} />
    <Pillow p={[0.74, 0.6, -0.01]} s={[0.44, 0.16, 0.44]} rot={[1.14, -0.25, -0.1]} c={ACCENT[1]} seed={3} />
    <Pillow p={[0.5, 0.56, 0.07]} s={[0.46, 0.13, 0.3]} rot={[1.05, -0.1, 0.04]} c={ACCENT[2]} seed={4} />
  </>)
}

function Armchair({ color }: P) {
  return (<group scale={[0.85 / 0.78, 1, 0.85 / 0.805]}>
    <Legs x={0.35} z={0.35} h={0.16} splay={0.03} r={0.02} r2={0.012} c={WOOD} />
    <B p={[0, 0.22, 0.01]} s={[0.78, 0.13, 0.78]} c={shade(color, 0.9)} r={0.04} rough={0.95} tex="fabric" soft={{}} />
    <B p={[0, 0.54, -0.32]} s={[0.76, 0.6, 0.17]} rot={[-0.1, 0, 0]} c={color} r={0.07} rough={0.95} tex="fabric" soft={{ puff: [0.006, 0.02, 0.015] }} />
    {[-1, 1].map((s) => <B key={s} p={[s * 0.35, 0.4, 0.03]} s={[0.14, 0.4, 0.76]} rot={[0.05, 0, 0]} c={color} r={0.06} rough={0.95} tex="fabric" soft={{ puff: [0.01, 0.02, 0.006] }} />)}
    <Cushion p={[0, 0.35, 0.08]} s={[0.54, 0.16, 0.62]} c={color} puff={0.03} />
    <Pillow p={[0.04, 0.58, -0.12]} s={[0.42, 0.14, 0.32]} rot={[1.2, 0, 0.06]} c={ACCENT[1]} seed={6} />
  </group>)
}

function LSofa({ color, style }: PS) {
  const g = style === 'left' ? -1 : 1, dark = shade(color, 0.9)
  const soft = { rough: 0.95, tex: 'fabric' as const }
  return (<>
    {[[-1.14, -0.76], [1.14, -0.76], [-g * 1.14, 0.02], [g * 0.38, 0.78], [g * 1.14, 0.78], [g * 0.38, 0.02]].map(([x, z], i) => <Cy key={i} p={[x, 0.045, z]} r={0.022} r2={0.016} h={0.09} c={WOOD} />)}
    <B p={[0, 0.18, -0.37]} s={[2.46, 0.18, 0.9]} c={dark} r={0.03} {...soft} soft={{}} />
    <B p={[g * 0.77, 0.18, 0.4]} s={[0.92, 0.18, 0.86]} c={dark} r={0.03} {...soft} soft={{}} />
    <B p={[0, 0.5, -0.75]} s={[2.44, 0.64, 0.18]} c={color} r={0.06} {...soft} soft={{ puff: [0, 0.008, 0.012] }} />
    <B p={[-g * 1.14, 0.37, -0.37]} s={[0.2, 0.5, 0.9]} c={color} r={0.07} {...soft} soft={{ puff: [0.012, 0.018, 0.006] }} />
    <B p={[g * 1.14, 0.37, -0.37]} s={[0.2, 0.5, 0.9]} c={color} r={0.07} {...soft} soft={{ puff: [0.012, 0.018, 0.006] }} />
    {[-0.7, 0].map((x, i) => <Cushion key={x} p={[g * x - g * 0.0, 0.355, -0.29]} s={[0.69, 0.18, 0.74]} c={color} puff={0.028} seed={i + 1} />)}
    <Cushion p={[g * 0.7, 0.355, 0.08]} s={[0.69, 0.18, 1.48]} c={color} puff={0.03} seed={7} />
    <B p={[g * 1.12, 0.31, 0.44]} s={[0.2, 0.1, 0.76]} c={color} r={0.04} {...soft} soft={{}} />
    {[-0.7, 0, 0.7].map((x, i) => <Cushion key={x} p={[x, 0.65, -0.58]} s={[0.67, 0.43, 0.19]} rot={[-0.2, 0, 0]} up="z" c={color} puff={0.042} seed={i + 5} />)}
    <Pillow p={[g * 0.83, 0.61, -0.36]} s={[0.46, 0.16, 0.46]} rot={[1.12, -g * 0.25, 0.1]} c={ACCENT[0]} seed={2} />
    <Pillow p={[-g * 0.82, 0.61, -0.37]} s={[0.44, 0.16, 0.44]} rot={[1.12, g * 0.25, -0.12]} c={ACCENT[1]} seed={3} />
    <Drape p={[g * 0.7, 0.485, 0.52]} w={0.7} d={0.4} drop={0.16} sides={[g > 0, g < 0, false, false]} c={ACCENT[2]} folds={0.7} thick={0.014} />
  </>)
}

function Ottoman({ color, style }: PS) {
  if (style === 'round') return (<>
    <Cy p={[0, 0.03, 0]} r={0.29} h={0.05} seg={36} c={WOOD} tex="plain" />
    <Loft rings={[{ y: 0.055, x: 0.32, z: 0.32 }, { y: 0.07, x: 0.345, z: 0.345 }, { y: 0.2, x: 0.352, z: 0.352 }, { y: 0.34, x: 0.345, z: 0.345 }, { y: 0.39, x: 0.315, z: 0.315 }, { y: 0.412, x: 0.2, z: 0.2 }, { y: 0.416, x: 0.02, z: 0.02 }]} c={color} rough={0.95} />
    <Torus p={[0, 0.34, 0]} rot={[X, 0, 0]} r={0.346} t={0.006} seg={56} c={shade(color, 0.86)} rough={0.95} />
    <Sp p={[0, 0.413, 0]} r={0.016} sc={[1, 0.5, 1]} c={shade(color, 0.8)} rough={0.9} />
  </>)
  return (<>
    <Legs x={0.27} z={0.27} h={0.1} r={0.018} r2={0.012} c={WOOD} />
    <B p={[0, 0.18, 0]} s={[0.67, 0.16, 0.67]} c={shade(color, 0.92)} r={0.04} rough={0.95} tex="fabric" soft={{}} />
    <Cushion p={[0, 0.325, 0]} s={[0.68, 0.14, 0.68]} c={color} puff={0.026} />
  </>)
}

const SEAT_LEG = { c: OAK, rough: 0.5 }
function Chair({ color, style }: PS) {
  if (style === 'stool') return (<>
    <Legs x={0.18} z={0.18} h={0.63} splay={0.07} r={0.014} r2={0.012} {...MATT} />
    <Torus p={[0, 0.24, 0]} rot={[X, 0, 0]} r={0.205} t={0.008} {...MATT} />
    <Cy p={[0, 0.632, 0]} r={0.17} h={0.018} seg={32} c={OAK} tex="plain" />
    <Loft rings={[{ y: 0.64, x: 0.185, z: 0.185 }, { y: 0.655, x: 0.198, z: 0.198 }, { y: 0.68, x: 0.196, z: 0.196 }, { y: 0.698, x: 0.17, z: 0.17 }, { y: 0.702, x: 0.08, z: 0.08 }]} c={color} rough={0.92} />
    <Tube pts={[[-0.19, 0.67, -0.05], [-0.185, 0.82, -0.12], [0, 0.88, -0.2], [0.185, 0.82, -0.12], [0.19, 0.67, -0.05]]} r={0.011} {...MATT} />
  </>)
  return (<>
    <Legs x={0.2} z={0.21} h={0.43} splay={0.045} r={0.016} r2={0.011} {...SEAT_LEG} />
    {[-1, 1].map((s) => <B key={s} p={[s * 0.165, 0.4, 0]} s={[0.022, 0.035, 0.34]} c={OAK} r={0.006} rough={0.5} />)}
    {[-1, 1].map((s) => <B key={s} p={[0, 0.4, s * 0.175]} s={[0.33, 0.035, 0.022]} c={OAK} r={0.006} rough={0.5} />)}
    <B p={[0, 0.452, 0.012]} s={[0.44, 0.065, 0.44]} c={color} r={0.03} rough={0.92} tex="fabric" soft={{ puff: [0.004, 0.012, 0.004] }} />
    {[-1, 1].map((s) => <Tube key={s} pts={[[s * 0.155, 0.4, -0.17], [s * 0.16, 0.6, -0.205], [s * 0.15, 0.8, -0.236]]} r={0.011} {...SEAT_LEG} />)}
    <B p={[0, 0.715, -0.235]} s={[0.43, 0.3, 0.045]} rot={[-0.12, 0, 0]} c={color} r={0.022} rough={0.92} tex="fabric" soft={{ puff: [0.004, 0.012, 0.01], bend: 0.055 }} />
  </>)
}

/** Five-star base with castors and a gas lift up to height `top`. */
const StarBase = ({ r = 0.3, top, c = DARK }: { r?: number; top: number; c?: string }) => (<>
  <Cy p={[0, (top + 0.12) / 2 + 0.03, 0]} r={0.022} h={top - 0.1} {...CHROME} rough={0.2} />
  <Cy p={[0, 0.19, 0]} r={0.034} r2={0.044} h={0.18} c={c} rough={0.5} />
  {[0, 1, 2, 3, 4].map((i) => (
    <group key={i} rotation={[0, (i / 5) * Math.PI * 2, 0]}>
      <Tube pts={[[0, 0.12, 0.02], [0, 0.105, r * 0.5], [0, 0.075, r]]} r={0.017} c={c} rough={0.5} metal={0.2} />
      {[-1, 1].map((s) => <Cy key={s} p={[s * 0.014, 0.03, r]} rot={[0, 0, X]} r={0.03} h={0.018} seg={18} c="#17181a" rough={0.5} />)}
    </group>
  ))}
</>)

function OfficeChair({ color }: P) {
  return (<>
    <StarBase top={0.44} />
    <Bx p={[0, 0.425, 0]} s={[0.2, 0.03, 0.24]} c={DARK} />
    <B p={[0, 0.485, 0.02]} s={[0.5, 0.09, 0.49]} c={color} r={0.042} rough={0.93} tex="fabric" soft={{ puff: [0.006, 0.014, 0.01] }} />
    <Tube pts={[[0, 0.42, -0.1], [0, 0.44, -0.26], [0, 0.6, -0.3], [0, 0.82, -0.275]]} r={0.018} {...MATT} />
    <B p={[0, 0.82, -0.235]} s={[0.46, 0.54, 0.05]} rot={[-0.1, 0, 0]} c={color} r={0.024} rough={0.93} tex="fabric" soft={{ puff: [0.004, 0.004, 0.012], bend: 0.05 }} />
    <B p={[0, 0.68, -0.195]} s={[0.36, 0.14, 0.03]} rot={[-0.1, 0, 0]} c={shade(color, 1.25)} r={0.014} rough={0.93} tex="fabric" soft={{ bend: 0.035 }} />
    {[-1, 1].map((s) => (
      <group key={s}>
        <Tube pts={[[s * 0.2, 0.43, 0], [s * 0.285, 0.46, 0], [s * 0.285, 0.64, 0]]} r={0.014} {...MATT} />
        <B p={[s * 0.285, 0.655, 0.02]} s={[0.07, 0.028, 0.25]} c="#1b1c1f" r={0.013} rough={0.6} />
      </group>
    ))}
  </>)
}

/** Ergonomic chair: mesh back in a frame, lumbar pad, headrest, arms low enough to go under a desk top. */
function ErgoChair({ color }: P) {
  const frame = { c: '#33363b', rough: 0.5, metal: 0.15 }
  return (<>
    <StarBase r={0.29} top={0.42} />
    <Bx p={[0, 0.408, -0.02]} s={[0.22, 0.04, 0.26]} c={DARK} />
    <B p={[0, 0.462, 0.03]} s={[0.49, 0.075, 0.47]} c={color} r={0.036} rough={0.93} tex="fabric" soft={{ puff: [0.005, 0.014, 0.006] }} />
    <Tube pts={[[0, 0.4, -0.1], [0, 0.42, -0.24], [0, 0.56, -0.295], [0, 0.78, -0.275], [0, 0.96, -0.285]]} r={0.019} seg={12} {...frame} />
    {/* back: frame and stretched mesh */}
    <group position={[0, 0.74, -0.225]} rotation={[-0.09, 0, 0]}>
      <B p={[0, 0, 0]} s={[0.42, 0.46, 0.014]} c={shade(color, 1.3)} r={0.006} rough={0.95} tex="fabric" soft={{ bend: 0.045 }} />
      <Tube pts={[[-0.2, -0.22, 0.04], [-0.225, 0, 0.05], [-0.2, 0.22, 0.04], [0, 0.245, 0], [0.2, 0.22, 0.04], [0.225, 0, 0.05], [0.2, -0.22, 0.04], [0, -0.245, 0], [-0.2, -0.22, 0.04]]} r={0.012} {...frame} />
      <B p={[0, -0.1, 0.02]} s={[0.3, 0.12, 0.028]} c={color} r={0.013} rough={0.93} tex="fabric" soft={{ bend: 0.025 }} />
    </group>
    <B p={[0, 1.045, -0.265]} s={[0.28, 0.14, 0.045]} rot={[-0.05, 0, 0]} c={color} r={0.022} rough={0.93} tex="fabric" soft={{ bend: 0.03, puff: [0, 0.004, 0.008] }} />
    {[-1, 1].map((s) => (<group key={s}>
      <Tube pts={[[s * 0.16, 0.41, -0.03], [s * 0.275, 0.43, -0.03], [s * 0.285, 0.5, -0.03], [s * 0.28, 0.61, -0.03]]} r={0.015} {...frame} />
      <B p={[s * 0.275, 0.624, 0.0]} s={[0.075, 0.026, 0.24]} c="#222428" r={0.012} rough={0.65} />
    </group>))}
  </>)
}

/** Racing-style gaming chair: tall back with side wings and headrest, armrests, five-star base on wheels. */
function GamingChair({ color }: P) {
  const BODY = '#1f2025', L = { rough: 0.5, tex: 'plain' as const }
  return (<>
    <StarBase r={0.31} top={0.46} />
    <B p={[0, 0.5, 0.03]} s={[0.44, 0.11, 0.54]} c={BODY} r={0.045} {...L} soft={{ puff: [0, 0.014, 0.01] }} />
    {[-1, 1].map((s) => <B key={s} p={[s * 0.25, 0.53, 0.02]} s={[0.09, 0.14, 0.52]} rot={[0, 0, -s * 0.18]} c={color} r={0.042} {...L} soft={{ puff: [0.006, 0.012, 0.006] }} />)}
    <group position={[0, 0.9, -0.25]} rotation={[-0.16, 0, 0]}>
      <B p={[0, -0.03, 0]} s={[0.4, 0.7, 0.1]} c={BODY} r={0.045} {...L} soft={{ puff: [0, 0.01, 0.018] }} />
      {[-1, 1].map((s) => <B key={s} p={[s * 0.225, 0.06, 0.035]} s={[0.09, 0.46, 0.12]} rot={[0, -s * 0.35, -s * 0.06]} c={color} r={0.042} {...L} soft={{ puff: [0.006, 0.012, 0.006] }} />)}
      <B p={[0, 0.37, 0.0]} s={[0.3, 0.18, 0.085]} c={BODY} r={0.04} {...L} soft={{ puff: [0.006, 0.012, 0.01] }} />
      <Pillow p={[0, 0.28, 0.075]} s={[0.26, 0.08, 0.14]} rot={[X, 0, 0]} c={color} seed={2} />
      <Pillow p={[0, -0.24, 0.085]} s={[0.32, 0.09, 0.18]} rot={[X, 0, 0]} c={color} seed={5} />
      {[-0.07, 0.07].map((x) => <B key={x} p={[x, 0.07, 0.064]} s={[0.012, 0.44, 0.006]} c={color} r={0.003} {...L} />)}
    </group>
    {[-1, 1].map((s) => (
      <group key={s}>
        <Tube pts={[[s * 0.22, 0.45, 0.03], [s * 0.31, 0.47, 0.03], [s * 0.31, 0.65, 0.03]]} r={0.016} {...MATT} />
        <B p={[s * 0.31, 0.665, 0.04]} s={[0.085, 0.032, 0.27]} c="#17181b" r={0.014} rough={0.6} />
      </group>
    ))}
  </>)
}

/* ---------- tables ---------- */

function CoffeeTable({ color, style }: PS) {
  // round tops are drawn as an ellipse of the default footprint, so the size stretch turns them into circles when width = depth
  if (style === 'round') return (<>
    <Loft rings={[{ y: 0.35, x: 0.47, z: 0.282 }, { y: 0.362, x: 0.495, z: 0.297 }, { y: 0.385, x: 0.5, z: 0.3 }, { y: 0.398, x: 0.495, z: 0.297 }, { y: 0.4, x: 0.48, z: 0.288 }]} c={color} rough={0.42} grain />
    {[0, 1, 2].map((i) => { const a = (i / 3) * Math.PI * 2 + 0.5; return <Tube key={i} pts={[[Math.cos(a) * 0.28, 0.355, Math.sin(a) * 0.17], [Math.cos(a) * 0.38, 0, Math.sin(a) * 0.23]]} r={0.016} curve={false} c={shade(color, 0.85)} rough={0.5} /> })}
    <B p={[-0.12, 0.409, 0.05]} s={[0.2, 0.018, 0.14]} rot={[0, 0.3, 0]} c="#d9d2c4" r={0.003} rough={0.7} tex="plain" />
    <B p={[-0.12, 0.424, 0.05]} s={[0.18, 0.012, 0.125]} rot={[0, 0.12, 0]} c={BOOKS[1]} r={0.003} rough={0.7} tex="plain" />
  </>)
  return (<>
    <B p={[0, 0.383, 0]} s={[1.0, 0.034, 0.6]} c={color} r={0.008} rough={0.42} />
    <B p={[0, 0.34, 0]} s={[0.9, 0.045, 0.5]} c={shade(color, 0.9)} r={0.004} rough={0.5} />
    <Legs x={0.445} z={0.25} h={0.36} r={0.021} r2={0.014} splay={0.02} c={color} rough={0.5} />
    <B p={[0, 0.135, 0]} s={[0.86, 0.018, 0.46]} c={color} r={0.005} rough={0.5} />
    {[0, 1, 2].map((i) => <B key={i} p={[-0.24 + i * 0.006, 0.152 + i * 0.015, 0.02]} s={[0.24, 0.014, 0.18]} rot={[0, i * 0.08, 0]} c={BOOKS[[5, 8, 7][i]]} r={0.003} rough={0.65} tex="plain" />)}
    <Loft p={[0.22, 0.145, 0]} rings={[{ y: 0, x: 0.06, z: 0.06 }, { y: 0.012, x: 0.09, z: 0.09 }, { y: 0.06, x: 0.12, z: 0.12 }, { y: 0.06, x: 0.112, z: 0.112 }, { y: 0.016, x: 0.08, z: 0.08 }]} c="#d8cfbf" rough={0.6} />
  </>)
}

function DiningTable({ color, style }: PS) {
  if (style === 'round') return (<>
    <Loft rings={[{ y: 0.712, x: 0.66, z: 0.377 }, { y: 0.724, x: 0.69, z: 0.394 }, { y: 0.74, x: 0.7, z: 0.4 }, { y: 0.752, x: 0.695, z: 0.397 }, { y: 0.755, x: 0.68, z: 0.388 }]} seg={64} c={color} rough={0.42} grain />
    <Loft rings={[{ y: 0, x: 0.3, z: 0.171 }, { y: 0.012, x: 0.3, z: 0.171 }, { y: 0.03, x: 0.2, z: 0.114 }, { y: 0.1, x: 0.085, z: 0.049 }, { y: 0.35, x: 0.06, z: 0.034 }, { y: 0.62, x: 0.075, z: 0.043 }, { y: 0.715, x: 0.2, z: 0.114 }]} {...MATT} />
  </>)
  return (<>
    <B p={[0, 0.735, 0]} s={[1.4, 0.034, 0.8]} c={color} r={0.008} rough={0.42} />
    {[-1, 1].map((s) => <B key={s} p={[0, 0.68, s * 0.31]} s={[1.16, 0.075, 0.022]} c={shade(color, 0.94)} r={0.003} rough={0.5} />)}
    {[-1, 1].map((s) => <B key={s} p={[s * 0.6, 0.68, 0]} s={[0.022, 0.075, 0.6]} c={shade(color, 0.94)} r={0.003} rough={0.5} />)}
    <Legs x={0.62} z={0.325} h={0.718} r={0.034} r2={0.02} splay={0.015} c={color} rough={0.5} />
  </>)
}

function RoundTable({ color, style }: PS) {
  // drawn at the default Ø100 footprint; the size stretch keeps it round while width = depth
  const top = (<Loft rings={[{ y: 0.712, x: 0.45, z: 0.45 }, { y: 0.722, x: 0.488, z: 0.488 }, { y: 0.737, x: 0.5, z: 0.5 }, { y: 0.748, x: 0.495, z: 0.495 }, { y: 0.75, x: 0.485, z: 0.485 }]} seg={72} c={color} rough={0.42} grain />)
  if (style === 'legs') return (<>
    {top}
    <Torus p={[0, 0.685, 0]} rot={[X, 0, 0]} r={0.32} t={0.02} seg={56} c={shade(color, 0.9)} rough={0.5} />
    <Legs x={0.29} z={0.29} h={0.71} r={0.03} r2={0.016} splay={0.06} c={shade(color, 0.96)} rough={0.5} />
  </>)
  if (style === 'tripod') return (<>
    {top}
    <Cy p={[0, 0.69, 0]} r={0.12} h={0.04} seg={32} c={color} rough={0.5} tex="plain" />
    {[0, 1, 2].map((i) => { const a = (i * 2 * Math.PI) / 3; return <Tube key={i} pts={[[Math.cos(a + Math.PI) * 0.06, 0.69, Math.sin(a + Math.PI) * 0.06], [Math.cos(a) * 0.33, 0, Math.sin(a) * 0.33]]} r={0.024} curve={false} seg={12} c={color} rough={0.5} /> })}
  </>)
  if (style === 'cross') return (<>
    {top}
    {[Math.PI / 4, -Math.PI / 4].map((a, i) => (
      <group key={i} rotation={[0, a, 0]}>
        <B p={[0, 0.69, 0]} s={[0.68, 0.045, 0.05]} c={color} r={0.006} rough={0.5} />
        <B p={[0, 0.02, 0]} s={[0.62, 0.04, 0.05]} c={color} r={0.006} rough={0.5} />
        {[-1, 1].map((s) => <B key={s} p={[0, 0.355, 0]} s={[0.85, 0.045, 0.045]} rot={[0, 0, s * 0.83]} c={color} r={0.006} rough={0.5} />)}
      </group>
    ))}
  </>)
  return (<>
    {top}
    <Turned pts={[[0, 0], [0.27, 0], [0.27, 0.01], [0.2, 0.026], [0.12, 0.065], [0.07, 0.15], [0.048, 0.28], [0.042, 0.45], [0.046, 0.6], [0.075, 0.67], [0.14, 0.712], [0, 0.712]]} seg={64} c={color} rough={0.35} />
  </>)
}

function monitor(x: number, a: number, id: 'desk' | 'game', w = 0.56, h = 0.33) {
  return (
    <group key={x} position={[x, 0.76, -0.18]} rotation={[0, a, 0]}>
      <B p={[0, 0.005, 0.02]} s={[0.22, 0.01, 0.17]} c="#2a2c31" r={0.004} metal={0.5} rough={0.35} />
      <B p={[0, 0.15, -0.015]} s={[0.045, 0.3, 0.016]} c="#2a2c31" r={0.006} metal={0.5} rough={0.35} />
      <B p={[0, 0.29, 0.0]} s={[w * 0.5, h * 0.5, 0.03]} c="#1d1f23" r={0.012} rough={0.5} />
      <B p={[0, 0.29, 0.018]} s={[w, h, 0.016]} c="#17181c" r={0.006} rough={0.4} />
      <Screen p={[0, 0.294, 0.0268]} w={w - 0.012} h={h - 0.026} id={id} />
    </group>
  )
}
function Keyboard({ p, w = 0.42, base = '#24262b', key1 = '#3a3d44' }: { p: V3; w?: number; base?: string; key1?: string }) {
  const n = 14, k = (w - 0.02) / n
  return (
    <group position={p} rotation={[0.04, 0, 0]}>
      <B p={[0, 0, 0]} s={[w, 0.014, 0.13]} c={base} r={0.004} rough={0.5} tex="plain" />
      {[0, 1, 2, 3].flatMap((r) => Array.from({ length: n }, (_, i) => <Bx key={r + '-' + i} p={[-w / 2 + 0.01 + (i + 0.5) * k, 0.0105, -0.046 + r * 0.0245]} s={[k * 0.82, 0.007, 0.019]} c={(i === 0 || i === n - 1) && base !== '#f1f1ef' ? shade(key1, 0.8) : key1} rough={0.6} />))}
      <Bx p={[-w / 2 + 0.06, 0.0105, 0.052]} s={[0.09, 0.007, 0.019]} c={key1} rough={0.6} />
      <Bx p={[0, 0.0105, 0.052]} s={[w * 0.42, 0.007, 0.019]} c={key1} rough={0.6} />
      <Bx p={[w / 2 - 0.07, 0.0105, 0.052]} s={[0.11, 0.007, 0.019]} c={key1} rough={0.6} />
    </group>
  )
}
const Mouse = ({ p, c = '#24262b' }: { p: V3; c?: string }) => <Loft p={p} rings={[{ y: 0, x: 0.029, z: 0.05 }, { y: 0.012, x: 0.032, z: 0.054 }, { y: 0.026, x: 0.024, z: 0.042 }, { y: 0.033, x: 0.008, z: 0.016 }]} seg={24} c={c} rough={0.4} />

/** PC tower with a glass side and lit fans. */
const Tower = ({ p, glow }: { p: V3; glow: string }) => (
  <group position={p}>
    <B p={[0, 0, 0]} s={[0.21, 0.47, 0.44]} c="#191a1e" r={0.008} metal={0.3} rough={0.42} />
    <Bx p={[0.106, 0.01, 0]} s={[0.003, 0.42, 0.4]} c="#27303c" rough={0.05} metal={0.4} />
    {[0.14, 0, -0.14].map((y) => <group key={y} position={[0, y, 0.221]}>
      <Torus p={[0, 0, 0]} r={0.056} t={0.005} c={glow} glow={glow} gi={1.6} />
      <Cy p={[0, 0, 0]} rot={[X, 0, 0]} r={0.018} h={0.006} c="#2a2c33" />
      {[0, 1, 2, 3, 4, 5].map((i) => <Bx key={i} p={[Math.cos(i * 1.047) * 0.034, Math.sin(i * 1.047) * 0.034, 0]} rot={[0.4, 0, i * 1.047]} s={[0.03, 0.018, 0.002]} c="#3a3d47" />)}
    </group>)}
    {[-1, 1].flatMap((x) => [-1, 1].map((z) => <Bx key={x + '' + z} p={[x * 0.08, -0.242, z * 0.18]} s={[0.03, 0.014, 0.04]} c={BLACK} />))}
  </group>
)

/** Quiet black PC case with a fabric front, standing on the floor. */
const PlainTower = ({ p }: { p: V3 }) => (
  <group position={p}>
    <B p={[0, 0.245, 0]} s={[0.21, 0.45, 0.45]} c="#26282c" r={0.006} metal={0.25} rough={0.5} />
    <B p={[0, 0.245, 0.229]} s={[0.196, 0.43, 0.012]} c="#3a3d42" r={0.005} rough={0.95} tex="fabric" soft={{}} />
    <Cy p={[0.07, 0.472, 0.17]} r={0.009} h={0.004} seg={16} {...STEEL} />{[0.03, 0, -0.03].map((x) => <Bx key={x} p={[x, 0.471, 0.17]} s={[0.014, 0.002, 0.007]} c={BLACK} />)}
    <Bx p={[0.07, 0.475, 0.17]} s={[0.003, 0.001, 0.003]} c="#ffffff" glow="#ffffff" gi={1.2} />
    {[-1, 1].flatMap((x) => [-1, 1].map((z) => <Cy key={x + '' + z} p={[x * 0.075, 0.01, z * 0.18]} r={0.016} h={0.02} seg={14} c={BLACK} />))}
  </group>
)

function Desk({ color, style }: PS) {
  return (<>
    <B p={[0, 0.742, 0]} s={[1.4, 0.028, 0.65]} c={color} r={0.006} rough={0.45} />
    {[-1, 1].map((s) => (
      <group key={s}>
        {[-1, 1].map((z) => <Bx key={z} p={[s * 0.65, 0.364, z * 0.28]} s={[0.035, 0.728, 0.035]} {...MATT} />)}
        <Bx p={[s * 0.65, 0.71, 0]} s={[0.035, 0.035, 0.53]} {...MATT} /><Bx p={[s * 0.65, 0.018, 0]} s={[0.035, 0.035, 0.53]} {...MATT} />
      </group>
    ))}
    <Bx p={[0, 0.7, -0.28]} s={[1.27, 0.035, 0.03]} {...MATT} />
    <B p={[-0.42, 0.675, 0.05]} s={[0.4, 0.09, 0.46]} c={color} r={0.004} rough={0.5} />
    <Bx p={[-0.42, 0.675, 0.283]} s={[0.1, 0.01, 0.008]} {...MATT} />
    {style !== 'plain' && (<>
      {monitor(-0.3, 0.14, 'desk')}{monitor(0.3, -0.14, 'desk')}
      <B p={[-0.02, 0.758, 0.13]} s={[0.78, 0.004, 0.3]} c="#4b4f57" r={0.002} rough={0.95} tex="fabric" />
      <Keyboard p={[-0.08, 0.769, 0.13]} base="#d7d9dc" key1="#f4f5f6" />
      <Mouse p={[0.24, 0.76, 0.13]} c="#eceef0" />
      <Cy p={[0.58, 0.8, 0.08]} r={0.036} r2={0.032} h={0.09} c="#e9e3d7" rough={0.4} />
      <Torus p={[0.618, 0.8, 0.08]} r={0.022} t={0.005} seg={20} c="#e9e3d7" rough={0.4} />
      <PotPlant p={[-0.62, 0.756, -0.2]} s={0.9} />
      <Tower p={[0.46, 0.25, -0.02]} glow="#6aa5ff" />
    </>)}
  </>)
}

/** Wooden work desk with two 27" monitors (one when the desk is narrower than 1.3 m), keyboard, mouse and a PC tower below.
 *  Everything on and under the desk keeps its real size whatever the width w of the desk is. */
function WorkDesk({ color, w = 1.6 }: P & { w?: number }) {
  const leg = shade(color, 0.94), one = w < 1.3, W27 = 0.614, H27 = 0.364
  return (<>
    <B p={[0, 0.742, 0]} s={[1.6, 0.032, 0.75]} c={color} r={0.007} rough={0.45} />
    {/* frame set back under the top: legs, side rails and a back rail, the front stays free for the chair */}
    {[-1, 1].map((s) => (<group key={s}>
      {[-1, 1].map((z) => <Cy key={z} p={[s * 0.745, 0.363, z * 0.32]} rot={[z * 0.04, 0, -s * 0.025]} r={0.027} r2={0.018} h={0.728} seg={20} c={leg} rough={0.48} tex="wood" />)}
      <B p={[s * 0.738, 0.695, 0]} s={[0.026, 0.06, 0.6]} c={leg} r={0.004} rough={0.48} />
    </group>))}
    <B p={[0, 0.695, -0.315]} s={[1.46, 0.06, 0.026]} c={leg} r={0.004} rough={0.48} />
    <Bx p={[0, 0.65, -0.26]} s={[0.9, 0.012, 0.12]} {...MATT} /><Bx p={[0, 0.675, -0.2]} s={[0.9, 0.06, 0.004]} {...MATT} />
    <group scale={[1.6 / w, 1, 1]}>
      {one ? monitor(0, 0, 'desk', W27, H27) : <>{monitor(-0.318, 0.16, 'desk', W27, H27)}{monitor(0.318, -0.16, 'desk', W27, H27)}</>}
      <B p={[0.02, 0.76, 0.16]} s={[0.8, 0.004, 0.32]} c="#62666c" r={0.002} rough={0.95} tex="fabric" />
      <Keyboard p={[-0.06, 0.772, 0.17]} base="#d7d9dc" key1="#f4f5f6" />
      <Mouse p={[0.27, 0.762, 0.17]} c="#eceef0" />
      {!one && (<>
        <PotPlant p={[0.7, 0.758, -0.22]} s={1.05} />
        <B p={[-0.66, 0.766, 0.1]} s={[0.15, 0.016, 0.21]} rot={[0, 0.12, 0]} c="#3f4a52" r={0.003} rough={0.7} tex="plain" />
        <Cy p={[-0.64, 0.778, 0.1]} rot={[X, 0, 0.35]} r={0.004} h={0.14} seg={8} c={DARK} />
      </>)}
      <Cy p={[one ? 0.42 : 0.55, 0.803, 0.12]} r={0.039} r2={0.034} h={0.09} c="#e9e3d7" rough={0.4} /><Cy p={[one ? 0.42 : 0.55, 0.8475, 0.12]} r={0.034} h={0.004} c="#4a3222" rough={0.3} tex="plain" />
      <Torus p={[one ? 0.461 : 0.591, 0.803, 0.12]} r={0.022} t={0.005} seg={20} c="#e9e3d7" rough={0.4} />
      <PlainTower p={[one ? -0.42 : -0.56, 0, -0.02]} />
    </group>
  </>)
}

function CornerDesk({ color, style }: PS) {
  const g = style === 'left' ? -1 : 1
  return (<>
    <B p={[0, 0.74, -0.375]} s={[1.6, 0.032, 0.65]} c={color} r={0.006} rough={0.45} />
    <B p={[g * 0.5, 0.74, 0.325]} s={[0.6, 0.032, 0.748]} c={color} r={0.006} rough={0.45} />
    {[[-0.75, -0.65], [0.75, -0.65], [-g * 0.75, -0.1], [g * 0.75, 0.65], [g * 0.24, 0.65]].map(([x, z], i) => <Bx key={i} p={[x, 0.362, z]} s={[0.04, 0.724, 0.04]} {...MATT} />)}
    <Bx p={[0, 0.7, -0.65]} s={[1.46, 0.04, 0.03]} {...MATT} /><Bx p={[-g * 0.75, 0.7, -0.375]} s={[0.03, 0.04, 0.51]} {...MATT} /><Bx p={[g * 0.75, 0.7, 0]} s={[0.03, 0.04, 1.26]} {...MATT} /><Bx p={[g * 0.5, 0.7, 0.65]} s={[0.48, 0.04, 0.03]} {...MATT} />
    <B p={[g * 0.5, 0.36, 0.3]} s={[0.42, 0.6, 0.5]} c={color} r={0.004} rough={0.5} />
    {[0, 1, 2].map((i) => <Front key={i} p={[g * 0.5, 0.17 + i * 0.195, 0.562]} w={0.41} h={0.19} c={color} />)}
    {[0, 1, 2].map((i) => <Handle key={i} p={[g * 0.5, 0.21 + i * 0.195, 0.562]} c={DARK} />)}
  </>)
}

/* ---------- bedroom ---------- */

function Bed({ color, style }: PS) {
  const low = style === 'platform', wood = style === 'wood'
  const y = low ? 0.16 : 0.26 // underside of the mattress
  const frame = low || wood ? WOOD : '#6d6a70', cloth = low || wood ? {} : { rough: 0.95, tex: 'fabric' as const }
  const top = y + 0.22
  return (<group scale={[1.6 / 1.74, 1, 2.0 / 2.05]}>
    {low
      ? <B p={[0, 0.05, 0.02]} s={[1.5, 0.1, 1.85]} c="#2d2a28" r={0.01} />
      : <Legs x={0.76} z={0.93} h={0.12} r={0.026} r2={0.018} c={wood ? WOOD : OAK} />}
    <B p={[0, y - 0.06, 0.0]} s={[1.7, low ? 0.12 : 0.17, 2.04]} c={frame} r={0.02} rough={0.5} {...cloth} soft={{}} />
    <B p={[0, y + 0.11, 0.015]} s={[1.6, 0.22, 1.95]} c={shade(color, 1.02)} r={0.07} rough={0.95} tex="fabric" soft={{ puff: [0.006, 0.01, 0.006] }} />
    {/* headboard */}
    {wood ? (<>
      {[-1, 1].map((s) => <B key={s} p={[s * 0.83, 0.55, -1.0]} s={[0.05, 1.1, 0.045]} c={WOOD} r={0.01} rough={0.5} />)}
      {[0.5, 0.66, 0.82, 0.98].map((h) => <B key={h} p={[0, h, -1.0]} s={[1.62, 0.13, 0.026]} c={WOOD} r={0.006} rough={0.5} />)}
    </>) : low
      ? <B p={[0, 0.42, -1.0]} s={[1.7, 0.52, 0.045]} c={WOOD} r={0.012} rough={0.5} />
      : (<>
        <B p={[0, 0.58, -1.005]} s={[1.74, 0.98, 0.04]} c={shade(frame, 0.85)} r={0.018} rough={0.95} tex="fabric" soft={{}} />
        {Array.from({ length: 7 }, (_, i) => <B key={i} p={[-0.738 + i * 0.246, 0.6, -0.968]} s={[0.243, 0.92, 0.055]} c={frame} r={0.026} rough={0.95} tex="fabric" soft={{ puff: [0, 0.004, 0.018] }} />)}
      </>)}
    {/* bedding: sheet, duvet folded back at the pillows, throw at the foot */}
    <Drape p={[0, top + 0.03, 0.29]} w={1.63} d={1.42} drop={low ? 0.16 : 0.27} c={LINEN} seed={2} folds={0.65} thick={0.03} />
    <B p={[0, top + 0.055, -0.36]} s={[1.67, 0.05, 0.26]} c={shade(color, 1.06)} r={0.024} rough={0.96} tex="fabric" soft={{ puff: [0, 0.008, 0.006], wrinkle: 0.005, seed: 4 }} />
    <Drape p={[0, top + 0.072, 0.62]} w={1.69} d={0.52} drop={low ? 0.19 : 0.31} sides={[true, true, false, false]} c="#8aa0b5" seed={5} folds={0.5} thick={0.02} />
    {[-1, 1].map((s) => <Pillow key={s} p={[s * 0.4, top + 0.14, -0.76]} s={[0.7, 0.2, 0.46]} rot={[0.5, 0, 0]} c="#faf8f4" seed={s + 3} />)}
    {[-1, 1].map((s) => <Pillow key={s} p={[s * 0.36, top + 0.19, -0.6]} s={[0.62, 0.17, 0.42]} rot={[0.82, s * 0.06, 0]} c={shade(color, 0.96)} seed={s + 6} />)}
    <Pillow p={[0.02, top + 0.16, -0.43]} s={[0.46, 0.14, 0.28]} rot={[0.9, 0, 0.03]} c="#8aa0b5" seed={9} />
  </group>)
}

function Nightstand({ color }: P) {
  return (<>
    <Legs x={0.19} z={0.16} h={0.13} r={0.016} r2={0.01} splay={0.015} c={shade(color, 0.85)} />
    <B p={[0, 0.305, -0.005]} s={[0.45, 0.35, 0.385]} c={color} r={0.008} rough={0.48} />
    <Bx p={[0, 0.305, 0.188]} s={[0.418, 0.318, 0.003]} c={GAP} rough={0.85} tex="plain" />
    {[0.386, 0.224].map((y) => <group key={y}><Front p={[0, y, 0.194]} w={0.416} h={0.157} c={shade(color, 1.05)} t={0.012} /><Sp p={[0, y, 0.203]} r={0.01} c="#c9a24a" metal={0.85} rough={0.3} /></group>)}
    <B p={[0, 0.49, 0]} s={[0.45, 0.02, 0.4]} c={color} r={0.005} rough={0.42} />
    <B p={[0.1, 0.508, 0.07]} s={[0.13, 0.016, 0.18]} rot={[0, 0.2, 0]} c={BOOKS[1]} r={0.003} rough={0.7} tex="plain" />
  </>)
}

function Wardrobe({ color, w = 3, style }: PS & { w?: number }) {
  const side = [-1, 1].map((s) => <B key={s} p={[s * (w / 2 - 0.009), 1.2, 0]} s={[0.018, 2.4, 0.6]} c={color} r={0.002} rough={0.5} />)
  const body = (<>
    <Bx p={[0, 1.24, -0.02]} s={[w - 0.02, 2.3, 0.54]} c={shade(color, 0.9)} rough={0.6} />
    <Bx p={[0, 0.035, -0.02]} s={[w - 0.04, 0.07, 0.5]} c={shade(color, 0.45)} rough={0.7} tex="plain" />
    <B p={[0, 2.385, 0.0]} s={[w, 0.03, 0.6]} c={color} r={0.003} rough={0.5} />
    {side}
  </>)
  if (style === 'sliding') {
    const k = Math.max(2, Math.round(w / 0.9)), pw = (w - 0.04) / k
    return (<>
      {body}
      <Bx p={[0, 0.085, 0.27]} s={[w - 0.04, 0.02, 0.055]} {...STEEL} /><Bx p={[0, 2.355, 0.27]} s={[w - 0.04, 0.03, 0.055]} {...STEEL} />
      {Array.from({ length: k }, (_, i) => {
        const x = -w / 2 + 0.02 + pw * (i + 0.5), z = 0.262 + (i % 2) * 0.024, mir = i % 2 === 0
        return (<group key={i}>
          <B p={[x, 1.22, z]} s={[pw + 0.02, 2.24, 0.018]} c={mir ? '#dbe4e8' : shade(color, 1.02)} r={0.002} rough={mir ? 0.12 : 0.35} metal={mir ? 0.55 : 0} />
          {[-1, 1].map((s) => <Bx key={s} p={[x + s * (pw / 2 - 0.004), 1.22, z + 0.004]} s={[0.026, 2.24, 0.022]} {...MATT} />)}
          {!mir && [0.78, 1.66].map((y) => <Bx key={y} p={[x, y, z + 0.0095]} s={[pw - 0.04, 0.004, 0.002]} c={GAP} tex="plain" />)}
        </group>)
      })}
    </>)
  }
  const n = Math.max(2, Math.round(w / 0.5)), dw = (w - 0.036) / n
  return (<>
    {body}
    <Bx p={[0, 1.225, 0.272]} s={[w - 0.04, 2.28, 0.012]} c={GAP} rough={0.9} tex="plain" />
    {Array.from({ length: n }, (_, i) => {
      const x = -w / 2 + 0.018 + dw * (i + 0.5)
      return (<group key={i}>
        <Front p={[x, 1.225, 0.297]} w={dw} h={2.28} c={color} rough={0.42} frame />
        <Handle p={[x + (i % 2 ? -1 : 1) * (dw / 2 - 0.036), 1.08, 0.302]} w={0.26} up c="#2b2b2e" />
      </group>)
    })}
  </>)
}

function Dresser({ color }: P) {
  return (<>
    <Legs x={0.45} z={0.18} h={0.14} r={0.02} r2={0.012} splay={0.02} c={OAK} />
    <B p={[0, 0.49, 0]} s={[1.0, 0.7, 0.435]} c={color} r={0.008} rough={0.48} />
    <Bx p={[0, 0.48, 0.2172]} s={[0.96, 0.65, 0.003]} c={GAP} rough={0.9} tex="plain" />
    {[0.265, 0.482].flatMap((y) => [<Front key={y} p={[0, y, 0.23]} w={0.955} h={0.212} c={color} t={0.012} />, ...[-0.24, 0.24].map((x) => <Sp key={y + '' + x} p={[x, y, 0.242]} r={0.013} c="#c9a24a" metal={0.85} rough={0.3} />)])}
    {[-0.24, 0.24].map((x) => <group key={x}><Front p={[x, 0.699, 0.23]} w={0.475} h={0.212} c={color} t={0.012} /><Sp p={[x, 0.699, 0.242]} r={0.013} c="#c9a24a" metal={0.85} rough={0.3} /></group>)}
    <B p={[0, 0.838, 0]} s={[1.0, 0.024, 0.45]} c={color} r={0.006} rough={0.42} />
  </>)
}
function ShoeCabinet({ color }: P) {
  return (<>
    <Bx p={[0, 0.03, -0.01]} s={[0.86, 0.06, 0.25]} c={DARK} tex="plain" />
    <B p={[0, 0.62, -0.005]} s={[0.9, 1.12, 0.285]} c={color} r={0.006} rough={0.48} />
    <Bx p={[0, 0.62, 0.1385]} s={[0.872, 1.09, 0.003]} c={GAP} rough={0.9} tex="plain" />
    {[-0.217, 0.217].flatMap((x) => [0.255, 0.62, 0.985].map((y) => <group key={x + '' + y}><Front p={[x, y, 0.15]} w={0.432} h={0.36} c={color} t={0.012} /><Bx p={[x, y + 0.17, 0.153]} s={[0.12, 0.012, 0.012]} {...MATT} /></group>))}
    <B p={[0, 1.19, 0]} s={[0.9, 0.02, 0.3]} c={shade(color, 0.98)} r={0.005} rough={0.4} />
  </>)
}

function Bookcase({ color, style }: PS) {
  // open rack: four corner posts and shelf boards, no back and no sides: everything can be reached from any side
  if (style === 'open') return (<>
    {[[-0.385, -0.135], [0.385, -0.135], [-0.385, 0.135], [0.385, 0.135]].map(([x, z], i) => <Bx key={i} p={[x, 1.0, z]} s={[0.026, 2.0, 0.026]} {...MATT} />)}
    {[-1, 1].flatMap((s) => [0.02, 1.985].map((y) => <Bx key={s + '' + y} p={[s * 0.385, y, 0]} s={[0.022, 0.022, 0.26]} {...MATT} />))}
    {[0.05, 0.45, 0.85, 1.25, 1.65, 1.975].map((y) => <B key={y} p={[0, y, 0]} s={[0.76, 0.026, 0.3]} c={color} r={0.004} rough={0.48} />)}
    <Books x0={-0.35} x1={-0.02} y={0.463} h={0.28} d={0.2} seed={3} /><Books x0={0.02} x1={0.35} y={1.263} h={0.27} d={0.19} seed={5} />
    {[0, 1, 2].map((i) => <B key={i} p={[0.18, 0.478 + i * 0.03, 0]} s={[0.26 - i * 0.02, 0.028, 0.19]} rot={[0, i * 0.1, 0]} c={BOOKS[i * 2 + 1]} r={0.003} rough={0.7} tex="plain" />)}
    <PotPlant p={[-0.18, 0.863, 0]} s={1.7} /><Turned p={[0.18, 0.863, 0]} pts={[[0, 0], [0.05, 0], [0.085, 0.07], [0.07, 0.16], [0.03, 0.21], [0.034, 0.23], [0.025, 0.23], [0, 0.2]]} c="#d8d2c6" rough={0.45} />
    <B p={[-0.18, 1.345, 0]} s={[0.28, 0.16, 0.22]} c="#b39a78" r={0.02} rough={0.92} tex="fabric" soft={{}} />
    <B p={[0.16, 0.14, 0]} s={[0.34, 0.15, 0.24]} c="#c9bda9" r={0.02} rough={0.92} tex="fabric" soft={{}} /><B p={[-0.2, 0.14, 0]} s={[0.3, 0.15, 0.24]} c="#9c8f80" r={0.02} rough={0.92} tex="fabric" soft={{}} />
    <PotPlant p={[0.2, 1.663, 0.02]} s={1.4} trail seed={7} /><Books x0={-0.34} x1={-0.06} y={1.663} h={0.24} d={0.18} seed={9} />
  </>)
  const ys = [0.06, 0.44, 0.82, 1.2, 1.58]
  return (<>
    <Bx p={[0, 0.025, 0]} s={[0.76, 0.05, 0.26]} c={shade(color, 0.6)} tex="plain" />
    <Bx p={[0, 1.0, -0.144]} s={[0.78, 1.96, 0.01]} c={shade(color, 0.9)} rough={0.6} />
    {[-1, 1].map((s) => <B key={s} p={[s * 0.39, 1.01, 0]} s={[0.02, 1.96, 0.3]} c={color} r={0.003} rough={0.48} />)}
    {[...ys, 1.98].map((y) => <B key={y} p={[0, y, 0]} s={[0.762, 0.022, 0.29]} c={color} r={0.003} rough={0.48} />)}
    {ys.slice(1).map((y, r) => (<group key={y}>
      <Books x0={r % 2 ? -0.1 : -0.37} x1={r % 2 ? 0.37 : 0.08} y={y + 0.011} z={-0.03} h={0.28} d={0.2} seed={r * 3 + 2} />
      {r === 0 && <B p={[0.23, y + 0.11, 0]} s={[0.26, 0.19, 0.24]} c="#b39a78" r={0.015} rough={0.92} tex="fabric" soft={{}} />}
      {r === 1 && <PotPlant p={[-0.24, y + 0.011, 0]} s={1.5} />}
      {r === 2 && <Turned p={[0.23, y + 0.011, 0]} pts={[[0, 0], [0.05, 0], [0.085, 0.07], [0.07, 0.16], [0.03, 0.21], [0.034, 0.23], [0.025, 0.23], [0, 0.2]]} c="#e4ddcf" rough={0.45} />}
      {r === 3 && <PotPlant p={[-0.24, y + 0.011, 0.02]} s={1.5} trail seed={8} />}
    </group>))}
    {[-1, 1].map((s) => <group key={s}><Front p={[s * 0.19, 0.25, 0.15]} w={0.376} h={0.35} c={color} t={0.014} /><Sp p={[s * 0.035, 0.33, 0.16]} r={0.01} {...MATT} /></group>)}
  </>)
}

function Shelf({ color }: P) {
  return (<>
    <B p={[0, 0.015, 0]} s={[1.2, 0.03, 0.25]} c={color} r={0.004} rough={0.48} />
    {[-0.45, 0.45].map((x) => <group key={x}><Bx p={[x, -0.055, -0.118]} s={[0.022, 0.12, 0.008]} {...MATT} /><Bx p={[x, -0.004, -0.02]} s={[0.022, 0.008, 0.2]} {...MATT} /><Bx p={[x, -0.05, -0.06]} s={[0.012, 0.008, 0.14]} rot={[0.72, 0, 0]} {...MATT} /></group>)}
    <Books x0={-0.55} x1={-0.22} y={0.03} z={-0.02} h={0.23} d={0.16} seed={4} />
    <Turned p={[-0.12, 0.03, 0.01]} pts={[[0, 0], [0.028, 0], [0.045, 0.04], [0.038, 0.09], [0.018, 0.115], [0.02, 0.125], [0.014, 0.125], [0, 0.1]]} c="#c98a6a" rough={0.6} />
    <B p={[0.1, 0.12, -0.07]} s={[0.15, 0.18, 0.014]} rot={[-0.12, 0, 0]} c="#2b2b2d" r={0.003} rough={0.5} tex="plain" />
    <Picture p={[0.1, 0.121, -0.0615]} rot={[-0.12, 0, 0]} w={0.13} h={0.16} map={artMap(2)} plain={{ c: '#d9b48a', r: 0.9 }} />
    <PotPlant p={[0.36, 0.03, 0.01]} s={1.15} trail seed={5} />
    {[0, 1].map((i) => <B key={i} p={[0.22, 0.04 + i * 0.02, 0.01]} s={[0.12, 0.018, 0.16]} rot={[0, i * 0.12, 0]} c={BOOKS[i + 7]} r={0.002} rough={0.7} tex="plain" />)}
  </>)
}

/* ---------- media ---------- */

function TvUnit({ color, open }: P & { open?: boolean }) {
  return (<>
    <Legs x={0.82} z={0.14} h={0.14} r={0.018} r2={0.011} splay={0.02} c={OAK} />
    <B p={[0, 0.29, 0]} s={[1.8, 0.3, 0.385]} c={color} r={0.008} rough={0.48} />
    <Bx p={[0, 0.29, 0.1925]} s={[1.765, 0.266, 0.003]} c={GAP} rough={0.9} tex="plain" />
    {[-0.59, 0.59].map((x) => <Front key={x} p={[x, 0.29, 0.206]} w={0.58} h={0.262} c={color} t={0.013} />)}
    {Array.from({ length: 22 }, (_, i) => <B key={i} p={[-0.284 + i * 0.027, 0.29, 0.2]} s={[0.016, 0.262, 0.013]} c={OAK} r={0.003} rough={0.5} />)}
    {[-1, 1].map((s) => <B key={s} p={[s * 0.32, 0.444, -0.02]} s={[0.03, 0.008, 0.2]} {...MATT} r={0.003} />)}
    {[-1, 1].map((s) => <Bx key={s} p={[s * 0.32, 0.49, -0.04]} s={[0.018, 0.09, 0.014]} {...MATT} />)}
    <B p={[0, 0.89, -0.05]} s={[1.28, 0.74, 0.03]} c="#141518" r={0.006} rough={0.35} />
    {open ? <Bx p={[0, 0.893, -0.034]} s={[1.262, 0.716, 0.004]} c="#0a0c10" rough={0.08} metal={0.25} /> : <Screen p={[0, 0.893, -0.034]} w={1.262} h={0.716} id="tv" glow={0.4} />}
    <B p={[0, 0.472, 0.09]} s={[0.78, 0.055, 0.08]} c="#1c1d20" r={0.02} rough={0.8} tex="fabric" soft={{}} />
    <PotPlant p={[-0.76, 0.44, 0.02]} s={1.5} />
    {[0, 1].map((i) => <B key={i} p={[0.75, 0.452 + i * 0.024, 0.03]} s={[0.2, 0.022, 0.15]} rot={[0, i * 0.15, 0]} c={BOOKS[i * 3 + 5]} r={0.003} rough={0.7} tex="plain" />)}
  </>)
}
function Tv({ color, open }: P & { open?: boolean }) {
  return (<>
    <B p={[0, 0.35, -0.022]} s={[0.5, 0.36, 0.016]} c={DARK} r={0.004} />
    <B p={[0, 0.35, 0.002]} s={[1.2, 0.7, 0.032]} c={color} r={0.006} rough={0.35} />
    {open ? <Bx p={[0, 0.353, 0.0188]} s={[1.184, 0.678, 0.004]} c="#0a0c10" rough={0.08} metal={0.25} /> : <Screen p={[0, 0.353, 0.0188]} w={1.184} h={0.678} id="tv" glow={0.4} />}
    <Bx p={[0, 0.007, 0.0175]} s={[0.05, 0.004, 0.003]} c="#8d9196" metal={0.7} rough={0.3} />
  </>)
}

/* ---------- kitchen ---------- */

/** Doors, drawers, an oven under the hob, sink with tap: all sized from the real width. */
function Kitchen({ color: own, w = 2.9, style, open }: PS & { w?: number; open?: boolean }) {
  const wal = style === 'walnut', color = wal ? WALNUT : own, stone = wal ? 'marble' as const : 'plain' as const
  const { n, dw, at, iSink, iHob, xs, xh } = kitchenPlan(w)
  const iDw = iSink > 0 && iSink - 1 !== iHob ? iSink - 1 : (iSink + 1 < n && iSink + 1 !== iHob ? iSink + 1 : -1)
  const TOP = wal ? '#f4f2ef' : '#4a4c50', sw = Math.min(0.5, dw - 0.06), gola = <Bx p={[0, 0.848, 0.272]} s={[w - 0.04, 0.02, 0.02]} c={GAP} tex="plain" />
  return (<>
    <Bx p={[0, 0.05, -0.02]} s={[w - 0.02, 0.1, 0.5]} c="#33343a" rough={0.7} />
    {/* carcass, lower where the sink hangs in it */}
    <Bx p={[0, 0.41, -0.015]} s={[w, 0.62, 0.555]} c={shade(color, 0.9)} rough={0.6} />
    {[[-w / 2, xs - sw / 2], [xs + sw / 2, w / 2]].map(([a, b], i) => <Bx key={i} p={[(a + b) / 2, 0.79, -0.015]} s={[b - a, 0.14, 0.555]} c={shade(color, 0.9)} rough={0.6} />)}
    <Bx p={[0, 0.47, 0.2635]} s={[w - 0.004, 0.74, 0.004]} c={GAP} rough={0.9} tex="plain" />
    {gola}
    {Array.from({ length: n }, (_, i) => {
      const x = at(i)
      if (i === iHob) return (<group key={i}>
        <B p={[x, 0.53, 0.278]} s={[dw - 0.006, 0.58, 0.026]} c="#1a1b1e" r={0.004} rough={0.18} metal={0.2} />
        <Bx p={[x, 0.46, 0.2915]} s={[dw - 0.12, 0.34, 0.002]} c="#2d2622" rough={0.06} metal={0.3} />
        <Cy p={[x, 0.685, 0.318]} rot={[0, 0, X]} r={0.009} h={dw - 0.1} seg={12} {...STEEL} />
        {[-1, 1].map((s) => <Bx key={s} p={[x + s * (dw / 2 - 0.08), 0.685, 0.304]} s={[0.012, 0.012, 0.026]} {...STEEL} />)}
        {[-0.16, 0.16].map((d) => <Cy key={d} p={[x + d, 0.77, 0.3]} rot={[X, 0, 0]} r={0.018} h={0.022} {...STEEL} />)}
        <Bx p={[x, 0.77, 0.2925]} s={[0.13, 0.034, 0.002]} c="#0c1a22" glow="#7fd0ff" gi={0.35} />
        <Front p={[x, 0.17, 0.29]} w={dw} h={0.135} c={color} />
      </group>)
      if (open && i === iDw) return (
        <group key={i} position={[x, 0, 0]}>
          {/* Open built-in dishwasher: stainless tub, tilted door & pulled-out dish rack with plates */}
          <Bx p={[0, 0.47, 0.02]} s={[dw - 0.04, 0.7, 0.5]} c="#adb3b8" metal={0.7} rough={0.3} />
          <group position={[0, 0.12, 0.28]} rotation={[1.22, 0, 0]}>
            <Front p={[0, 0.36, 0.012]} w={dw} h={0.72} c={color} />
            <Bx p={[0, 0.36, -0.01]} s={[dw - 0.04, 0.68, 0.016]} {...STEEL} />
            <Bx p={[0, 0.69, -0.018]} s={[dw - 0.08, 0.036, 0.018]} c="#23252a" />
          </group>
          {/* Pulled-out lower wire rack with ceramic plates */}
          <Bx p={[0, 0.24, 0.44]} s={[dw - 0.08, 0.02, 0.42]} c="#8a9096" metal={0.75} rough={0.35} />
          {[-0.14, -0.07, 0, 0.07, 0.14].map((px) => <Cy key={px} p={[px, 0.34, 0.46]} rot={[0, 0, X]} r={0.1} h={0.014} seg={24} c="#f6f6f3" rough={0.18} />)}
        </group>
      )
      if (i === iSink || i % 3 === 2) return <Front key={i} p={[x, 0.47, 0.29]} w={dw} h={0.74} c={color} />
      return <group key={i}>{[[0.23, 0.26], [0.485, 0.245], [0.725, 0.228]].map(([y, h]) => <Front key={y} p={[x, y, 0.29]} w={dw} h={h} c={color} />)}</group>
    })}
    {/* worktop with the sink cut out of it */}
    {[[-w / 2, xs - sw / 2], [xs + sw / 2, w / 2]].map(([a, b], i) => <B key={i} p={[(a + b) / 2, 0.883, 0.0]} s={[b - a + (i ? 0.005 : 0.005), 0.034, 0.62]} c={TOP} r={0.003} rough={0.22} tex={stone} />)}
    <Bx p={[xs, 0.883, 0.255]} s={[sw + 0.002, 0.034, 0.11]} c={TOP} rough={0.22} tex={stone} /><Bx p={[xs, 0.883, -0.24]} s={[sw + 0.002, 0.034, 0.14]} c={TOP} rough={0.22} tex={stone} />
    <Bx p={[xs, 0.74, 0.015]} s={[sw, 0.008, 0.37]} c="#8b9094" metal={0.85} rough={0.35} />
    {[-1, 1].map((s) => <Bx key={s} p={[xs + s * (sw / 2 - 0.003), 0.815, 0.015]} s={[0.006, 0.15, 0.37]} {...STEEL} />)}
    {[-1, 1].map((s) => <Bx key={s} p={[xs, 0.815, 0.015 + s * 0.182]} s={[sw, 0.15, 0.006]} {...STEEL} />)}
    <Cy p={[xs, 0.746, 0.0]} r={0.035} h={0.006} c="#6d7175" metal={0.9} rough={0.3} />
    <Tap p={[xs, 0.9, -0.23]} h={0.32} reach={0.2} m={{ c: '#2b2c30', metal: 0.7, rough: 0.3 }} />
    {/* induction hob */}
    <B p={[xh, 0.904, 0.0]} s={[Math.min(0.58, dw - 0.02), 0.008, 0.5]} c="#101113" r={0.003} rough={0.08} metal={0.2} />
    {[[-0.13, -0.11, 0.085], [0.13, -0.11, 0.07], [-0.13, 0.12, 0.07], [0.13, 0.12, 0.085]].map(([x, z, r], i) => <Torus key={i} p={[xh + x, 0.9085, z]} rot={[X, 0, 0]} r={r} t={0.0015} seg={36} c="#8d9297" rough={0.4} />)}
    <Loft p={[xh - 0.13, 0.909, -0.11]} rings={[{ y: 0, x: 0.085, z: 0.085 }, { y: 0.11, x: 0.092, z: 0.092 }, { y: 0.115, x: 0.096, z: 0.096 }, { y: 0.135, x: 0.05, z: 0.05 }, { y: 0.14, x: 0.015, z: 0.015 }, { y: 0.16, x: 0.015, z: 0.015 }]} c="#a3453a" rough={0.25} seg={36} />
    {[-1, 1].map((s) => <Torus key={s} p={[xh - 0.13 + s * 0.1, 0.99, -0.11]} r={0.016} t={0.005} seg={16} c="#a3453a" rough={0.25} />)}
    <B p={[xs + sw / 2 + 0.2, 1.06, -0.25]} s={[0.24, 0.32, 0.018]} rot={[-0.13, 0, 0]} c="#b98d5c" r={0.008} rough={0.5} />
    <Cy p={[xs + sw / 2 + 0.42, 0.965, -0.21]} r={0.045} r2={0.04} h={0.13} c="#e8e2d6" rough={0.4} />
    {[-0.3, 0, 0.25, 0.5].map((a, i) => <Cy key={i} p={[xs + sw / 2 + 0.42 + a * 0.05, 1.07, -0.21 + (i % 2) * 0.015]} rot={[0.05, 0, -a * 0.4]} r={0.006} h={0.2} seg={8} c={i % 2 ? '#b98d5c' : '#33353a'} rough={0.5} />)}
    <PotPlant p={[-w / 2 + 0.13, 0.9, -0.16]} s={1.25} green="#6f9a55" seed={12} />
  </>)
}
/** Tiles of the splashback. */
const Splash = ({ w = 2.9, style }: { w?: number; style?: string }) => style === 'walnut' ? <Bx p={[0, 1.15, -0.296]} s={[w, 0.5, 0.008]} c="#f4f2ef" rough={0.2} tex="marble" /> : (<>
    <Bx p={[0, 1.15, -0.296]} s={[w, 0.5, 0.008]} c="#e9e6df" rough={0.22} tex="plain" />
    {Array.from({ length: 4 }, (_, i) => <Bx key={i} p={[0, 0.98 + i * 0.1, -0.2915]} s={[w, 0.003, 0.002]} c="#cfcac0" rough={0.8} tex="plain" />)}
    {Array.from({ length: Math.floor(w / 0.2) }, (_, i) => <Bx key={'v' + i} p={[-w / 2 + (i + 0.5) * 0.2, 1.15, -0.2915]} s={[0.003, 0.5, 0.002]} c="#cfcac0" rough={0.8} tex="plain" />)}
</>)
/** Wall cabinets with the extractor below them. The light under them is a lamp with a switch (wiring.ts, Electrics.tsx). */
function KitchenUpper({ color, w = 2.9, style }: PS & { w?: number }) {
  const { n, dw, at, iHob, xh } = kitchenPlan(w)
  return (<>
    <Bx p={[0, 1.75, -0.135]} s={[w, 0.7, 0.315]} c={shade(color, 0.92)} rough={0.6} />
    <Bx p={[0, 1.75, 0.0235]} s={[w - 0.004, 0.69, 0.003]} c={GAP} rough={0.9} tex="plain" />
    {Array.from({ length: n }, (_, i) => <Front key={i} p={[at(i), i === iHob ? 1.78 : 1.745, 0.044]} w={dw} h={i === iHob ? 0.63 : 0.705} c={color} />)}
    {style === 'walnut' && Array.from({ length: n }, (_, i) => { // slim walnut frames around light doors
      const h = i === iHob ? 0.622 : 0.697, y = i === iHob ? 1.78 : 1.745, b = 0.022
      return <group key={'f' + i}>{[-1, 1].map((s) => <Bx key={s} p={[at(i) + s * (dw / 2 - 0.004 - b / 2), y, 0.046]} s={[b, h, 0.012]} c={WALNUT} rough={0.5} tex="wood" />)}{[-1, 1].map((s) => <Bx key={'h' + s} p={[at(i), y + s * (h / 2 - b / 2), 0.046]} s={[dw - 0.008, b, 0.012]} c={WALNUT} rough={0.5} tex="wood" />)}</group>
    })}
    <Bx p={[xh, 1.43, -0.1]} s={[dw - 0.02, 0.05, 0.32]} {...STEEL} />
    <Bx p={[xh, 1.404, -0.1]} s={[dw - 0.1, 0.004, 0.2]} c="#55585c" metal={0.7} rough={0.5} />
  </>)
}
function KitchenIsland({ color }: P) {
  return (<>
    <Bx p={[0, 0.05, -0.07]} s={[1.46, 0.1, 0.58]} c="#33343a" tex="plain" />
    <B p={[0, 0.49, -0.06]} s={[1.52, 0.78, 0.66]} c={color} r={0.004} rough={0.48} />
    <Bx p={[0, 0.48, -0.391]} s={[1.48, 0.74, 0.003]} c={GAP} tex="plain" />
    {[-0.5, 0, 0.5].map((x, i) => <group key={x} rotation={[0, Math.PI, 0]}>
      {(i === 1 ? [[0.23, 0.26], [0.485, 0.245], [0.725, 0.228]] : [[0.48, 0.74]]).map(([y, h]) => <group key={y}><Front p={[x, y, 0.41]} w={0.495} h={h} c={color} /><Handle p={[x, y + h / 2 - 0.05, 0.41]} c={DARK} /></group>)}
    </group>)}
    {Array.from({ length: 36 }, (_, i) => <B key={i} p={[-0.735 + i * 0.042, 0.49, 0.276]} s={[0.028, 0.77, 0.014]} c={OAK} r={0.004} rough={0.5} />)}
    <B p={[0, 0.9, 0]} s={[1.6, 0.04, 0.85]} c="#e9e6e1" r={0.004} rough={0.22} tex="plain" />
    <Loft p={[0.42, 0.92, -0.04]} rings={[{ y: 0, x: 0.06, z: 0.06 }, { y: 0.01, x: 0.08, z: 0.08 }, { y: 0.07, x: 0.15, z: 0.15 }, { y: 0.07, x: 0.142, z: 0.142 }, { y: 0.015, x: 0.07, z: 0.07 }]} c="#8a9a94" rough={0.4} />
    {[[0.38, -0.07, '#d98a3a'], [0.46, -0.03, '#c9453a'], [0.4, 0.03, '#9bb45a'], [0.45, -0.1, '#d98a3a']].map(([x, z, c], i) => <Sp key={i} p={[x as number, 0.975, z as number]} r={0.038} c={c as string} rough={0.45} />)}
  </>)
}
function Fridge({ color, open }: P & { open?: boolean }) {
  const m = { rough: 0.32, metal: 0.45 }
  return (<>
    {[[-0.25, -0.26], [0.25, -0.26], [-0.25, 0.22], [0.25, 0.22]].map(([x, z], i) => <Cy key={i} p={[x, 0.015, z]} r={0.02} h={0.03} c={BLACK} />)}
    <B p={[0, 0.94, -0.03]} s={[0.6, 1.82, 0.56]} c={shade(color, 0.86)} r={0.008} {...m} />
    <Bx p={[0, 0.94, 0.252]} s={[0.57, 1.79, 0.008]} c={GAP} tex="plain" />
    {/* Lower freezer door */}
    <B p={[0, 0.35, 0.285]} s={[0.596, 0.64, 0.06]} c={color} r={0.012} {...m} />
    <B p={[-0.245, 0.5, 0.333]} s={[0.018, 0.3, 0.016]} r={0.006} {...STEEL} />
    {[-1, 1].map((s) => <Bx key={s} p={[-0.245, 0.5 + s * 0.12, 0.32]} s={[0.012, 0.014, 0.02]} {...STEEL} />)}
    {/* Lit chilled interior (visible when upper door is open) */}
    {open && (
      <group>
        <Bx p={[0, 1.265, 0.04]} s={[0.52, 1.08, 0.44]} c="#f4f8fc" rough={0.25} tex="plain" />
        <Bx p={[0, 1.78, 0.12]} s={[0.38, 0.018, 0.04]} c="#ffffff" glow="#e2f2ff" gi={1.8} />
        {[0.88, 1.16, 1.44].map((y) => <Bx key={y} p={[0, y, 0.06]} s={[0.5, 0.012, 0.4]} c="#cfe4ee" rough={0.08} alpha={0.55} />)}
        {/* Milk carton, juice bottle & veggie crisper */}
        <B p={[-0.14, 1.27, 0.12]} s={[0.075, 0.2, 0.075]} c="#e8f1fa" r={0.005} rough={0.35} />
        <Cy p={[0.04, 1.28, 0.1]} r={0.036} h={0.22} seg={16} c="#e89a3c" rough={0.25} />
        <Cy p={[0.14, 1.54, 0.1]} r={0.034} h={0.18} seg={16} c="#6aa866" rough={0.25} />
        <Bx p={[0, 0.78, 0.1]} s={[0.48, 0.16, 0.36]} c="#d4e6f0" rough={0.2} alpha={0.65} />
      </group>
    )}
    {/* Upper refrigerator door (swings open around right hinge when open) */}
    <group position={[0.295, 0, 0.255]} rotation={[0, open ? 1.35 : 0, 0]}>
      <group position={[-0.295, 0, -0.255]}>
        <B p={[0, 1.265, 0.285]} s={[0.596, 1.16, 0.06]} c={color} r={0.012} {...m} />
        <B p={[-0.245, 0.98, 0.333]} s={[0.018, 0.5, 0.016]} r={0.006} {...STEEL} />
        {[-1, 1].map((s) => <Bx key={s} p={[-0.245, 0.98 + s * 0.22, 0.32]} s={[0.012, 0.014, 0.02]} {...STEEL} />)}
        <Bx p={[0.14, 1.5, 0.3155]} s={[0.1, 0.16, 0.002]} c="#15181c" rough={0.1} />
        <Bx p={[0.14, 1.53, 0.317]} s={[0.05, 0.024, 0.001]} c="#bfe4ff" glow="#bfe4ff" gi={0.8} />
        <Bx p={[0.19, 1.8, 0.3155]} s={[0.08, 0.012, 0.002]} c="#7d8286" metal={0.8} rough={0.3} />
      </group>
    </group>
  </>)
}

/* ---------- bathroom ---------- */

function Bathtub({ color }: P) {
  return (<>
    <Loft rings={[{ y: 0, x: 0.8, z: 0.34, e: 5 }, { y: 0.02, x: 0.815, z: 0.35, e: 5 }, { y: 0.5, x: 0.845, z: 0.37, e: 6 }, { y: 0.535, x: 0.85, z: 0.375, e: 6 }, { y: 0.55, x: 0.843, z: 0.369, e: 6 }, { y: 0.55, x: 0.79, z: 0.318, e: 5 }, { y: 0.535, x: 0.776, z: 0.306, e: 4.5 }, { y: 0.3, x: 0.72, z: 0.27, e: 4 }, { y: 0.16, x: 0.65, z: 0.235, e: 3.5 }, { y: 0.12, x: 0.5, z: 0.16, e: 3 }]} seg={72} c={color} rough={0.12} />
    <Cy p={[0.52, 0.125, 0]} r={0.03} h={0.008} {...CHROME} /><Cy p={[0.757, 0.42, 0]} rot={[0, 0, X]} r={0.03} h={0.012} {...CHROME} />
    <group position={[0.72, 0.55, -0.335]}>
      <Bx p={[0, 0.06, 0]} s={[0.2, 0.035, 0.04]} {...CHROME} />{[-1, 1].map((s) => <Cy key={s} p={[s * 0.07, 0.025, 0]} r={0.014} h={0.06} {...CHROME} />)}
      <Tube pts={[[0, 0.06, 0], [0, 0.07, 0.08], [0, 0.05, 0.14], [0, 0.03, 0.15]]} r={0.014} {...CHROME} />
      <Tube pts={[[0.11, 0.06, 0], [0.12, 0.2, 0.02], [0.09, 0.26, 0.05]]} r={0.009} {...CHROME} />
    </group>
    <Drape p={[-0.35, 0.552, 0.35]} w={0.34} d={0.06} drop={0.3} sides={[false, false, true, true]} c="#7f97a3" folds={0.4} thick={0.014} />
    <B p={[-0.1, 0.565, 0]} s={[0.16, 0.022, 0.72]} c={OAK} r={0.005} rough={0.5} />
    <Cy p={[-0.1, 0.61, 0.12]} r={0.028} h={0.07} c="#f2e7d2" rough={0.5} /><B p={[-0.1, 0.588, -0.08]} s={[0.09, 0.024, 0.06]} c="#d6a9a0" r={0.01} rough={0.6} tex="plain" />
  </>)
}
/** Seat, lid and hinges of a toilet. */
const ToiletSeat = ({ color }: P) => (<>
    <Loft rings={[{ y: 0.398, x: 0.182, z: 0.262, e: 2.3, cz: 0.08 }, { y: 0.412, x: 0.188, z: 0.268, e: 2.3, cz: 0.08 }, { y: 0.418, x: 0.184, z: 0.264, e: 2.3, cz: 0.08 }]} c={shade(color, 0.98)} rough={0.2} />
    <Loft rings={[{ y: 0.421, x: 0.18, z: 0.26, e: 2.3, cz: 0.08 }, { y: 0.432, x: 0.186, z: 0.266, e: 2.3, cz: 0.08 }, { y: 0.442, x: 0.172, z: 0.252, e: 2.3, cz: 0.08 }, { y: 0.445, x: 0.08, z: 0.12, e: 2.3, cz: 0.08 }]} c={color} rough={0.12} />
    {[-1, 1].map((s) => <Cy key={s} p={[s * 0.075, 0.432, -0.17]} rot={[0, 0, X]} r={0.012} h={0.04} {...CHROME} />)}
</>)
/** Wall-hung toilet: the bowl hangs clear of the floor on a low box that hides the cistern. The box is `w` wide, the bowl always keeps its size. */
function WallWc({ color, w = 0.4 }: P & { w?: number }) {
  return (<>
    <B p={[0, 0.388, -0.275]} s={[w, 0.776, 0.15]} c="#cdc4b6" r={0.003} rough={0.4} tex="plain" />
    <B p={[0, 0.788, -0.272]} s={[w, 0.024, 0.156]} c={OAK} r={0.003} rough={0.45} />
    <B p={[0, 0.63, -0.196]} s={[0.22, 0.14, 0.01]} c="#f4f4f2" r={0.004} rough={0.2} tex="plain" />
    {[[-0.035, 0.12], [0.065, 0.06]].map(([x, b]) => <B key={x} p={[x, 0.63, -0.19]} s={[b, 0.1, 0.006]} c="#c9ccce" r={0.002} metal={0.2} rough={0.35} tex="plain" />)}
    <Loft rings={[{ y: 0.12, x: 0.09, z: 0.16, e: 2.6, cz: -0.18 }, { y: 0.135, x: 0.12, z: 0.2, e: 2.6, cz: -0.14 }, { y: 0.21, x: 0.15, z: 0.265, e: 2.5, cz: -0.075 }, { y: 0.31, x: 0.175, z: 0.32, e: 2.4, cz: -0.02 }, { y: 0.375, x: 0.184, z: 0.342, e: 2.4, cz: 0.002 }, { y: 0.395, x: 0.18, z: 0.338, e: 2.4, cz: 0.002 }]} c={color} rough={0.12} />
    <ToiletSeat color={color} />
  </>)
}
function Wc({ color, style, w }: PS & { w?: number }) {
  if (style === 'wall') return <WallWc color={color} w={w} />
  const c = { c: color, rough: 0.12 }
  return (<>
    <Loft rings={[{ y: 0, x: 0.115, z: 0.21, e: 2.6, cz: -0.02 }, { y: 0.03, x: 0.11, z: 0.205, e: 2.6, cz: -0.02 }, { y: 0.16, x: 0.12, z: 0.215, e: 2.4, cz: 0 }, { y: 0.28, x: 0.165, z: 0.25, e: 2.3, cz: 0.06 }, { y: 0.375, x: 0.185, z: 0.265, e: 2.3, cz: 0.08 }, { y: 0.395, x: 0.18, z: 0.26, e: 2.3, cz: 0.08 }]} {...c} />
    <ToiletSeat color={color} />
    <B p={[0, 0.575, -0.262]} s={[0.38, 0.37, 0.165]} r={0.035} {...c} tex="plain" soft={{ puff: [0.004, 0, 0.004] }} />
    <B p={[0, 0.775, -0.262]} s={[0.396, 0.034, 0.178]} r={0.014} {...c} tex="plain" />
    <Cy p={[0, 0.796, -0.262]} r={0.03} h={0.01} {...CHROME} /><Bx p={[0, 0.802, -0.262]} s={[0.002, 0.001, 0.056]} c="#888" />
  </>)
}
/** Basin with its tap on a top at height y. */
const Basin = ({ y }: { y: number }) => (<>
    <Loft p={[0, y, 0.02]} rings={[{ y: 0, x: 0.17, z: 0.12, e: 3 }, { y: 0.02, x: 0.2, z: 0.145, e: 3 }, { y: 0.11, x: 0.235, z: 0.175, e: 3.2 }, { y: 0.117, x: 0.23, z: 0.17, e: 3.2 }, { y: 0.11, x: 0.222, z: 0.162, e: 3.2 }, { y: 0.04, x: 0.185, z: 0.13, e: 3 }, { y: 0.02, x: 0.1, z: 0.07, e: 2.6 }]} {...CERAMIC} />
    <Cy p={[0, y + 0.024, 0.02]} r={0.02} h={0.006} {...CHROME} />
    <Tap p={[0, y, -0.19]} h={0.26} reach={0.13} />
</>)
const SoapPump = ({ x }: { x: number }) => (<><Cy p={[x, 0.87, 0.0]} r={0.03} h={0.12} c="#c98a6a" rough={0.4} tex="plain" /><Cy p={[x, 0.945, 0]} r={0.008} h={0.035} {...MATT} /><Bx p={[x, 0.964, 0.015]} s={[0.012, 0.008, 0.05]} {...MATT} /></>)
const Toothbrushes = ({ x }: { x: number }) => (<><Cy p={[x, 0.86, -0.02]} r={0.032} r2={0.028} h={0.1} c="#dfe6e6" rough={0.2} />{[-1, 1].map((s) => <Cy key={s} p={[x + s * 0.012, 0.925, -0.02]} rot={[0.1, 0, -s * 0.16]} r={0.005} h={0.15} seg={8} c={s > 0 ? '#5a9ac0' : '#e28a8a'} rough={0.4} />)}</>)
const TOWELS = ['#f1ece2', '#b9a893', '#8f9d94']
/** Wooden washbasin table with two rows of open shelves under it. Drawn at its real width `w`, so the basin and the things on the shelves are never stretched. */
function ShelfVanity({ color, w = 0.8 }: P & { w?: number }) {
  const n = w > 1.1 ? 3 : 1, t = 0.028, bay = (w - t) / n, at = (i: number) => -w / 2 + t / 2 + bay * (i + 0.5)
  const LOW = 0.114, MID = 0.454, mid = (n - 1) / 2 // tops of the two shelves; the siphon hangs in the middle
  const towels = (x: number, y: number, k: number) => Array.from({ length: k }, (_, j) => <B key={j} p={[x, y + 0.03 + j * 0.056, 0.02]} s={[Math.min(0.34, bay - 0.1), 0.054, 0.3]} c={TOWELS[(j + k) % 3]} r={0.022} rough={0.95} tex="fabric" />)
  const basket = (x: number, y: number, h: number) => { const b = Math.min(0.42, bay - 0.08); return (<>
    <B p={[x, y + h / 2, 0.02]} s={[b, h, 0.36]} c="#b89a6e" r={0.02} rough={0.88} tex="fabric" />
    {[0.25, 0.5, 0.75].map((f) => <B key={f} p={[x, y + h * f, 0.02]} s={[b + 0.008, 0.012, 0.368]} c="#a5885e" r={0.005} rough={0.88} tex="fabric" />)}
    <B p={[x, y + h, 0.02]} s={[b + 0.014, 0.02, 0.374]} c="#a5885e" r={0.009} rough={0.88} tex="fabric" />
    <Bx p={[x, y + h * 0.75, 0.206]} s={[0.1, 0.03, 0.004]} c="#4a3b2a" rough={0.8} tex="plain" />
  </>) }
  const rolls = (x: number, y: number) => [[-0.11, 0], [0, 0], [0.11, 0], [-0.055, 0.095], [0.055, 0.095]].map(([dx, dy], j) => <group key={j}>
    <Cy p={[x + dx, y + 0.053 + dy, 0.03]} rot={[X, 0, 0]} r={0.053} h={0.3} c={TOWELS[j % 3]} rough={0.95} tex="fabric" />
    <Torus p={[x + dx, y + 0.053 + dy, 0.18]} r={0.026} t={0.004} seg={20} c={shade(TOWELS[j % 3], 0.8)} rough={0.95} />
  </group>)
  return (<>
    <B p={[0, 0.79, 0]} s={[w, 0.04, 0.5]} c={OAK} r={0.004} rough={0.45} />
    {Array.from({ length: n + 1 }, (_, i) => <B key={i} p={[-w / 2 + t / 2 + bay * i, 0.385, -0.01]} s={[t, 0.77, 0.46]} c={color} r={0.003} rough={0.48} />)}
    <Bx p={[0, 0.43, -0.236]} s={[w - t, 0.68, 0.008]} c={color} rough={0.55} tex="plain" />
    {Array.from({ length: n }, (_, i) => [LOW, MID].map((y) => <B key={i + ':' + y} p={[at(i), y - 0.014, -0.008]} s={[bay - t, 0.028, 0.452]} c={OAK} r={0.003} rough={0.45} />))}
    {Array.from({ length: n }, (_, i) => {
      const x = at(i), o = Math.abs(i - mid) < 0.6 // under the basin: low things only
      return <group key={i}>
        {o ? basket(x, LOW, 0.24) : i < mid ? basket(x, LOW, 0.22) : towels(x, LOW, 4)}
        {o ? null : i < mid ? towels(x, MID, 3) : rolls(x, MID)}
      </group>
    })}
    <Tube pts={[[0, 0.77, 0.02], [0, 0.62, 0.02], [0, 0.58, -0.01], [0, 0.58, -0.05], [0, 0.62, -0.08], [0, 0.64, -0.12], [0, 0.64, -0.232]]} r={0.016} {...CHROME} />
    <Basin y={0.81} />
    {w >= 0.75 && <><SoapPump x={0.31} /><Toothbrushes x={-0.31} /></>}
    {w >= 1.4 && <>
      <PotPlant p={[w / 2 - 0.16, 0.81, -0.1]} s={1.15} seed={8} />
      <B p={[-w / 2 + 0.22, 0.818, 0.01]} s={[0.26, 0.014, 0.16]} c="#e9e6e1" r={0.006} rough={0.3} tex="plain" />
      {[[-0.07, 0.15, '#6f8f86'], [0.01, 0.11, '#f1ede4'], [0.08, 0.07, '#c98a6a']].map(([dx, h, c]) => <Cy key={c as string} p={[-w / 2 + 0.22 + (dx as number), 0.825 + (h as number) / 2, 0.01]} r={0.027} h={h as number} c={c as string} rough={0.35} tex="plain" />)}
    </>}
  </>)
}
function Vanity({ color, style, w }: PS & { w?: number }) {
  if (style === 'shelves') return <ShelfVanity color={color} w={w} />
  return (<>
    <Bx p={[0, 0.05, -0.03]} s={[0.74, 0.1, 0.4]} c="#33343a" tex="plain" />
    <B p={[0, 0.44, -0.005]} s={[0.8, 0.68, 0.47]} c={color} r={0.006} rough={0.48} />
    <Bx p={[0, 0.44, 0.231]} s={[0.78, 0.66, 0.003]} c={GAP} tex="plain" />
    {[0.275, 0.605].map((y) => <group key={y}><Front p={[0, y, 0.246]} w={0.776} h={0.324} c={color} t={0.014} /><Handle p={[0, y + 0.1, 0.246]} w={0.3} c={DARK} /></group>)}
    <B p={[0, 0.795, 0]} s={[0.8, 0.03, 0.5]} c={OAK} r={0.004} rough={0.45} />
    <Basin y={0.81} />
    <SoapPump x={0.31} /><Toothbrushes x={-0.31} />
  </>)
}
/** Mirror with a lit edge. */
const VanityMirror = ({ w = 0.8 }: { w?: number }) => (<>
    <B p={[0, 1.4, -0.238]} s={[w - 0.08, 0.82, 0.014]} c="#fff1d8" r={0.006} rough={0.4} tex="plain" />
    <Bx p={[0, 1.4, -0.236]} s={[w - 0.075, 0.825, 0.006]} c="#fff4e0" glow="#ffe9c8" gi={0.9} />
    <B p={[0, 1.4, -0.226]} s={[w - 0.1, 0.8, 0.012]} c="#e2eaee" r={0.004} metal={0.55} rough={0.1} />
</>)
function Washer({ color, open }: P & { open?: boolean }) {
  return (<>
    <B p={[0, 0.43, -0.005]} s={[0.6, 0.83, 0.585]} c={color} r={0.016} rough={0.28} />
    <Bx p={[0, 0.715, 0.2885]} s={[0.585, 0.003, 0.002]} c={GAP} />
    <B p={[-0.19, 0.78, 0.289]} s={[0.17, 0.085, 0.008]} c={shade(color, 0.97)} r={0.003} rough={0.28} />
    <Cy p={[0.02, 0.78, 0.302]} rot={[X, 0, 0]} r={0.034} r2={0.038} h={0.03} {...STEEL} /><Bx p={[0.02, 0.803, 0.318]} s={[0.004, 0.018, 0.002]} c="#333" />
    <Bx p={[0.17, 0.78, 0.2885]} s={[0.15, 0.05, 0.003]} c="#10151b" rough={0.1} /><Bx p={[0.155, 0.782, 0.2905]} s={[0.06, 0.02, 0.001]} c="#9fe0ff" glow="#9fe0ff" gi={0.9} />
    {open && <Cy p={[0, 0.41, 0.285]} rot={[X, 0, 0]} r={0.17} h={0.016} seg={40} c="#14171c" rough={0.5} />}
    <group position={[-0.19, 0.41, 0.292]} rotation={[0, open ? -1.35 : 0, 0]}>
      <group position={[0.19, 0, 0]}>
        <Torus p={[0, 0, 0]} r={0.185} t={0.026} seg={56} sc={[1, 1, 0.7]} c="#c9cdd1" metal={0.85} rough={0.22} />
        <Cy p={[0, 0, -0.006]} rot={[X, 0, 0]} r={0.17} h={0.01} seg={48} c="#202429" rough={0.4} />
        <Sp p={[0, 0, -0.022]} r={0.16} rot={[X, 0, 0]} cap={X} sc={[1, 0.28, 1]} c="#3b4650" rough={0.04} metal={0.5} />
        <Bx p={[0.2, 0, 0.022]} s={[0.018, 0.07, 0.012]} c="#e9ebed" rough={0.3} />
      </group>
    </group>
    <Bx p={[-0.2, 0.06, 0.2885]} s={[0.12, 0.06, 0.003]} c={shade(color, 0.93)} rough={0.3} />
  </>)
}
const SHOWER_GEO = new Map<string, THREE.BufferGeometry>()
function trayGeo(key: string, make: (s: THREE.Shape) => void, depth = 0.04): THREE.BufferGeometry {
  let g = SHOWER_GEO.get(key)
  if (!g) {
    const s = new THREE.Shape()
    make(s)
    g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 32 })
    g.rotateX(Math.PI / 2)
    SHOWER_GEO.set(key, g)
  }
  return g
}
function arcGlass(key: string, r: number, h: number, start: number, len: number): THREE.BufferGeometry {
  let g = SHOWER_GEO.get(key)
  if (!g) { g = new THREE.CylinderGeometry(r, r, h, 32, 1, true, start, len); SHOWER_GEO.set(key, g) }
  return g
}

function Shower({ color, style, open: toggleOpen }: PS & { open?: boolean }) {
  const tokens = (style ?? 'cornerSlide').split(':')
  const kind = tokens[0] || 'cornerSlide'
  const flip = tokens.includes('L')
  const open = toggleOpen ? !tokens.includes('open') : tokens.includes('open')
  const sx = flip ? -1 : 1
  const g = { ...GLASS, c: color, side: true }
  const isPent = kind === 'pentagon', isQuad = kind === 'quadrant'
  const isNiche = kind.startsWith('niche'), isWalk = kind === 'walkIn'

  // Standard shower column, mixer, handheld hose & shelf on the -z back wall
  const fixtures = (<>
    <Tube pts={[[-0.1 * sx, 1.05, -0.43], [-0.1 * sx, 1.92, -0.43], [-0.1 * sx, 1.97, -0.38], [-0.1 * sx, 1.97, -0.16]]} r={0.011} {...CHROME} />
    <Cy p={[-0.1 * sx, 1.95, -0.14]} r={0.12} h={0.012} seg={40} {...CHROME} />
    <Bx p={[-0.1 * sx, 1.08, -0.42]} s={[0.26, 0.045, 0.05]} {...CHROME} />
    {[-1, 1].map((s) => <Cy key={s} p={[-0.1 * sx + s * 0.14, 1.08, -0.42]} rot={[0, 0, X]} r={0.024} h={0.04} {...CHROME} />)}
    <Tube pts={[[-0.1 * sx, 1.05, -0.41], [-0.16 * sx, 0.7, -0.36], [-0.04 * sx, 0.62, -0.36], [0.02 * sx, 1.2, -0.39], [0.02 * sx, 1.5, -0.4]]} r={0.006} {...CHROME} />
    <Cy p={[0.02 * sx, 1.54, -0.37]} rot={[1.1, 0, 0]} r={0.045} h={0.018} {...CHROME} />
    <Bx p={[0.24 * sx, 1.15, -0.39]} s={[0.24, 0.012, 0.09]} {...MATT} />
    {[[0.16, '#c98a6a', 0.16], [0.23, '#f1ede4', 0.19], [0.3, '#6f8f86', 0.14]].map(([x, c, h]) => <Cy key={x as number} p={[(x as number) * sx, 1.156 + (h as number) / 2, -0.39]} r={0.026} h={h as number} c={c as string} rough={0.35} tex="plain" />)}
  </>)

  // Tray & drain
  const tray = isPent ? (<>
    <Geo g={trayGeo('pent' + sx, (s) => {
      const pts: [number, number][] = [[-0.45 * sx, -0.45], [0.45 * sx, -0.45], [0.45 * sx, 0.02], [0.02 * sx, 0.45], [-0.45 * sx, 0.45]]
      if (flip) pts.reverse()
      s.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(([x, y]) => s.lineTo(x, y)); s.closePath()
    })} p={[0, 0.04, 0]} c="#f2f2f0" rough={0.3} />
    <Cy p={[-0.12 * sx, 0.043, -0.18]} r={0.045} h={0.004} seg={24} {...STEEL} />
  </>) : isQuad ? (<>
    <Geo g={trayGeo('quad' + sx, (s) => {
      if (!flip) { s.moveTo(-0.45, -0.45); s.lineTo(0.45, -0.45); s.absarc(-0.45, -0.45, 0.9, 0, Math.PI / 2, false); s.closePath() }
      else { s.moveTo(0.45, -0.45); s.lineTo(0.45, 0.45); s.absarc(0.45, -0.45, 0.9, Math.PI / 2, Math.PI, false); s.closePath() }
    })} p={[0, 0.04, 0]} c="#f2f2f0" rough={0.3} />
    <Cy p={[-0.16 * sx, 0.043, -0.18]} r={0.045} h={0.004} seg={24} {...STEEL} />
  </>) : (<>
    <B p={[0, 0.02, 0]} s={[0.9, 0.04, 0.9]} c="#f2f2f0" r={0.008} rough={0.3} tex="plain" />
    <Bx p={[0, 0.0405, 0]} s={[0.82, 0.002, 0.82]} c="#e4e5e4" rough={0.5} />
    <Bx p={[0, 0.043, -0.3]} s={[0.5, 0.003, 0.05]} {...STEEL} />
  </>)

  // Helper: metallic hinge pair on a vertical axis
  const hinges = (x: number, z: number) => [0.34, 1.66].map((y) => <Bx key={y} p={[x, y, z]} s={[0.026, 0.06, 0.026]} {...MATT} />)
  // Helper: sliding roller pair on top track
  const rollers = (x0: number, x1: number, z: number, alongZ = false) => [x0, x1].map((v, i) => (
    <Cy key={i} p={alongZ ? [z, 1.985, v] : [v, 1.985, z]} rot={alongZ ? [0, 0, X] : [X, 0, 0]} r={0.015} h={0.014} seg={14} {...CHROME} />
  ))
  // Helper: fixed glass wall along +x (or -x when flipped)
  const sideWall = (<>
    <Bx p={[0.44 * sx, 1.02, 0]} s={[0.008, 1.94, 0.88]} {...g} />
    {[0.05, 1.99].map((y) => <Bx key={y} p={[0.44 * sx, y, 0]} s={[0.016, 0.022, 0.9]} {...MATT} />)}
    {[0.44, -0.44].map((z) => <Bx key={z} p={[0.44 * sx, 1.02, z]} s={[0.018, 1.96, 0.018]} {...MATT} />)}
  </>)
  // Helper: front sliding enclosure (used by cornerSlide & nicheSlide)
  const frontSlide = (() => {
    const shift = open ? 0.34 * sx : 0
    return (<>
      {[0.05, 1.99].map((y) => <Bx key={y} p={[0, y, 0.44]} s={[0.9, 0.024, 0.026]} {...MATT} />)}
      {[-0.44, 0.44].map((x) => <Bx key={x} p={[x, 1.02, 0.44]} s={[0.018, 1.96, 0.022]} {...MATT} />)}
      {/* Fixed pane on +sx side */}
      <Bx p={[0.22 * sx, 1.02, 0.434]} s={[0.44, 1.93, 0.008]} {...g} />
      {/* Sliding door on -sx side (slides over fixed pane when open) */}
      <group position={[shift, 0, 0]}>
        <Bx p={[-0.21 * sx, 1.02, 0.448]} s={[0.46, 1.93, 0.008]} {...g} />
        <Bx p={[-0.435 * sx, 1.02, 0.448]} s={[0.012, 1.93, 0.014]} {...MATT} />
        {rollers(-0.36 * sx, -0.06 * sx, 0.448)}
        <Handle p={[-0.35 * sx, 1.05, 0.454]} w={0.28} up c={DARK} />
      </group>
    </>)
  })()
  // Helper: front hinged enclosure (used by cornerHinge & nicheHinge)
  const frontHinge = (() => {
    const ang = open ? -1.05 * sx : 0
    return (<>
      <Bx p={[-0.44 * sx, 1.02, 0.44]} s={[0.018, 1.96, 0.018]} {...MATT} />
      <Bx p={[0.44 * sx, 1.02, 0.44]} s={[0.018, 1.96, 0.018]} {...MATT} />
      {/* Fixed narrow side panel on +sx */}
      <Bx p={[0.3 * sx, 1.02, 0.44]} s={[0.28, 1.94, 0.008]} {...g} />
      <Bx p={[0.16 * sx, 1.02, 0.44]} s={[0.014, 1.94, 0.016]} {...MATT} />
      {/* Hinged pivot door swinging outward from -0.43*sx */}
      <group position={[-0.43 * sx, 0, 0.44]} rotation={[0, ang, 0]}>
        {hinges(0.01 * sx, 0)}
        <Bx p={[0.29 * sx, 1.02, 0]} s={[0.58, 1.93, 0.008]} {...g} />
        <Bx p={[0.575 * sx, 1.02, 0]} s={[0.01, 1.93, 0.012]} {...MATT} />
        <Handle p={[0.51 * sx, 1.05, 0.008]} w={0.3} up c={DARK} />
      </group>
    </>)
  })()
  // Helper: front bi-fold accordion door (used by cornerFold & nicheFold)
  const frontFold = (() => {
    const a = open ? 1.25 : 0.12
    const w = 0.42
    return (<>
      {[0.05, 1.99].map((y) => <Bx key={y} p={[0, y, 0.44]} s={[0.9, 0.02, 0.02]} {...MATT} />)}
      {[-0.44, 0.44].map((x) => <Bx key={x} p={[x, 1.02, 0.44]} s={[0.018, 1.96, 0.018]} {...MATT} />)}
      <group position={[-0.43 * sx, 0, 0.44]} rotation={[0, a * sx, 0]}>
        {hinges(0.01 * sx, 0)}
        <Bx p={[(w / 2) * sx, 1.02, 0]} s={[w, 1.92, 0.008]} {...g} />
        <group position={[w * sx, 0, 0]} rotation={[0, -2 * a * sx, 0]}>
          {hinges(0, 0)}
          <Bx p={[(w / 2) * sx, 1.02, 0]} s={[w, 1.92, 0.008]} {...g} />
          <Handle p={[(w - 0.06) * sx, 1.05, 0.008]} w={0.26} up c={DARK} />
        </group>
      </group>
    </>)
  })()

  let glass = null
  if (isWalk) {
    glass = (<>
      {/* Open walk-in frameless glass screen on -sx side + overhead stabilizer bar */}
      <Bx p={[-0.44 * sx, 1.02, 0.44]} s={[0.018, 1.96, 0.02]} {...MATT} />
      <Bx p={[-0.16 * sx, 1.02, 0.44]} s={[0.56, 1.94, 0.01]} {...g} />
      <Bx p={[-0.16 * sx, 0.05, 0.44]} s={[0.56, 0.016, 0.016]} {...MATT} />
      <Cy p={[0.1 * sx, 1.96, 0.0]} rot={[X, 0, 0]} r={0.009} h={0.88} seg={12} {...MATT} />
    </>)
  } else if (isNiche) {
    glass = kind === 'nicheHinge' ? frontHinge : kind === 'nicheFold' ? frontFold : frontSlide
  } else if (kind === 'cornerDouble') {
    const sh = open ? 0.32 : 0
    glass = (<>
      {[0.05, 1.99].map((y) => <group key={y}>
        <Bx p={[0, y, 0.44]} s={[0.9, 0.024, 0.026]} {...MATT} />
        <Bx p={[0.44 * sx, y, 0]} s={[0.026, 0.024, 0.9]} {...MATT} />
      </group>)}
      {[[-0.44 * sx, 0.44], [0.44 * sx, -0.44]].map(([x, z], i) => <Bx key={i} p={[x, 1.02, z]} s={[0.018, 1.96, 0.018]} {...MATT} />)}
      {/* Fixed panels near the two walls */}
      <Bx p={[-0.22 * sx, 1.02, 0.434]} s={[0.44, 1.93, 0.008]} {...g} />
      <Bx p={[0.434 * sx, 1.02, -0.22]} s={[0.008, 1.93, 0.44]} {...g} />
      {/* Front sliding door meeting at corner (0.44*sx, 0.44) */}
      <group position={[-sh * sx, 0, 0]}>
        <Bx p={[0.21 * sx, 1.02, 0.448]} s={[0.45, 1.93, 0.008]} {...g} />
        {rollers(0.06 * sx, 0.36 * sx, 0.448)}
        <Handle p={[0.35 * sx, 1.05, 0.454]} w={0.26} up c={DARK} />
      </group>
      {/* Side sliding door meeting at corner */}
      <group position={[0, 0, -sh]}>
        <Bx p={[0.448 * sx, 1.02, 0.21]} s={[0.008, 1.93, 0.45]} {...g} />
        {rollers(0.06, 0.36, 0.448 * sx, true)}
        <group position={[0.454 * sx, 1.05, 0.35]} rotation={[0, X * sx, 0]}><Handle p={[0, 0, 0]} w={0.26} up c={DARK} /></group>
      </group>
    </>)
  } else if (kind === 'cornerHingeSide') {
    const ang = open ? 1.05 * sx : 0
    glass = (<>
      {/* Fixed glass front wall */}
      <Bx p={[0, 1.02, 0.44]} s={[0.88, 1.94, 0.008]} {...g} />
      {[0.05, 1.99].map((y) => <Bx key={y} p={[0, y, 0.44]} s={[0.9, 0.022, 0.016]} {...MATT} />)}
      {[[-0.44 * sx, 0.44], [0.44 * sx, 0.44], [0.44 * sx, -0.44]].map(([x, z], i) => <Bx key={i} p={[x, 1.02, z]} s={[0.018, 1.96, 0.018]} {...MATT} />)}
      {/* Fixed narrow side strip + hinged door on side wall */}
      <Bx p={[0.44 * sx, 1.02, 0.3]} s={[0.008, 1.94, 0.28]} {...g} />
      <Bx p={[0.44 * sx, 1.02, 0.16]} s={[0.016, 1.94, 0.014]} {...MATT} />
      <group position={[0.44 * sx, 0, -0.43]} rotation={[0, ang, 0]}>
        {hinges(0, 0.01)}
        <Bx p={[0, 1.02, 0.29]} s={[0.008, 1.93, 0.58]} {...g} />
        <group position={[0.008 * sx, 1.05, 0.5]} rotation={[0, X * sx, 0]}><Handle p={[0, 0, 0]} w={0.3} up c={DARK} /></group>
      </group>
    </>)
  } else if (isPent) {
    const ang = open ? -1.0 * sx : 0
    glass = (<>
      {/* Two fixed short side panes */}
      <Bx p={[-0.21 * sx, 1.02, 0.44]} s={[0.46, 1.94, 0.008]} {...g} />
      <Bx p={[0.44 * sx, 1.02, -0.21]} s={[0.008, 1.94, 0.46]} {...g} />
      {[[-0.44 * sx, 0.44], [0.02 * sx, 0.44], [0.44 * sx, 0.02], [0.44 * sx, -0.44]].map(([x, z], i) => <Bx key={i} p={[x, 1.02, z]} s={[0.018, 1.96, 0.018]} {...MATT} />)}
      {/* 45° diagonal hinged door */}
      <group position={[0.02 * sx, 0, 0.44]} rotation={[0, (Math.PI / 4) * sx + ang, 0]}>
        {hinges(0.01 * sx, 0)}
        <Bx p={[0.3 * sx, 1.02, 0]} s={[0.59, 1.93, 0.008]} {...g} />
        <Handle p={[0.5 * sx, 1.05, 0.008]} w={0.28} up c={DARK} />
      </group>
    </>)
  } else if (isQuad) {
    const cx = -0.44 * sx, cz = -0.44, baseA = flip ? -Math.PI / 2 : 0
    const gap = open ? 0.44 : 0.01
    glass = (<>
      {[[-0.44 * sx, 0.44], [0.44 * sx, -0.44]].map(([x, z], i) => <Bx key={i} p={[x, 1.02, z]} s={[0.018, 1.96, 0.018]} {...MATT} />)}
      {/* Top & bottom curved aluminum rails */}
      {[0.05, 1.99].map((y) => <Geo key={y} g={arcGlass('qrail' + sx, 0.88, 0.024, baseA, Math.PI / 2)} p={[cx, y, cz]} {...MATT} side />)}
      {/* Two fixed curved side panes */}
      <Geo g={arcGlass('qfix1' + sx, 0.874, 1.93, baseA, Math.PI / 8)} p={[cx, 1.02, cz]} {...g} />
      <Geo g={arcGlass('qfix2' + sx, 0.874, 1.93, baseA + (3 * Math.PI) / 8, Math.PI / 8)} p={[cx, 1.02, cz]} {...g} />
      {/* Two curved sliding doors meeting in the middle of the arc */}
      <Geo g={arcGlass('qdoor1' + sx + open, 0.888, 1.93, baseA + Math.PI / 8 - gap * 0.5, Math.PI / 8)} p={[cx, 1.02, cz]} {...g} />
      <Geo g={arcGlass('qdoor2' + sx + open, 0.888, 1.93, baseA + Math.PI / 4 + gap * 0.5, Math.PI / 8)} p={[cx, 1.02, cz]} {...g} />
      {/* Handles on the two curved doors */}
      {[-1, 1].map((s) => {
        const a = baseA + Math.PI / 4 + s * (0.08 + gap * 0.5)
        return <group key={s} position={[cx + Math.sin(a) * 0.895, 1.05, cz + Math.cos(a) * 0.895]} rotation={[0, a, 0]}><Handle p={[0, 0, 0]} w={0.26} up c={DARK} /></group>
      })}
    </>)
  } else {
    glass = (<>{sideWall}{kind === 'cornerHinge' ? frontHinge : kind === 'cornerFold' ? frontFold : frontSlide}</>)
  }

  return (<>{tray}{fixtures}{glass}</>)
}
function TowelWarmer({ color, style }: PS) {
  const bars = style === 'minimal' ? [0.22, 0.44, 0.66, 0.84] : [0.14, 0.24, 0.34, 0.44, 0.56, 0.66, 0.76, 0.86]
  const m = { c: color, metal: 0.6, rough: 0.32 }
  return (<>
    {[-1, 1].map((s) => <Cy key={s} p={[s * 0.225, 0.48, 0.01]} r={0.014} h={0.84} seg={14} {...m} />)}
    {bars.map((y) => <Cy key={y} p={[0, y, 0.014]} rot={[0, 0, X]} r={0.01} h={0.45} seg={12} {...m} />)}
    {[[-1, 0.14], [1, 0.14], [-1, 0.82], [1, 0.82]].map(([s, y], i) => <Cy key={i} p={[s * 0.225, y, -0.02]} rot={[X, 0, 0]} r={0.01} h={0.06} seg={10} {...m} />)}
    <Drape p={[-0.04, style === 'minimal' ? 0.676 : 0.674, 0.014]} w={0.28} d={0.02} drop={0.26} sides={[false, false, false, true]} c="#e9e3d7" folds={0.25} thick={0.016} />
    <Cy p={[0.225, 0.03, 0.01]} r={0.018} h={0.06} c="#1a1c20" rough={0.4} /><Bx p={[0.225, 0.035, 0.029]} s={[0.008, 0.008, 0.003]} c="#ef4444" glow="#ef4444" gi={1.4} />
  </>)
}

/** Upright electric water heater: domed tank on the wall, thermostat underneath, cold (blue) in and hot (red) out. */
function WaterHeater({ color }: P) {
  const R = 0.2165, z = 0.009, ring = (y: number, r: number) => ({ y, x: r, z: r, e: 2 })
  return (<>
    <Loft p={[0, 0, z]} rings={[ring(0, 0.001), ring(0, 0.15), ring(0.012, 0.19), ring(0.04, 0.212), ring(0.07, R), ring(0.79, R), ring(0.82, 0.212), ring(0.847, 0.19), ring(0.859, 0.15), ring(0.859, 0.001)]} c={color} rough={0.28} />
    {[0.2, 0.66].map((y) => <Bx key={y} p={[0, y, -0.2]} s={[0.3, 0.05, 0.05]} {...STEEL} />)}
    <Cy p={[0, -0.012, z + 0.02]} r={0.07} h={0.026} c="#3a3f46" rough={0.5} /><Cy p={[0, 0.1, z + R + 0.002]} rot={[X, 0, 0]} r={0.012} h={0.006} c="#2fc56d" glow="#2fc56d" gi={1.2} />
    {[[-0.05, '#2f7de1'], [0.05, '#e2483d']].map(([x, c]) => <group key={c as string}><Cy p={[x as number, -0.03, -0.1]} r={0.011} h={0.07} {...CHROME} /><Cy p={[x as number, -0.006, -0.1]} r={0.016} h={0.014} c={c as string} rough={0.5} /></group>)}
    <Bx p={[0, 0.5, z + R]} s={[0.1, 0.016, 0.003]} c="#5a6472" rough={0.4} />
  </>)
}

/* ---------- the rest ---------- */

/** UREVO Foldi 3S foldable smart treadmill (65 × 131 × 120 cm unfolded, 17 cm folded). Front motor hood is at -z. */
function Treadmill({ color, style }: PS) {
  return (<>
    <B p={[0, 0.065, 0]} s={[0.65, 0.09, 1.31]} c={color} r={0.02} rough={0.45} metal={0.25} />
    <B p={[0, 0.112, 0.07]} s={[0.44, 0.014, 1.06]} c="#141518" r={0.004} rough={0.8} />
    {Array.from({ length: 3 }, (_, i) => <Bx key={i} p={[(i - 1) * 0.12, 0.1195, 0.07]} s={[0.004, 0.001, 1.0]} c="#3a3d44" />)}
    {[-0.275, 0.275].map((x) => <B key={x} p={[x, 0.114, 0.07]} s={[0.08, 0.016, 1.06]} c="#343840" r={0.005} rough={0.6} />)}
    <B p={[0, 0.115, -0.54]} s={[0.62, 0.08, 0.22]} c={color} r={0.025} rough={0.35} metal={0.2} />
    <B p={[0, 0.156, -0.53]} s={[0.26, 0.006, 0.07]} c="#0d1117" r={0.003} rough={0.15} />
    <Bx p={[0, 0.16, -0.53]} s={[0.16, 0.003, 0.022]} c="#38bdf8" glow="#38bdf8" gi={1.2} />
    {[[-0.27, -0.58], [0.27, -0.58], [-0.27, 0.58], [0.27, 0.58]].map(([x, z], i) => <B key={i} p={[x, 0.012, z]} s={[0.06, 0.024, 0.06]} c="#111" />)}
    {style !== 'folded' && (<>
      {[-1, 1].map((s) => <Tube key={s} pts={[[s * 0.29, 0.1, -0.54], [s * 0.29, 0.6, -0.46], [s * 0.29, 1.07, -0.39], [s * 0.29, 1.1, -0.34], [s * 0.29, 1.09, -0.12]]} r={0.021} seg={12} c={color} metal={0.4} rough={0.35} />)}
      <B p={[0, 1.12, -0.37]} s={[0.6, 0.045, 0.16]} c={color} r={0.018} rough={0.4} />
      <B p={[0, 1.148, -0.36]} s={[0.32, 0.01, 0.09]} c="#111419" r={0.004} rough={0.2} />
      <Bx p={[0, 1.155, -0.36]} s={[0.14, 0.004, 0.025]} c="#e2e8f0" glow="#e2e8f0" gi={1} />
    </>)}
  </>)
}

function FloorLamp({ color, style, open }: PS & { open?: boolean }) {
  const lit = !open
  const shadeM = lit ? { c: color, rough: 0.85, glow: '#ffe2b0', gi: 0.32 } : { c: color, rough: 0.85 }
  if (style === 'arc') return (<>
    <Cy p={[0, 0.025, -0.1]} r={0.14} r2={0.145} h={0.05} seg={40} c="#e6e3dc" rough={0.25} />
    <Tube pts={[[0, 0.04, -0.14], [0, 0.9, -0.16], [0, 1.45, -0.12], [0, 1.66, 0.0], [0, 1.62, 0.1], [0, 1.56, 0.12]]} r={0.011} seg={12} {...STEEL} />
    <Sp p={[0, 1.42, 0.12]} r={0.14} cap={X} {...shadeM} /><Torus p={[0, 1.42, 0.12]} rot={[X, 0, 0]} r={0.14} t={0.004} {...STEEL} />
    <Sp p={[0, 1.45, 0.12]} r={0.04} c="#fff6e0" glow={lit ? '#ffd9a0' : undefined} gi={lit ? 2 : 0} />
  </>)
  return (<>
    {[0, 1, 2].map((i) => { const a = (i / 3) * Math.PI * 2 + 0.5; return <Tube key={i} pts={[[Math.cos(a) * 0.03, 1.28, Math.sin(a) * 0.03], [Math.cos(a) * 0.185, 0, Math.sin(a) * 0.185]]} r={0.011} curve={false} c={OAK} rough={0.5} /> })}
    <Cy p={[0, 1.29, 0]} r={0.04} h={0.035} {...MATT} /><Cy p={[0, 1.36, 0]} r={0.01} h={0.14} {...MATT} />
    <Cy p={[0, 1.54, 0]} r={0.15} r2={0.2} h={0.31} seg={44} open {...shadeM} tex="fabric" />
    <Torus p={[0, 1.695, 0]} rot={[X, 0, 0]} r={0.15} t={0.003} seg={48} c={shade(color, 0.8)} /><Torus p={[0, 1.385, 0]} rot={[X, 0, 0]} r={0.2} t={0.003} seg={48} c={shade(color, 0.8)} />
    <Sp p={[0, 1.5, 0]} r={0.035} c="#fff6e0" glow={lit ? '#ffd9a0' : undefined} gi={lit ? 2 : 0} />
  </>)
}

function Monstera({ color }: P) {
  const { leaves, stems } = monstera()
  return (<group scale={[1, 1.25, 1]}>
    <Turned pts={[[0, 0], [0.12, 0], [0.155, 0.05], [0.172, 0.17], [0.165, 0.27], [0.155, 0.3], [0.142, 0.3], [0.142, 0.26], [0, 0.26]]} seg={48} c="#33363b" rough={0.5} />
    <Cy p={[0, 0.265, 0]} r={0.143} h={0.012} seg={28} c="#4a3a2c" rough={0.85} tex="plain" />
    {stems.map((s, i) => <Tube key={i} pts={s} r={0.0055} seg={6} c="#5d7d45" rough={0.6} />)}
    <Geo g={leaves} c={color} rough={0.42} side />
  </group>)
}

function Plant({ color, style }: PS) {
  if (style === 'monstera') return <Monstera color={color} />
  const trunk: [V3[], number][] = [[[[0, 0.3, 0], [0.02, 0.6, 0.01], [-0.02, 0.9, 0.0], [0.0, 1.2, 0.02]], 0.011], [[[0.03, 0.3, 0.02], [0.08, 0.6, 0.05], [0.11, 0.86, 0.05]], 0.009], [[[-0.03, 0.3, -0.02], [-0.09, 0.55, -0.04], [-0.12, 0.76, -0.02]], 0.009]]
  const leaves = foliage('ficus', { n: 64, len: 0.19, w: 0.105, arch: 0.3, fold: 0.3, seed: 17, at: (i, r) => {
    const [pts] = trunk[i % 5 < 3 ? 0 : i % 5 === 3 ? 1 : 2], t = 0.3 + 0.7 * Math.pow(r(), 0.75), k = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1))), f = t * (pts.length - 1) - k
    const p = pts[k].map((v, q) => v + (pts[k + 1][q] - v) * f) as V3
    return { p, yaw: i * 2.4 + r() * 0.5, pitch: 0.1 + r() * 0.5 + t * 0.35, s: 1.05 - 0.4 * t + r() * 0.25 }
  } })
  return (<>
    <Turned pts={[[0, 0], [0.125, 0], [0.15, 0.04], [0.175, 0.3], [0.182, 0.33], [0.165, 0.335], [0.158, 0.29], [0, 0.29]]} seg={48} c="#e2dbcf" rough={0.55} />
    <Cy p={[0, 0.297, 0]} r={0.158} h={0.012} seg={28} c="#4a3a2c" rough={0.85} tex="plain" />
    {Array.from({ length: 16 }, (_, i) => <Sp key={i} p={[Math.cos(i * 2.4) * 0.033 * Math.sqrt(i + 1), 0.302, Math.sin(i * 2.4) * 0.033 * Math.sqrt(i + 1)]} r={0.016} sc={[1, 0.6, 1]} c={i % 2 ? '#b8aa97' : '#8d8072'} rough={0.8} />)}
    {trunk.map(([pts, r], i) => <Tube key={i} pts={pts} r={r} c="#6d5840" rough={0.8} />)}
    <Geo g={leaves} c={color} rough={0.5} side />
  </>)
}

function Rug({ color, style }: PS) {
  if (style === 'round') return (<>
    <Cy p={[0, 0.006, 0]} r={1} sc={[1, 1, 0.7]} h={0.012} seg={72} c={shade(color, 0.85)} rough={0.95} tex="fabric" />
    <mesh position={[0, 0.0155, 0]} rotation={[-X, 0, 0]} scale={[1, 0.7, 1]} receiveShadow><circleGeometry args={[0.995, 72]} /><Mat c={color} map={rugMap(true)} rough={1} /></mesh>
  </>)
  return (<>
    <B p={[0, 0.006, 0]} s={[1.94, 0.012, 1.4]} c={shade(color, 0.85)} r={0.004} rough={0.95} tex="fabric" />
    <mesh position={[0, 0.0155, 0]} rotation={[-X, 0, 0]} receiveShadow><planeGeometry args={[1.935, 1.395]} /><Mat c={color} map={rugMap(false)} rough={1} /></mesh>
    {[-1, 1].flatMap((s) => Array.from({ length: 46 }, (_, i) => <Bx key={s + '-' + i} p={[s * 0.985, 0.005, -0.685 + i * 0.0304]} rot={[0, ((i * 7) % 5 - 2) * 0.07, 0]} s={[0.034, 0.004, 0.009]} c={shade(color, 1.06)} rough={0.95} />))}
  </>)
}

function Mirror({ color, style }: PS) {
  const m = { c: shade(color, 1.04), metal: 0.55, rough: 0.1 } // not fully metallic: a perfect mirror would show only the dim light panels
  if (style === 'round') return (<>
    <Cy p={[0, 0.7, -0.006]} rot={[X, 0, 0]} r={0.335} h={0.02} seg={56} {...MATT} /><Torus p={[0, 0.7, 0.006]} r={0.335} t={0.013} seg={72} {...MATT} />
    <Cy p={[0, 0.7, 0.006]} rot={[X, 0, 0]} r={0.328} h={0.008} seg={64} {...m} />
  </>)
  return (<>
    <Bx p={[0, 0.7, -0.008]} s={[0.68, 1.38, 0.016]} c={DARK} tex="plain" />
    {[-1, 1].map((s) => <B key={s} p={[s * 0.339, 0.7, 0.003]} s={[0.022, 1.4, 0.034]} r={0.004} {...MATT} />)}{[0.011, 1.389].map((y) => <B key={y} p={[0, y, 0.003]} s={[0.7, 0.022, 0.034]} r={0.004} {...MATT} />)}
    <Bx p={[0, 0.7, 0.004]} s={[0.66, 1.36, 0.008]} {...m} />
  </>)
}

function Ac({ color }: P) {
  return (<>
    <B p={[0, 0.155, -0.005]} s={[0.9, 0.28, 0.205]} c={color} r={0.05} rough={0.3} tex="plain" soft={{ puff: [0, 0, 0.004] }} />
    <B p={[0, 0.045, 0.062]} s={[0.78, 0.01, 0.075]} rot={[0.5, 0, 0]} c={shade(color, 0.93)} r={0.004} rough={0.35} />
    <Bx p={[0, 0.05, 0.06]} s={[0.79, 0.04, 0.06]} c="#34383d" rough={0.7} />
    <Bx p={[0, 0.2, 0.0995]} s={[0.84, 0.002, 0.003]} c="#c6cbd0" />
    {[0, 1, 2, 3, 4].map((i) => <Bx key={i} p={[0, 0.294, -0.07 + i * 0.026]} s={[0.78, 0.003, 0.01]} c="#8d9399" />)}
    <Bx p={[0.33, 0.13, 0.1015]} s={[0.06, 0.024, 0.002]} c="#cfeaff" glow="#cfeaff" gi={0.7} />
  </>)
}

/** Framed print, hung on a wall (bottom edge at the item's lift height). */
function Painting({ color, style }: PS) {
  return (<>
    {[-1, 1].map((s) => <B key={s} p={[s * 0.339, 0.25, 0]} s={[0.022, 0.5, 0.036]} c={color} r={0.003} rough={0.45} />)}{[0.011, 0.489].map((y) => <B key={y} p={[0, y, 0]} s={[0.7, 0.022, 0.036]} c={color} r={0.003} rough={0.45} />)}
    {style === 'gold' && <Picture p={[0, 0.25, 0.006]} w={0.66} h={0.46} map={goldArt()} plain={{ c: '#d3c3ab', r: 0.7 }} />}
    <Bx p={[0, 0.25, -0.004]} s={[0.66, 0.46, 0.012]} c="#f5f2eb" rough={0.86} tex="plain" />
    {style !== 'gold' && <Picture p={[0, 0.25, 0.004]} w={0.5} h={0.34} map={artMap(0)} plain={{ c: '#c8795a', r: 0.9 }} />}
  </>)
}

/** Glass vase with a bunch of flowers. */
function Flowers({ color }: P) {
  const bloom: [number, number, number, string][] = [[0, 0.49, 0, '#e8a0b4'], [-0.065, 0.45, 0.02, '#f3e3c3'], [0.06, 0.455, -0.02, '#f7f3ee'], [0.03, 0.42, 0.06, '#d9778f'], [-0.035, 0.42, -0.055, '#f7f3ee'], [0.07, 0.39, 0.035, '#f3e3c3'], [-0.06, 0.385, 0.06, '#e8a0b4']]
  const petals = (s: number) => foliage('petal' + s, { n: 14, len: 0.036, w: 0.03, arch: 0.7, fold: 0.6, seed: s, at: (i, r) => ({ p: [0, 0, 0], yaw: i * 2.4, pitch: 0.2 + (i / 14) * 1.2 + r() * 0.1, s: 1.1 - (i / 14) * 0.4 }) })
  const green = foliage('stemleaf', { n: 12, len: 0.1, w: 0.03, arch: 0.4, seed: 4, at: (i, r) => ({ p: [Math.cos(i * 2.4) * 0.02, 0.22 + r() * 0.12, Math.sin(i * 2.4) * 0.02], yaw: i * 2.4, pitch: 0.4 + r() * 0.6 }) })
  return (<>
    <Turned pts={[[0, 0], [0.04, 0], [0.056, 0.03], [0.06, 0.09], [0.045, 0.16], [0.036, 0.19], [0.042, 0.21], [0.04, 0.21], [0.033, 0.19], [0.042, 0.16]]} seg={36} c={color} rough={0.08} metal={0.1} alpha={0.55} />
    <Cy p={[0, 0.06, 0]} r={0.052} r2={0.045} h={0.1} c="#cfe3e6" rough={0.05} alpha={0.4} />
    {bloom.map(([x, y, z, c], i) => (<group key={i}>
      <Tube pts={[[x * -0.2, 0.02, z * -0.2], [x * 0.2, 0.2, z * 0.2], [x, y, z]]} r={0.0028} seg={5} c="#5f8550" rough={0.7} />
      <group position={[x, y, z]}><Geo g={petals(1 + (i % 3))} c={c} rough={0.7} side /><Sp p={[0, 0.012, 0]} r={0.01} c="#e2b64c" rough={0.8} /></group>
    </group>))}
    <Geo g={green} c="#5f8550" rough={0.6} side />
  </>)
}

type ModelProps = { type: FType; color: string; w?: number; d?: number; h?: number; low?: boolean; style?: string; open?: boolean; projected?: 'tv' | 'game' }
function Parts({ type, color, w, d, h, style, open, projected }: ModelProps) {
  switch (type) {
    case 'sofa': return <Sofa color={color} style={style} />
    case 'lSofa': return <LSofa color={color} style={style} />
    case 'armchair': return <Armchair color={color} />
    case 'ottoman': return <Ottoman color={color} style={style} />
    case 'coffeeTable': return <CoffeeTable color={color} style={style} />
    case 'diningTable': return <DiningTable color={color} style={style} />
    case 'roundTable': return <RoundTable color={color} style={style} />
    case 'chair': return <Chair color={color} style={style} />
    case 'officeChair': return style === 'ergo' ? <ErgoChair color={color} /> : <OfficeChair color={color} />
    case 'gamingChair': return <GamingChair color={color} />
    case 'bed': return <Bed color={color} style={style} />
    case 'nightstand': return <Nightstand color={color} />
    case 'wardrobe': return <Wardrobe color={color} w={w} style={style} />
    case 'tvUnit': return <TvUnit color={color} open={open} />
    case 'kitchen': return <Kitchen color={color} w={w} style={style} open={open} />
    case 'kitchenIsland': return <KitchenIsland color={color} />
    case 'fridge': return <Fridge color={color} open={open} />
    case 'bathtub': return <Bathtub color={color} />
    case 'wc': return <Wc color={color} style={style} w={w} />
    case 'vanity': return <Vanity color={color} style={style} w={w} />
    case 'washer': return <Washer color={color} open={open} />
    case 'shower': return <Shower color={color} style={style} open={open} />
    case 'shelf': return <Shelf color={color} />
    case 'tv': return <Tv color={color} open={open} />
    case 'mirror': return <Mirror color={color} style={style} />
    case 'ac': return <Ac color={color} />
    case 'boiler': return <WaterHeater color={color} />
    case 'towelWarmer': return <TowelWarmer color={color} style={style} />
    case 'bookcase': return <Bookcase color={color} style={style} />
    case 'dresser': return <Dresser color={color} />
    case 'shoeCabinet': return <ShoeCabinet color={color} />
    case 'desk': return <Desk color={color} style={style} />
    case 'cornerDesk': return <CornerDesk color={color} style={style} />
    case 'painting': return <Painting color={color} style={style} />
    case 'flowers': return <Flowers color={color} />
    case 'gamingDesk': return <WorkDesk color={color} w={w} />
    case 'treadmill': return <Treadmill color={color} style={style} />
    case 'floorLamp': return <FloorLamp color={color} style={style} open={open} />
    case 'plant': return <Plant color={color} style={style} />
    case 'rug': return <Rug color={color} style={style} />
    default: return <MoreModel type={type} color={color} style={style} w={w} d={d} h={h} open={open} projected={projected} />
  }
}

/** Model of an item, merged into a few meshes. */
export function Model(p: ModelProps) {
  const op = useContext(FurnOpacity), fin = useContext(FurnFinish)
  const wall = useContext(HostWall), deps = [p.type, p.color, p.w, p.d, p.h, p.low, p.style, p.open, p.projected, op, fin]
  const hung = p.type === 'kitchen' ? <><Splash w={p.w} style={p.style} />{!p.low && <KitchenUpper color={p.color} w={p.w} style={p.style} />}</> : p.type === 'vanity' ? <VanityMirror w={p.style === 'shelves' ? p.w : undefined} /> : null
  return (<>
    <Baked deps={deps}><Parts {...p} /></Baked>
    {hung && <group ref={attach(wall, 'on')}><Baked deps={deps}>{hung}</Baked></group>}
  </>)
}
