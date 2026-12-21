import * as THREE from 'three'
import { B, Bx, Cy, Sp, Mat, Picture, Geo, Loft, Cushion, Pillow, Torus, Tube, shade, type MatP, type V3 } from './modelKit'
import { curtain, foliage } from './lib/geo'
import { artMap, screenMap } from './lib/surfaces'
import type { FType } from './catalog'

/** Parametric models of the newer catalog items. Same rules as Models.tsx: drawn at the catalog's default size,
 *  origin on the floor at the centre, front facing +z; Editor stretches them to the item's size. */

/** A pair of shoes, toes to the front (+z). */
const Shoes = ({ p, c }: { p: V3; c: string }) => (<>
  {[-1, 1].map((s) => <group key={s} position={[p[0] + s * 0.052, p[1], p[2]]}>
    <Loft seg={22} rings={[{ y: 0, x: 0.036, z: 0.13, e: 2.4 }, { y: 0.02, x: 0.04, z: 0.135, e: 2.4 }]} c="#e8e4dc" rough={0.7} />
    <Loft seg={22} rings={[{ y: 0.02, x: 0.039, z: 0.132, e: 2.4 }, { y: 0.045, x: 0.037, z: 0.118, e: 2.2, cz: -0.012 }, { y: 0.068, x: 0.031, z: 0.078, e: 2.2, cz: -0.048 }, { y: 0.09, x: 0.028, z: 0.056, e: 2.2, cz: -0.066 }, { y: 0.088, x: 0.021, z: 0.047, e: 2.2, cz: -0.066 }, { y: 0.05, x: 0.019, z: 0.044, e: 2.2, cz: -0.06 }]} c={c} rough={0.6} />
  </group>)}
</>)
const lathe = (pts: number[][], seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg)

const X = Math.PI / 2 // rot [X,0,0]: a cylinder lying along z · rot [0,0,X]: along x
const DARK = '#2b2b2e', METAL = '#9a9ea2', WOOD = '#8a6a45', WHITE = '#f4f2ee', GOLD = '#c9a24a'
const MIRROR: MatP = { c: '#e2eaee', rough: 0.1, metal: 0.55 } // not fully metallic: without an environment map a perfect mirror renders black
const GLASS: MatP = { c: '#bcd4dc', rough: 0.05, alpha: 0.45 }
const WARM = '#ffd9a0'
const TOYS = ['#e8a33d', '#5aa0d8', '#7ac07a', '#e57a8f', '#f2d24b', '#9a86d6']

/* ---------- living room ---------- */

function SideTable({ color, style }: { color: string; style?: string }) {
  if (style === 'square') return (<>
    <B p={[0, 0.53, 0]} s={[0.5, 0.04, 0.5]} c={color} r={0.01} rough={0.5} />
    <B p={[0, 0.17, 0]} s={[0.44, 0.02, 0.44]} c={color} r={0.005} />
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Bx key={i} p={[x * 0.225, 0.255, z * 0.225]} s={[0.035, 0.51, 0.035]} c={color} />)}
  </>)
  if (style === 'c') return (<>
    <B p={[0.02, 0.535, 0]} s={[0.46, 0.03, 0.44]} c={color} r={0.008} rough={0.5} />
    <Bx p={[-0.225, 0.27, 0]} s={[0.03, 0.53, 0.06]} c={DARK} metal={0.6} rough={0.35} />
    <Bx p={[0, 0.012, 0]} s={[0.48, 0.024, 0.06]} c={DARK} metal={0.6} rough={0.35} />
    <Bx p={[-0.225, 0.012, 0]} s={[0.06, 0.024, 0.46]} c={DARK} metal={0.6} rough={0.35} />
  </>)
  return (<>
    <Cy p={[0, 0.535, 0]} r={0.25} h={0.03} seg={48} c={color} rough={0.45} />
    {[0, 1, 2].map((i) => {
      const a = (i * 2 * Math.PI) / 3
      return <group key={i} rotation={[0, -a, 0]}><Cy p={[0.13, 0.26, 0]} rot={[0, 0, 0.22]} r={0.014} r2={0.01} h={0.54} c={color} /></group>
    })}
  </>)
}

function ConsoleTable({ color, style }: { color: string; style?: string }) {
  const metal = style === 'metal'
  const leg = metal ? DARK : color
  return (<>
    <B p={[0, 0.78, 0]} s={[1.1, 0.04, 0.35]} c={color} r={0.01} rough={0.45} />
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Bx key={i} p={[x * 0.52, 0.38, z * 0.145]} s={metal ? [0.02, 0.76, 0.02] : [0.04, 0.76, 0.04]} c={leg} metal={metal ? 0.7 : 0} rough={metal ? 0.3 : 0.6} />)}
    {metal ? (<>
      <Bx p={[0, 0.25, 0]} s={[1.04, 0.012, 0.3]} {...GLASS} />
      {[-1, 1].map((z) => <Bx key={z} p={[0, 0.25, z * 0.145]} s={[1.04, 0.02, 0.02]} c={DARK} metal={0.7} rough={0.3} />)}
    </>) : (<>
      <B p={[0, 0.2, 0]} s={[1.02, 0.025, 0.29]} c={color} r={0.005} />
      <Bx p={[0, 0.7, 0.155]} s={[1.0, 0.1, 0.02]} c={color} rough={0.5} />
      {[-0.25, 0.25].map((x) => <Bx key={x} p={[x, 0.7, 0.17]} s={[0.12, 0.012, 0.012]} c={GOLD} metal={0.8} rough={0.3} />)}
    </>)}
  </>)
}

/** Shadow line between doors, and a door or drawer front set on it. */
const GAP = '#1d1c1b'
const Front = ({ p, w, h, c }: { p: V3; w: number; h: number; c: string }) => <B p={p} s={[w - 0.008, h - 0.008, 0.013]} c={c} r={0.0025} rough={0.45} />

function Sideboard({ color, style }: { color: string; style?: string }) {
  if (style === 'mid') return (<>
    <B p={[0, 0.5, 0]} s={[1.6, 0.6, 0.435]} c={color} r={0.012} rough={0.5} />
    <Bx p={[0, 0.5, 0.2175]} s={[1.55, 0.55, 0.003]} c={GAP} tex="plain" />
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Cy key={i} p={[x * 0.72, 0.1, z * 0.17]} rot={[-z * 0.1, 0, x * 0.1]} r={0.02} r2={0.013} h={0.22} c={WOOD} />)}
    {Array.from({ length: 27 }, (_, i) => <B key={i} p={[-0.364 + i * 0.028, 0.5, 0.225]} s={[0.017, 0.545, 0.014]} c={WOOD} r={0.003} rough={0.5} />)}
    {[-0.585, 0.585].map((x) => <Front key={x} p={[x, 0.5, 0.224]} w={0.38} h={0.55} c={color} />)}
    {[-0.43, 0.43].map((x) => <Sp key={x} p={[x, 0.5, 0.24]} r={0.013} c={GOLD} metal={0.85} rough={0.3} />)}
  </>)
  const cols = style === 'drawers' ? [-0.39, 0.39] : [-0.585, -0.195, 0.195, 0.585], cw = style === 'drawers' ? 0.78 : 0.39
  return (<>
    <Bx p={[0, 0.05, -0.01]} s={[1.54, 0.1, 0.38]} c={DARK} />
    <B p={[0, 0.44, -0.005]} s={[1.6, 0.68, 0.435]} c={color} r={0.006} rough={0.5} />
    <Bx p={[0, 0.44, 0.2125]} s={[1.565, 0.655, 0.003]} c={GAP} tex="plain" />
    <B p={[0, 0.79, 0]} s={[1.6, 0.022, 0.45]} c={color} r={0.005} rough={0.42} />
    {style === 'drawers'
      ? cols.flatMap((x) => [0.222, 0.44, 0.658].map((y) => <group key={x + '' + y}><Front p={[x, y, 0.219]} w={cw} h={0.218} c={color} /><Bx p={[x, y + 0.085, 0.231]} s={[0.26, 0.01, 0.014]} c={DARK} metal={0.6} rough={0.35} /></group>))
      : cols.map((x, i) => <group key={x}><Front p={[x, 0.44, 0.219]} w={cw} h={0.655} c={color} /><Cy p={[x + (i % 2 ? -0.16 : 0.16), 0.55, 0.238]} r={0.006} h={0.18} seg={10} c={DARK} metal={0.6} rough={0.35} /></group>)}
  </>)
}

function Bench({ color, style }: { color: string; style?: string }) {
  if (style === 'soft') return (<>
    <B p={[0, 0.38, 0]} s={[1.2, 0.14, 0.4]} c={color} r={0.05} rough={0.95} />
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Cy key={i} p={[x * 0.55, 0.155, z * 0.15]} r={0.014} h={0.31} c={DARK} metal={0.7} rough={0.3} />)}
  </>)
  if (style === 'storage') return (<>
    <B p={[0, 0.19, 0]} s={[1.2, 0.38, 0.4]} c={WHITE} r={0.01} />
    {[-0.39, 0, 0.39].map((x) => <Bx key={x} p={[x, 0.19, 0.19]} s={[0.35, 0.3, 0.03]} c="#3a3532" rough={0.9} />)}
    {[-0.4, 0, 0.4].map((x, i) => <Shoes key={x} p={[x, 0.045, 0.085]} c={['#5c4033', '#8a8f96', '#7a3b2e'][i]} />)}
    <B p={[0, 0.415, 0]} s={[1.2, 0.07, 0.4]} c={color} r={0.03} rough={0.95} />
  </>)
  return (<>
    <B p={[0, 0.43, 0]} s={[1.2, 0.04, 0.4]} c={color} r={0.01} rough={0.5} />
    {[-0.53, 0.53].map((x) => <B key={x} p={[x, 0.205, 0]} s={[0.04, 0.41, 0.34]} c={color} r={0.008} />)}
    <Bx p={[0, 0.12, 0]} s={[1.02, 0.03, 0.05]} c={color} />
  </>)
}

function BeanBag({ color, style }: { color: string; style?: string }) {
  if (style === 'lounger') return (<>
    <B p={[0, 0.17, 0.08]} s={[0.78, 0.32, 0.62]} c={color} r={0.15} rough={0.95} soft={{ puff: [0.01, 0.02, 0.01], wrinkle: 0.012, seed: 2 }} />
    <B p={[0, 0.42, -0.26]} rot={[-0.25, 0, 0]} s={[0.76, 0.62, 0.24]} c={color} r={0.11} rough={0.95} soft={{ puff: [0.01, 0.01, 0.02], wrinkle: 0.01, seed: 5 }} />
  </>)
  return (<>
    <B p={[0, 0.21, 0.02]} s={[0.76, 0.42, 0.74]} c={color} r={0.2} rough={0.95} soft={{ puff: [0.02, 0.03, 0.02], wrinkle: 0.016, seed: 1 }} />
    <B p={[0, 0.47, -0.12]} rot={[-0.25, 0, 0]} s={[0.6, 0.5, 0.4]} c={color} r={0.19} rough={0.95} soft={{ puff: [0.01, 0.02, 0.02], wrinkle: 0.014, seed: 3 }} />
    <Torus p={[0, 0.2, 0.02]} rot={[X, 0, 0]} sc={[1, 0.97, 1]} r={0.385} t={0.004} c={shade(color, 0.85)} rough={0.95} />
  </>)
}

function LoungeChair({ color, style }: { color: string; style?: string }) {
  if (style === 'slat') { // balcony armchair: broad slatted sides, thick seat and back cushions, a pillow
    const f = { c: '#2c2d31', rough: 0.55 }
    return (<>
      {[-1, 1].map((x) => (<group key={x}>
        {[0.36, -0.36].map((z) => <B key={z} p={[x * 0.365, 0.29, z]} s={[0.055, 0.58, 0.055]} r={0.005} tex="plain" {...f} />)}
        <B p={[x * 0.365, 0.595, 0]} s={[0.085, 0.032, 0.82]} r={0.006} tex="plain" {...f} />
        {[0.14, 0.235, 0.33, 0.425, 0.52].map((y) => <Bx key={y} p={[x * 0.365, y, 0]} s={[0.02, 0.07, 0.67]} tex="plain" {...f} />)}
      </group>))}
      {[0.36, -0.36].map((z) => <Bx key={z} p={[0, 0.2, z]} s={[0.68, 0.09, 0.026]} tex="plain" {...f} />)}
      {[0.3, 0.4, 0.5, 0.6].map((y) => <Bx key={y} p={[0, y, -0.36 - (y - 0.3) * 0.12]} s={[0.68, 0.07, 0.02]} tex="plain" {...f} />)}
      <Cushion p={[0, 0.31, 0.03]} s={[0.66, 0.15, 0.68]} c={color} puff={0.022} />
      <Cushion p={[0, 0.58, -0.26]} rot={[-0.2, 0, 0]} up="z" s={[0.64, 0.46, 0.15]} c={color} puff={0.03} seed={4} />
      <Pillow p={[0.03, 0.55, -0.09]} rot={[1.12, 0, 0.12]} s={[0.46, 0.15, 0.36]} c="#7ba0b8" seed={2} />
    </>)
  }
  if (style === 'recliner') return (<>
    <B p={[0, 0.24, 0.02]} s={[0.8, 0.4, 0.8]} c={color} r={0.06} rough={0.9} />
    {[-1, 1].map((x) => <B key={x} p={[x * 0.32, 0.5, 0.02]} s={[0.16, 0.22, 0.78]} c={color} r={0.07} rough={0.9} />)}
    <group position={[0, 0.62, -0.28]} rotation={[-0.18, 0, 0]}><B p={[0, 0, 0]} s={[0.5, 0.5, 0.2]} c={color} r={0.08} rough={0.9} /></group>
    <B p={[0, 0.47, 0.1]} s={[0.48, 0.12, 0.6]} c={color} r={0.05} rough={0.9} />
  </>)
  return (<>
    {[-1, 1].map((x) => (
      <group key={x}>
        <B p={[x * 0.36, 0.56, 0]} s={[0.06, 0.035, 0.78]} c={WOOD} r={0.012} rough={0.5} />
        <Bx p={[x * 0.36, 0.28, 0.33]} s={[0.045, 0.56, 0.045]} c={WOOD} />
        <group position={[x * 0.36, 0.42, -0.3]} rotation={[-0.3, 0, 0]}><Bx p={[0, 0, 0]} s={[0.045, 0.86, 0.045]} c={WOOD} /></group>
        <Bx p={[x * 0.36, 0.2, 0]} s={[0.04, 0.04, 0.7]} c={WOOD} />
      </group>
    ))}
    {[-0.24, -0.08, 0.08, 0.24].map((z) => <Bx key={z} p={[0, 0.27, z]} s={[0.7, 0.018, 0.06]} c={WOOD} />)}
    <Cushion p={[0, 0.345, 0.06]} s={[0.64, 0.13, 0.62]} c={color} puff={0.025} />
    <Cushion p={[0, 0.63, -0.23]} rot={[-0.3, 0, 0]} up="z" s={[0.62, 0.52, 0.13]} c={color} puff={0.03} seed={4} />
    <Pillow p={[0.02, 0.56, -0.09]} rot={[1.15, 0, 0.05]} s={[0.4, 0.13, 0.28]} c="#e9e3d7" seed={2} />
  </>)
}

function Keys({ y, z, w }: { y: number; z: number; w: number }) {
  const n = 52, kw = w / n
  return (<>
    <Bx p={[0, y, z]} s={[w, 0.022, 0.15]} c="#f4f2ec" rough={0.3} />
    {Array.from({ length: n - 1 }, (_, k) => [0, 1, 3, 4, 5].includes(k % 7)
      ? <Bx key={k} p={[-w / 2 + (k + 1) * kw, y + 0.018, z - 0.03]} s={[kw * 0.55, 0.016, 0.09]} c="#111" rough={0.3} /> : null)}
  </>)
}

function Piano({ color, style }: { color: string; style?: string }) {
  if (style === 'digital') return (<>
    <B p={[0, 0.78, 0.04]} s={[1.4, 0.1, 0.36]} c={color} r={0.02} rough={0.35} />
    <Keys y={0.84} z={0.14} w={1.24} />
    {[-1, 1].map((x) => <Bx key={x} p={[x * 0.68, 0.37, 0.04]} s={[0.04, 0.74, 0.32]} c={color} rough={0.4} />)}
    <Bx p={[0, 0.42, -0.1]} s={[1.32, 0.46, 0.02]} c={color} rough={0.4} />
    <group position={[0, 0.95, -0.06]} rotation={[-0.2, 0, 0]}><Bx p={[0, 0, 0]} s={[0.6, 0.2, 0.015]} c={color} rough={0.4} /></group>
    {[-0.08, 0, 0.08].map((x) => <Bx key={x} p={[x, 0.03, 0.08]} s={[0.04, 0.02, 0.1]} c={GOLD} metal={0.8} rough={0.3} />)}
  </>)
  return (<>
    <B p={[0, 0.76, -0.1]} s={[1.5, 1.0, 0.4]} c={color} r={0.015} rough={0.15} />
    <B p={[0, 1.255, -0.09]} s={[1.52, 0.03, 0.43]} c={color} r={0.01} rough={0.15} />
    <B p={[0, 0.72, 0.13]} s={[1.5, 0.06, 0.18]} c={color} r={0.01} rough={0.15} />
    <Keys y={0.762} z={0.15} w={1.32} />
    <Bx p={[0, 0.95, 0.1]} s={[1.36, 0.25, 0.02]} c={color} rough={0.15} />
    {[-1, 1].map((x) => <Cy key={x} p={[x * 0.7, 0.35, 0.18]} r={0.03} h={0.7} c={color} rough={0.2} />)}
    {[-0.08, 0, 0.08].map((x) => <Bx key={x} p={[x, 0.04, 0.12]} s={[0.035, 0.02, 0.1]} c={GOLD} metal={0.85} rough={0.25} />)}
  </>)
}

function Flames({ p, s = 1 }: { p: V3; s?: number }) {
  return (<group position={p} scale={s}>
    {[[-0.12, 0.14], [0, 0.2], [0.12, 0.15], [-0.05, 0.11], [0.06, 0.12]].map(([x, h], i) => <Cy key={i} p={[x, h / 2, (i % 2) * 0.02]} r={0.0} r2={0.04} h={h} seg={10} c="#ff8a2a" glow="#ff7a1a" gi={2.2} />)}
    {[-0.1, 0.02, 0.12].map((x) => <Cy key={x} p={[x, 0.02, 0.02]} rot={[0, 0.4, X]} r={0.025} h={0.22} seg={10} c="#4a3524" />)}
  </group>)
}

function Fireplace({ color, style }: { color: string; style?: string }) {
  if (style === 'stove') return (<>
    <Bx p={[0, 0.01, 0.02]} s={[0.8, 0.02, 0.36]} c="#5a5752" rough={0.8} />
    {[0, 1, 2].map((i) => { const a = (i * 2 * Math.PI) / 3 + X; return <Cy key={i} p={[Math.cos(a) * 0.14, 0.08, Math.sin(a) * 0.12]} r={0.015} h={0.14} c="#1b1b1d" /> })}
    <Cy p={[0, 0.52, 0]} r={0.2} h={0.76} seg={36} c="#1b1b1d" metal={0.4} rough={0.5} />
    <Cy p={[0, 0.91, 0]} r={0.21} h={0.03} seg={36} c="#1b1b1d" metal={0.4} rough={0.5} />
    <Cy p={[0, 1.0, -0.04]} r={0.06} h={0.18} c="#1b1b1d" metal={0.4} rough={0.5} />
    <Bx p={[0, 0.48, 0.18]} s={[0.2, 0.26, 0.05]} c="#2a1a10" glow="#ff7a1a" gi={0.9} />
    <Bx p={[0, 0.48, 0.2]} s={[0.24, 0.3, 0.02]} c="#1b1b1d" alpha={0.25} />
  </>)
  return (<>
    {[-1, 1].map((x) => <B key={x} p={[x * 0.48, 0.5, 0]} s={[0.24, 1.0, 0.3]} c={color} r={0.01} rough={0.8} />)}
    <B p={[0, 0.87, 0]} s={[0.74, 0.26, 0.3]} c={color} r={0.01} rough={0.8} />
    <B p={[0, 1.04, 0.02]} s={[1.2, 0.06, 0.36]} c={color} r={0.01} rough={0.6} />
    <Bx p={[0, 0.37, -0.05]} s={[0.74, 0.74, 0.2]} c="#151517" rough={0.9} />
    <Bx p={[0, 0.03, 0.05]} s={[1.1, 0.06, 0.3]} c="#8e8880" rough={0.8} />
    <Flames p={[0, 0.06, 0.09]} />
  </>)
}

function Speaker({ color, style }: { color: string; style?: string }) {
  const driver = (y: number, r: number, z: number) => (<group key={y}>
    <Cy p={[0, y, z]} rot={[X, 0, 0]} r={r} h={0.01} seg={28} c="#3a3a3e" rough={0.5} />
    <Cy p={[0, y, z + 0.006]} rot={[X, 0, 0]} r={r * 0.35} h={0.01} seg={20} c="#55565c" metal={0.4} rough={0.3} />
  </group>)
  if (style === 'stand') return (<>
    <Bx p={[0, 0.01, 0]} s={[0.24, 0.02, 0.26]} c={DARK} metal={0.5} rough={0.4} />
    <Bx p={[0, 0.31, 0]} s={[0.05, 0.6, 0.05]} c={DARK} metal={0.5} rough={0.4} />
    <Bx p={[0, 0.615, 0]} s={[0.2, 0.015, 0.22]} c={DARK} metal={0.5} rough={0.4} />
    <B p={[0, 0.79, 0]} s={[0.2, 0.34, 0.26]} c={color} r={0.01} rough={0.4} />
    {driver(0.74, 0.065, 0.131)}{driver(0.89, 0.025, 0.131)}
  </>)
  return (<>
    <Bx p={[0, 0.01, 0]} s={[0.25, 0.02, 0.3]} c={DARK} metal={0.5} rough={0.4} />
    <B p={[0, 0.51, 0]} s={[0.24, 0.98, 0.28]} c={color} r={0.012} rough={0.4} />
    {driver(0.88, 0.025, 0.141)}{driver(0.7, 0.075, 0.141)}{driver(0.5, 0.075, 0.141)}{driver(0.3, 0.075, 0.141)}
  </>)
}

function BarCart({ color }: { color: string }) {
  const m = { c: color, metal: 0.85, rough: 0.25 }
  return (<>
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Cy key={i} p={[x * 0.35, 0.44, z * 0.2]} r={0.012} h={0.8} seg={10} {...m} />)}
    <Cy p={[0.4, 0.8, 0]} rot={[X, 0, 0]} r={0.012} h={0.4} seg={10} {...m} />
    {[0.62, 0.22].map((y) => <Bx key={y} p={[0, y, 0]} s={[0.72, 0.015, 0.42]} {...GLASS} />)}
    {[0.62, 0.22].map((y) => [-1, 1].map((z) => <Cy key={y + '' + z} p={[0, y + 0.02, z * 0.2]} rot={[0, 0, X]} r={0.008} h={0.7} seg={8} {...m} />))}
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Cy key={i} p={[x * 0.35, 0.035, z * 0.2]} rot={[0, 0, X]} r={0.035} h={0.025} c={DARK} />)}
    {[[-0.22, '#3b5b2e'], [-0.12, '#7a2333'], [-0.02, '#e9d9a6']].map(([x, c]) => (
      <group key={x as number}><Cy p={[x as number, 0.73, -0.05]} r={0.035} h={0.2} c={c as string} rough={0.1} /><Cy p={[x as number, 0.87, -0.05]} r={0.012} h={0.08} c={c as string} rough={0.1} /></group>
    ))}
    {[0.12, 0.2].map((x) => <Cy key={x} p={[x, 0.67, 0.08]} r={0.03} r2={0.025} h={0.08} {...GLASS} />)}
  </>)
}

/* ---------- kitchen, laundry ---------- */

function TrashBin({ color, style }: { color: string; style?: string }) {
  if (style === 'sort') return (<>
    <B p={[0, 0.31, 0]} s={[0.35, 0.62, 0.35]} c={color} r={0.02} rough={0.4} metal={0.3} />
    <Bx p={[-0.088, 0.632, 0]} s={[0.17, 0.025, 0.34]} c="#5aa05a" rough={0.5} />
    <Bx p={[0.088, 0.632, 0]} s={[0.17, 0.025, 0.34]} c="#e2c23c" rough={0.5} />
    <Bx p={[0, 0.03, 0.155]} s={[0.12, 0.02, 0.04]} c={DARK} />
  </>)
  return (<>
    <Cy p={[0, 0.31, 0]} r={0.17} h={0.6} seg={36} c={color} metal={0.7} rough={0.3} />
    <Cy p={[0, 0.625, 0]} r={0.172} r2={0.175} h={0.03} seg={36} c={color} metal={0.7} rough={0.25} />
    <Cy p={[0, 0.006, 0]} r={0.165} h={0.012} seg={36} c={DARK} />
    <Bx p={[0, 0.03, 0.155]} s={[0.09, 0.02, 0.04]} c={DARK} />
  </>)
}

function Dryer({ color, open }: { color: string; open?: boolean }) {
  return (<>
    <B p={[0, 0.425, 0]} s={[0.6, 0.85, 0.6]} c={color} r={0.02} rough={0.3} />
    <Bx p={[0, 0.78, 0.295]} s={[0.56, 0.1, 0.02]} c="#dfe3e6" rough={0.3} />
    <Cy p={[0.18, 0.78, 0.31]} rot={[X, 0, 0]} r={0.03} h={0.02} c={METAL} metal={0.7} rough={0.3} />
    <Bx p={[-0.12, 0.78, 0.306]} s={[0.16, 0.04, 0.005]} c="#1a2a3a" glow="#4aa3ff" gi={0.4} />
    {open && <Cy p={[0, 0.4, 0.298]} rot={[X, 0, 0]} r={0.18} h={0.015} seg={36} c="#14171c" rough={0.5} />}
    <group position={[-0.2, 0.4, 0.305]} rotation={[0, open ? -1.3 : 0, 0]}>
      <group position={[0.2, 0, 0]}>
        <Cy p={[0, 0, 0]} rot={[X, 0, 0]} r={0.2} h={0.025} seg={40} c="#c7ccd1" metal={0.5} rough={0.3} />
        <Cy p={[0, 0, 0.01]} rot={[X, 0, 0]} r={0.15} h={0.01} seg={40} c="#2b3138" rough={0.1} />
      </group>
    </group>
    <Bx p={[-0.22, 0.04, 0.3]} s={[0.1, 0.03, 0.01]} c={DARK} />
  </>)
}

/* ---------- bedroom, kids ---------- */

function BunkBed({ color, style }: { color: string; style?: string }) {
  const metal = style === 'metal'
  const fc = metal ? DARK : color, fm = metal ? 0.6 : 0, t = metal ? 0.045 : 0.065
  const post = (x: number, z: number) => metal
    ? <Cy key={x + '' + z} p={[x, 0.8, z]} r={t / 2} h={1.6} c={fc} metal={fm} rough={0.35} />
    : <Bx key={x + '' + z} p={[x, 0.8, z]} s={[t, 1.6, t]} c={fc} />
  const deck = (y: number, rail: boolean) => (<group key={y}>
    {[-1, 1].map((x) => <Bx key={x} p={[x * 0.455, y, 0]} s={[0.04, 0.12, 1.95]} c={fc} metal={fm} rough={0.4} />)}
    {[-1, 1].map((z) => <Bx key={z} p={[0, y + 0.12, z * 1.0]} s={[0.88, 0.3, 0.03]} c={fc} metal={fm} rough={0.4} />)}
    <B p={[0, y + 0.08, 0]} s={[0.88, 0.14, 1.94]} c="#f2efe9" r={0.04} rough={0.95} />
    <B p={[0, y + 0.19, -0.8]} s={[0.5, 0.09, 0.3]} c={WHITE} r={0.04} rough={0.95} />
    <B p={[0, y + 0.17, 0.25]} s={[0.86, 0.06, 1.2]} c="#8fa9c4" r={0.03} rough={0.95} />
    {rail && <Bx p={[-0.455, y + 0.32, -0.25]} s={[0.035, 0.1, 1.4]} c={fc} metal={fm} rough={0.4} />}
  </group>)
  return (<>
    {[-1, 1].flatMap((x) => [-1, 1].map((z) => post(x * 0.455, z * 1.0)))}
    {deck(0.25, false)}{deck(1.12, true)}
    {[0.62, 0.95].map((z) => <Bx key={z} p={[0.47, 0.75, z]} s={[0.035, 1.5, 0.035]} c={fc} metal={fm} rough={0.4} />)}
    {[0.45, 0.75, 1.05, 1.35].map((y) => <Bx key={y} p={[0.47, y, 0.785]} s={[0.03, 0.03, 0.33]} c={fc} metal={fm} rough={0.4} />)}
  </>)
}

function Crib({ color, style }: { color: string; style?: string }) {
  if (style === 'oval') return (<>
    <group scale={[0.31, 1, 0.61]}>
      <Cy p={[0, 0.3, 0]} r={1} h={0.1} seg={48} c={WHITE} rough={0.95} />
      <Cy p={[0, 0.24, 0]} r={1} h={0.03} seg={48} c={color} />
      <mesh position={[0, 0.88, 0]} rotation={[X, 0, 0]} castShadow><torusGeometry args={[1, 0.035, 10, 64]} /><Mat c={color} /></mesh>
    </group>
    {Array.from({ length: 30 }, (_, i) => { const a = (i / 30) * Math.PI * 2; return <Cy key={i} p={[Math.cos(a) * 0.31, 0.56, Math.sin(a) * 0.61]} r={0.01} h={0.64} seg={8} c={color} /> })}
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Cy key={i} p={[x * 0.2, 0.12, z * 0.45]} r={0.02} h={0.24} c={color} />)}
  </>)
  return (<>
    {[-1, 1].flatMap((x) => [-1, 1].map((z) => <Bx key={x + '' + z} p={[x * 0.305, 0.45, z * 0.605]} s={[0.05, 0.9, 0.05]} c={color} />))}
    {[-1, 1].map((z) => <B key={z} p={[0, 0.55, z * 0.605]} s={[0.6, 0.66, 0.03]} c={color} r={0.008} />)}
    {[-1, 1].flatMap((x) => [0.88, 0.24].map((y) => <Bx key={x + '' + y} p={[x * 0.305, y, 0]} s={[0.04, 0.04, 1.18]} c={color} />))}
    {[-1, 1].flatMap((x) => Array.from({ length: 13 }, (_, i) => <Cy key={x + '-' + i} p={[x * 0.305, 0.56, -0.54 + i * 0.09]} r={0.011} h={0.62} seg={8} c={color} />))}
    <B p={[0, 0.31, 0]} s={[0.58, 0.1, 1.16]} c={WHITE} r={0.03} rough={0.95} />
    <B p={[0.05, 0.38, 0.2]} s={[0.4, 0.04, 0.5]} c="#c9dbe8" r={0.02} rough={0.95} />
  </>)
}

function DressingTable({ color, style }: { color: string; style?: string }) {
  const hw = style === 'hollywood'
  const mw = hw ? 0.74 : 0.6
  return (<>
    <B p={[0, 0.74, 0]} s={[1.0, 0.04, 0.45]} c={color} r={0.01} rough={0.45} />
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Bx key={i} p={[x * 0.46, 0.36, z * 0.19]} s={[0.04, 0.72, 0.04]} c={color} />)}
    <Bx p={[0, 0.67, 0.0]} s={[0.88, 0.1, 0.4]} c={color} />
    {[-0.22, 0.22].map((x) => <Bx key={x} p={[x, 0.67, 0.205]} s={[0.1, 0.012, 0.012]} c={GOLD} metal={0.8} rough={0.3} />)}
    <B p={[0, 1.08, -0.18]} s={[mw, 0.62, 0.03]} c={color} r={0.01} />
    <Bx p={[0, 1.08, -0.163]} s={[mw - 0.06, 0.56, 0.004]} {...MIRROR} />
    {hw && Array.from({ length: 12 }, (_, i) => {
      const side = i < 4 ? -1 : i < 8 ? 1 : 0, k = i % 4
      const p: V3 = side ? [side * (mw / 2 - 0.02), 0.84 + k * 0.16, -0.155] : [-0.27 + k * 0.18, 1.37, -0.155]
      return <Sp key={i} p={p} r={0.02} c="#fff6e0" glow={WARM} gi={1.8} />
    })}
    <Cy p={[0.3, 0.8, 0.05]} r={0.025} h={0.08} c="#e8b4c0" rough={0.2} />
  </>)
}

/** A heart, `w` wide, centred on the origin, facing +z. */
const heart = (w: number, depth: number) => {
  const s = new THREE.Shape()
  s.moveTo(0, -0.45)
  s.bezierCurveTo(-0.2, -0.28, -0.5, -0.05, -0.5, 0.18)
  s.bezierCurveTo(-0.5, 0.5, -0.1, 0.55, 0, 0.27)
  s.bezierCurveTo(0.1, 0.55, 0.5, 0.5, 0.5, 0.18)
  s.bezierCurveTo(0.5, -0.05, 0.2, -0.28, 0, -0.45)
  return new THREE.ExtrudeGeometry(s, { depth: depth / w, bevelEnabled: false, curveSegments: 24 }).scale(w, w, w)
}
const HEART_FRAME = heart(0.6, 0.03), HEART_GLASS = heart(0.53, 0.004)

/** A small make-up table for a child's or teenager's room: table and mirror at the back, a stool in front. */
function GirlVanity({ color, style }: { color: string; style?: string }) {
  const seat = shade(color, 0.92)
  const leg = (x: number, z: number, h: number) => <group key={x + ' ' + z}>
    <Cy p={[x, h / 2 + 0.015, z]} r={0.022} r2={0.012} h={h - 0.03} c={WHITE} rough={0.45} />
    <Cy p={[x, 0.015, z]} r={0.013} r2={0.011} h={0.03} c={GOLD} metal={0.85} rough={0.3} />
  </group>
  return (<>
    <B p={[0, 0.71, -0.2]} s={[0.9, 0.035, 0.4]} c={WHITE} r={0.012} rough={0.4} />
    <B p={[0, 0.635, -0.2]} s={[0.84, 0.115, 0.36]} c={color} r={0.012} rough={0.45} />
    {[-0.21, 0.21].map((x) => <group key={x}>
      <Front p={[x, 0.635, -0.016]} w={0.4} h={0.095} c={color} />
      <Sp p={[x, 0.635, 0.004]} r={0.016} c={GOLD} metal={0.85} rough={0.3} />
    </group>)}
    {[-0.4, 0.4].flatMap((x) => [-0.35, -0.05].map((z) => leg(x, z, 0.58)))}
    {style === 'round' ? (<>
      <Cy p={[0, 1.04, -0.37]} rot={[X, 0, 0]} r={0.28} h={0.03} seg={56} c={color} rough={0.45} />
      <Cy p={[0, 1.04, -0.353]} rot={[X, 0, 0]} r={0.245} h={0.004} seg={56} {...MIRROR} />
    </>) : (<>
      <Geo g={HEART_FRAME} p={[0, 1.03, -0.385]} c={color} rough={0.45} />
      <Geo g={HEART_GLASS} p={[0, 1.033, -0.355]} {...MIRROR} />
    </>)}
    {/* stool */}
    <Cushion p={[0, 0.425, 0.21]} s={[0.34, 0.09, 0.34]} c={seat} />
    <B p={[0, 0.365, 0.21]} s={[0.32, 0.04, 0.32]} c={WHITE} r={0.012} rough={0.45} />
    {[-0.12, 0.12].flatMap((x) => [0.09, 0.33].map((z) => leg(x, z, 0.35)))}
    {/* things on the table */}
    <B p={[-0.3, 0.76, -0.2]} s={[0.14, 0.065, 0.1]} c={shade(color, 0.8)} r={0.015} />
    <Sp p={[-0.3, 0.8, -0.2]} r={0.012} c={GOLD} metal={0.85} rough={0.3} />
    <Cy p={[0.26, 0.765, -0.24]} r={0.026} h={0.075} c="#c7b4e6" rough={0.15} />
    <Cy p={[0.26, 0.815, -0.24]} r={0.012} h={0.025} c={GOLD} metal={0.85} rough={0.3} />
    <Cy p={[0.34, 0.752, -0.14]} r={0.022} h={0.048} c="#f08aa8" rough={0.2} />
    <Cy p={[0.14, 0.738, -0.1]} rot={[0, 0.5, X]} r={0.011} h={0.13} c={WHITE} rough={0.4} />
  </>)
}

function ClothesRack({ color, style }: { color: string; style?: string }) {
  const m = { c: color, metal: 0.7, rough: 0.3 }
  const clothes = ['#2f3d55', '#c9b79c', '#7a2e3a', '#e9e5de', '#4f6b4f', '#1f1f22', '#b38a6a']
  return (<>
    {[-1, 1].map((x) => <group key={x}>
      <Cy p={[x * 0.58, 0.8, 0]} r={0.014} h={1.58} seg={10} {...m} />
      <Bx p={[x * 0.58, 0.015, 0]} s={[0.04, 0.03, 0.45]} {...m} />
    </group>)}
    <Cy p={[0, 1.5, 0]} rot={[0, 0, X]} r={0.014} h={1.16} seg={10} {...m} />
    <Bx p={[0, 0.15, 0]} s={[1.12, 0.02, 0.4]} c={WOOD} />
    {clothes.map((c, i) => {
      const x = -0.45 + i * 0.15, h = 0.55 + (i % 3) * 0.12
      return <group key={i}>
        <Cy p={[x, 1.46, 0]} rot={[X, 0, 0]} r={0.008} h={0.4} seg={6} c="#d8d2c6" />
        <B p={[x, 1.44 - h / 2, 0]} s={[0.05, h, 0.42]} c={c} r={0.02} rough={0.95} />
      </group>
    })}
    {[-0.4, -0.12, 0.28].map((x, i) => <Shoes key={x} p={[x, 0.16, 0.03]} c={['#2b2b2e', '#d9d4ca', '#7a3b2e'][i]} />)}
    {style === 'shelf' && (<>
      <Bx p={[0, 1.6, 0]} s={[1.2, 0.02, 0.42]} c={WOOD} />
      {[-0.35, 0, 0.35].map((x, i) => <B key={x} p={[x, 1.7, 0]} s={[0.3, 0.18, 0.3]} c={['#c9b79c', '#9c8c7c', '#e6e2da'][i]} r={0.02} rough={0.95} />)}
    </>)}
  </>)
}

/** Built-in closet system: every section has the same plinth, upper shelf line and top board, so sections set side by side
 *  read as one cabinet running around the room. Default box 100×268 (just under the ceiling). */
const CH = 2.68, UPPER = 2.12
const BOXES = ['#cbbba3', '#e6e2da', '#a8998a']
function ClosetFrame({ color, d }: { color: string; d: number }) {
  return (<>
    <Bx p={[0, CH / 2, -d / 2 + 0.006]} s={[1.0, CH, 0.012]} c={color} rough={0.75} />
    {[-0.491, 0.491].map((x) => <Bx key={x} p={[x, CH / 2, 0]} s={[0.018, CH, d]} c={color} rough={0.5} />)}
    <Bx p={[0, 0.04, -0.02]} s={[0.966, 0.08, d - 0.05]} c={color} rough={0.6} />
    {[0.09, UPPER, CH - 0.011].map((y) => <Bx key={y} p={[0, y, 0]} s={[0.97, 0.022, d - 0.004]} c={color} rough={0.5} />)}
    {[-0.24, 0.23].map((x, i) => <B key={x} p={[x, UPPER + 0.14, 0]} s={[0.4, 0.24, d * 0.78]} c={BOXES[i]} r={0.015} rough={0.95} />)}
  </>)
}

const FOLDED = ['#2f3d55', '#c9b79c', '#7a2e3a', '#e9e5de', '#4f6b4f', '#5f7d8c', '#b38a6a']

function ClosetShelves({ color, style }: { color: string; style?: string }) {
  const D = 0.45
  const ys = style === 'shoes' ? [0.09, 0.29, 0.49, 0.69, 1.04, 1.42, 1.76]
    : style === 'drawers' ? [1.05, 1.42, 1.77] : [0.09, 0.45, 0.78, 1.11, 1.44, 1.77]
  const tops = [...ys.slice(1), UPPER]
  return (<>
    <ClosetFrame color={color} d={D} />
    {ys.map((y) => <Bx key={y} p={[0, y, 0]} s={[0.97, 0.022, D - 0.01]} c={color} rough={0.5} />)}
    {style === 'drawers' && [0, 1, 2, 3].map((i) => <group key={i}>
      <B p={[0, 0.215 + i * 0.235, D / 2 - 0.014]} s={[0.958, 0.205, 0.022]} c={color} r={0.003} rough={0.4} />
      <Bx p={[0, 0.323 + i * 0.235, D / 2 - 0.03]} s={[0.958, 0.024, 0.01]} c="#3a3128" rough={0.9} />
    </group>)}
    {ys.map((y, row) => {
      if (tops[row] - y < 0.25) return [-0.32, 0, 0.32].map((x, i) => <Shoes key={row + '-' + i} p={[x, y + 0.012, 0.04]} c={['#2b2b2e', '#d9d4ca', '#7a3b2e', '#b38a6a', '#4a5a6a'][(i + row * 2) % 5]} />)
      if (row % 3 === 2) return [-0.25, 0.22].map((x, i) => <B key={row + '-' + i} p={[x, y + 0.115, 0]} s={[0.38, 0.2, 0.34]} c={BOXES[(i + row) % 3]} r={0.02} rough={0.95} />)
      return [-0.3, 0, 0.3].map((x, i) => {
        if ((row + i) % 4 === 3) return null
        const n = 2 + ((row + i) % 3)
        return Array.from({ length: n }, (_, k) => <B key={row + '-' + i + '-' + k} p={[x, y + 0.035 + k * 0.048, 0.02]} s={[0.24, 0.044, 0.3]} c={FOLDED[(row * 2 + i + k) % FOLDED.length]} r={0.015} rough={0.95} />)
      })
    })}
  </>)
}

/** Upper row of the system on its own: carries the closet around over a doorway. Default box 100×56. */
function ClosetTop({ color }: { color: string }) {
  const D = 0.4, H = CH - UPPER
  return (<>
    <Bx p={[0, H / 2, -D / 2 + 0.006]} s={[1.0, H, 0.012]} c={color} rough={0.75} />
    {[-0.491, 0.491].map((x) => <Bx key={x} p={[x, H / 2, 0]} s={[0.018, H, D]} c={color} rough={0.5} />)}
    {[0.011, H - 0.011].map((y) => <Bx key={y} p={[0, y, 0]} s={[0.97, 0.022, D - 0.004]} c={color} rough={0.5} />)}
    {[-0.24, 0.23].map((x, i) => <B key={x} p={[x, 0.145, 0]} s={[0.4, 0.24, D * 0.78]} c={BOXES[i + 1]} r={0.015} rough={0.95} />)}
  </>)
}

/** Hanger with a garment seen from the side: it hangs from a rail running along x, shoulders spread front to back. */
function Garment({ x, rail, len, c, coat }: { x: number; rail: number; len: number; c: string; coat: boolean }) {
  const t = coat ? 0.07 : 0.055
  return (<group position={[x, rail, 0]}>
    <Cy p={[0, -0.025, 0]} r={0.004} h={0.05} seg={6} c={METAL} metal={0.8} rough={0.3} />
    {[-1, 1].map((s) => <Bx key={s} p={[0, -0.07, s * 0.095]} rot={[s * 0.28, 0, 0]} s={[0.016, 0.016, 0.2]} c={WOOD} />)}
    <B p={[0, -0.1 - len / 2, 0]} s={[t * 0.9, len, coat ? 0.35 : 0.33]} c={c} r={0.024} rough={0.95} soft={{ puff: [0.006, 0, 0.01], wrinkle: 0.006, seed: x * 40 }} />
    {[-1, 1].map((s) => <B key={s} p={[0, -0.3, s * 0.185]} rot={[s * 0.1, 0, 0]} s={[t * 0.75, 0.42, 0.085]} c={shade(c, 0.94)} r={0.024} rough={0.95} soft={{ puff: [0.005, 0, 0.004], wrinkle: 0.005, seed: x * 30 + s }} />)}
    {[-1, 1].map((s) => <B key={'s' + s} p={[0, -0.1, s * 0.1]} rot={[s * 0.3, 0, 0]} s={[t * 0.85, 0.05, 0.2]} c={c} r={0.02} rough={0.95} />)}
    <Torus p={[0, -0.068, 0]} rot={[X, 0, 0]} sc={[0.6, 1, 1]} r={0.05} t={0.01} seg={18} c={shade(c, 0.85)} rough={0.95} />
  </group>)
}

function ClosetRail({ color, style, w }: { color: string; style?: string; w?: number }) {
  const D = 0.55, double = style === 'double'
  const n = Math.max(2, Math.round((w ?? 1) / 0.13)) // about one hanger per 13 cm of the real width
  const rails = double ? [2.02, 1.03] : [2.02]
  const tones = double ? ['#5c6470', '#2f3d55', '#8a6a45', '#e9e5de', '#4f6b4f', '#b5525c'] : ['#3a3532', '#b38a6a', '#2f3d55', '#7a2e3a', '#c9b79c', '#1f1f22']
  return (<>
    <ClosetFrame color={color} d={D} />
    <Bx p={[0, double ? 1.13 : 0.48, 0]} s={[0.97, 0.022, D - 0.01]} c={color} rough={0.5} />
    {rails.map((y, r) => <group key={y}>
      <Cy p={[0, y, 0]} rot={[0, 0, X]} r={0.014} h={0.965} seg={10} c={METAL} metal={0.85} rough={0.25} />
      {Array.from({ length: n }, (_, i) => <Garment key={i} x={-0.43 + (i + 0.5) * (0.86 / n)} rail={y} coat={!double}
        len={double ? 0.52 + ((i + r) % 3) * 0.06 : 1.0 + (i % 3) * 0.13} c={tones[(i + r * 2) % tones.length]} />)}
    </group>)}
    {double
      ? [-0.26, 0.2].map((x, i) => <Shoes key={x} p={[x, 0.101, 0.06]} c={i ? '#7a3b2e' : '#2b2b2e'} />)
      : [-0.24, 0.22].map((x, i) => <B key={x} p={[x, 0.22, 0]} s={[0.38, 0.24, 0.4]} c={BOXES[i * 2]} r={0.02} rough={0.95} />)}
  </>)
}

function CubeShelf({ color, style, w, h }: { color: string; style?: string; w?: number; h?: number }) {
  // the grid follows the real size (about 35 cm cubes) but is drawn in the default 77×147 box, which Editor then stretches
  const W = 0.77, H = 1.47, D = 0.39, t = 0.016
  const cols = Math.max(1, Math.round((w ?? W) / 0.36)), rows = Math.max(1, Math.round((h ?? H) / 0.36))
  const cw = W / cols, rh = H / rows
  return (<>
    {Array.from({ length: cols + 1 }, (_, i) => <Bx key={'v' + i} p={[-W / 2 + i * cw, H / 2, 0]} s={[t, H, D]} c={color} rough={0.5} />)}
    {Array.from({ length: rows + 1 }, (_, j) => <Bx key={'h' + j} p={[0, Math.min(H - t / 2, Math.max(t / 2, j * rh)), 0]} s={[W + t, t, D]} c={color} rough={0.5} />)}
    {style === 'boxes' && Array.from({ length: cols * rows }, (_, k) => {
      const i = k % cols, j = Math.floor(k / cols)
      if ((i + j) % 2) return null
      return <B key={k} p={[-W / 2 + (i + 0.5) * cw, j * rh + rh * 0.45, 0.02]} s={[cw * 0.86, rh * 0.82, D * 0.86]} c={['#9c8c7c', '#c9b79c', '#5f7d8c'][(i + j * 2) % 3]} r={0.015} rough={0.95} />
    })}
  </>)
}

function CoatRack({ color, style }: { color: string; style?: string }) {
  if (style === 'hall') return (<>
    {[-1, 1].map((x) => <group key={x}>
      <Bx p={[x * 0.2, 0.9, -0.17]} s={[0.03, 1.8, 0.03]} c={color} />
      <Bx p={[x * 0.2, 0.18, 0.17]} s={[0.03, 0.36, 0.03]} c={color} />
    </group>)}
    <Bx p={[0, 1.68, -0.08]} s={[0.45, 0.02, 0.26]} c={color} />
    <Bx p={[0, 1.5, -0.175]} s={[0.4, 0.07, 0.02]} c={color} />
    {[-0.12, 0, 0.12].map((x) => <Cy key={x} p={[x, 1.48, -0.14]} rot={[X, 0, 0]} r={0.008} h={0.06} c={DARK} metal={0.7} rough={0.3} />)}
    {[0.15, 0.36].map((y) => <Bx key={y} p={[0, y, 0]} s={[0.43, 0.02, 0.38]} c={color} />)}
    {[-0.1, 0.1].map((x) => <Shoes key={x} p={[x, 0.16, 0.03]} c={x < 0 ? '#2b2b2e' : '#7a3b2e'} />)}
    <B p={[-0.08, 1.12, -0.1]} s={[0.24, 0.62, 0.08]} c="#5c6470" r={0.03} rough={0.95} />
  </>)
  return (<>
    <Cy p={[0, 0.02, 0]} r={0.2} h={0.04} seg={36} c={color} />
    <Cy p={[0, 0.9, 0]} r={0.022} h={1.76} seg={14} c={color} />
    {Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2, y = i % 2 ? 1.58 : 1.68
      return <group key={i} rotation={[0, a, 0]}><Cy p={[0.07, y, 0]} rot={[0, 0, -0.9]} r={0.01} h={0.16} seg={8} c={color} /><Sp p={[0.135, y + 0.05, 0]} r={0.018} c={color} /></group>
    })}
    <Sp p={[0, 1.79, 0]} r={0.03} c={color} />
    <B p={[0.14, 1.2, 0]} s={[0.08, 0.7, 0.36]} c="#5c6470" r={0.03} rough={0.95} />
    <Cy p={[-0.12, 1.55, 0.05]} r={0.03} h={0.2} seg={10} c="#b5525c" rough={0.95} />
  </>)
}

function LaundryBasket({ color, style }: { color: string; style?: string }) {
  if (style === 'hamper') return (<>
    <B p={[0, 0.26, 0]} s={[0.4, 0.52, 0.35]} c={color} r={0.03} rough={0.95} />
    <B p={[0, 0.535, 0]} s={[0.41, 0.03, 0.36]} c={color} r={0.012} rough={0.9} />
    {[-1, 1].map((x) => <Bx key={x} p={[x * 0.201, 0.44, 0]} s={[0.004, 0.04, 0.1]} c="#3a3532" />)}
  </>)
  return (<>
    <Cy p={[0, 0.25, 0]} r={0.19} r2={0.16} h={0.5} seg={36} sc={[1, 1, 0.875]} c={color} rough={0.95} />
    {[0.12, 0.25, 0.38].map((y) => <mesh key={y} position={[0, y, 0]} rotation={[X, 0, 0]} scale={[1, 0.875, 1]}><torusGeometry args={[0.16 + (y / 0.5) * 0.03 + 0.004, 0.006, 6, 48]} /><Mat c="#b9a985" rough={0.95} /></mesh>)}
    <mesh position={[0, 0.5, 0]} rotation={[X, 0, 0]} scale={[1, 0.875, 1]}><torusGeometry args={[0.192, 0.012, 8, 48]} /><Mat c="#b9a985" rough={0.95} /></mesh>
    <B p={[0.02, 0.52, 0.0]} s={[0.22, 0.06, 0.18]} c="#8fa9c4" r={0.03} rough={0.95} />
  </>)
}

function DrawerUnit({ color, style }: { color: string; style?: string }) {
  const handle = (y: number) => <Bx key={y} p={[0, y, 0.282]} s={[0.14, 0.014, 0.014]} c={DARK} metal={0.6} rough={0.35} />
  const gap = (y: number) => <Bx key={'g' + y} p={[0, y, 0.276]} s={[0.4, 0.005, 0.004]} c="#000000" alpha={0.35} rough={1} />
  if (style === 'open') return (<>
    <B p={[0, 0.3, 0]} s={[0.42, 0.6, 0.55]} c={color} r={0.008} rough={0.5} />
    <Bx p={[0, 0.25, 0.04]} s={[0.38, 0.44, 0.48]} c="#3a3532" rough={0.9} />
    {gap(0.48)}{handle(0.54)}
    {[-0.12, -0.06, 0.0, 0.06].map((x, i) => <Bx key={x} p={[x, 0.2, 0.05]} s={[0.05, 0.3, 0.26]} c={TOYS[i]} rough={0.7} />)}
  </>)
  return (<>
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Cy key={i} p={[x * 0.17, 0.025, z * 0.22]} rot={[0, 0, X]} r={0.022} h={0.02} c={DARK} />)}
    <B p={[0, 0.325, 0]} s={[0.42, 0.55, 0.55]} c={color} r={0.008} rough={0.5} />
    {gap(0.48)}{gap(0.28)}
    {handle(0.54)}{handle(0.4)}{handle(0.2)}
  </>)
}

/* ---------- bathroom ---------- */

function BathCabinet({ color, style }: { color: string; style?: string }) {
  if (style === 'shelf') return (<>
    <B p={[0, 0.35, 0]} s={[0.6, 0.7, 0.15]} c={color} r={0.008} rough={0.4} />
    <Bx p={[-0.09, 0.35, 0.077]} s={[0.4, 0.68, 0.006]} {...MIRROR} />
    <Bx p={[0.2, 0.35, 0.05]} s={[0.17, 0.66, 0.06]} c="#d9d6d0" rough={0.6} />
    {[0.24, 0.47].map((y) => <Bx key={y} p={[0.2, y, 0.05]} s={[0.17, 0.012, 0.11]} {...GLASS} />)}
    {[[0.16, 0.3, '#7fb3c8'], [0.23, 0.29, WHITE], [0.2, 0.53, '#e8b4c0']].map(([x, y, c], i) => <Cy key={i} p={[x as number, y as number, 0.05]} r={0.022} h={0.1} c={c as string} rough={0.3} />)}
  </>)
  return (<>
    <B p={[0, 0.35, 0]} s={[0.6, 0.7, 0.15]} c={color} r={0.008} rough={0.4} />
    {[-1, 1].map((x) => <Bx key={x} p={[x * 0.148, 0.35, 0.077]} s={[0.29, 0.68, 0.006]} {...MIRROR} />)}
    <Bx p={[0, 0.006, 0.06]} s={[0.56, 0.008, 0.02]} c="#fffaf0" glow="#fff3dc" gi={1.4} />
  </>)
}

/* ---------- sport ---------- */

function ExerciseBike({ color, style }: { color: string; style?: string }) {
  const spin = style === 'spin'
  return (<>
    {[-1, 1].map((z) => <Bx key={z} p={[0, 0.03, z * 0.47]} s={[0.5, 0.05, 0.07]} c={DARK} />)}
    <Bx p={[0, 0.1, 0]} s={[0.07, 0.07, 0.94]} c={color} />
    {spin ? (<>
      <Cy p={[0, 0.3, 0.38]} rot={[0, 0, X]} r={0.22} h={0.04} seg={40} c={METAL} metal={0.85} rough={0.25} />
      <group position={[0, 0.5, 0.1]} rotation={[-0.5, 0, 0]}><Bx p={[0, 0, 0]} s={[0.07, 0.8, 0.07]} c={color} /></group>
      <group position={[0, 0.55, -0.2]} rotation={[0.35, 0, 0]}><Bx p={[0, 0, 0]} s={[0.06, 0.8, 0.06]} c={color} /></group>
      <B p={[0, 0.95, -0.32]} s={[0.15, 0.06, 0.26]} c="#111" r={0.025} />
      <Bx p={[0, 0.98, 0.36]} s={[0.05, 0.12, 0.2]} c={color} />
      <Cy p={[0, 1.06, 0.42]} rot={[0, 0, X]} r={0.016} h={0.46} seg={10} c="#111" />
      <Cy p={[0, 1.08, 0.5]} rot={[X, 0, 0]} r={0.016} h={0.2} seg={10} c="#111" />
    </>) : (<>
      <Cy p={[0, 0.38, 0.22]} rot={[0, 0, X]} r={0.26} h={0.12} seg={40} c={color} rough={0.4} />
      <Bx p={[0, 0.62, -0.25]} s={[0.05, 0.6, 0.05]} c={color} />
      <B p={[0, 0.93, -0.25]} s={[0.17, 0.07, 0.27]} c="#111" r={0.03} />
      <Bx p={[0, 0.85, 0.32]} s={[0.06, 0.9, 0.06]} c={color} />
      <Cy p={[0, 1.18, 0.34]} rot={[0, 0, X]} r={0.016} h={0.46} seg={10} c="#111" />
      <Bx p={[0, 1.3, 0.33]} s={[0.2, 0.12, 0.04]} c="#15181c" glow="#3a8fd8" gi={0.3} />
    </>)}
    {[-1, 1].map((x) => <Bx key={x} p={[x * 0.1, 0.32, spin ? 0.08 : 0.08]} s={[0.1, 0.02, 0.05]} c="#111" />)}
  </>)
}

function YogaMat({ color, style }: { color: string; style?: string }) {
  const blocks = (<>
    <B p={[0.15, 0.05, -0.75]} s={[0.23, 0.08, 0.15]} c="#8fa9c4" r={0.015} rough={0.95} />
    <B p={[0.15, 0.13, -0.75]} s={[0.23, 0.08, 0.15]} c="#8fa9c4" r={0.015} rough={0.95} />
  </>)
  if (style === 'rolled') return (<>
    <Cy p={[-0.05, 0.065, -0.7]} rot={[0, 0, X]} r={0.065} h={0.61} seg={28} c={color} rough={0.95} />
    {[-0.25, 0.15].map((x) => <Cy key={x} p={[x, 0.065, -0.7]} rot={[0, 0, X]} r={0.068} h={0.03} seg={28} c="#3a3532" rough={0.9} />)}
    {blocks}
  </>)
  return (<>
    <Bx p={[0, 0.003, 0]} s={[0.61, 0.006, 1.83]} c={color} rough={0.95} />
    {blocks}
  </>)
}

function ToyBox({ color, style }: { color: string; style?: string }) {
  if (style === 'chest') return (<>
    <B p={[0, 0.25, 0]} s={[0.9, 0.5, 0.4]} c={color} r={0.03} />
    <B p={[0, 0.52, 0]} s={[0.92, 0.05, 0.42]} c={TOYS[1]} r={0.02} />
    {[-1, 1].map((x) => <Bx key={x} p={[x * 0.451, 0.38, 0]} s={[0.004, 0.04, 0.12]} c="#3a3532" />)}
    {[[-0.3, '#e57a8f'], [0, '#f2d24b'], [0.3, '#7ac07a']].map(([x, c]) => <Sp key={x as number} p={[x as number, 0.27, 0.201]} r={0.05} sc={[1, 1, 0.1]} c={c as string} />)}
    <Sp p={[0.25, 0.62, 0]} r={0.08} c="#d9433a" rough={0.4} />
    <B p={[-0.22, 0.6, 0]} s={[0.12, 0.12, 0.12]} c={TOYS[0]} r={0.01} />
  </>)
  return (<>
    {[-1, 1].map((x) => <Bx key={x} p={[x * 0.435, 0.3, 0]} s={[0.03, 0.6, 0.4]} c={color} />)}
    {[0.585, 0.3, 0.015].map((y) => <Bx key={y} p={[0, y, 0]} s={[0.87, 0.03, 0.4]} c={color} />)}
    {[0, 1].flatMap((row) => [-0.28, 0, 0.28].map((x, i) => (
      <group key={row + '' + i} position={[x, 0.15 + row * 0.285, 0.03]} rotation={[0.12, 0, 0]}>
        <B p={[0, 0, 0]} s={[0.26, 0.22, 0.32]} c={TOYS[row * 3 + i]} r={0.02} rough={0.5} />
      </group>
    )))}
    <Sp p={[0.22, 0.68, 0]} r={0.07} c="#d9433a" rough={0.4} />
  </>)
}

/* ---------- pets ---------- */

function PetBed({ color, style }: { color: string; style?: string }) {
  if (style === 'rect') return (<>
    <B p={[0, 0.05, 0]} s={[0.7, 0.1, 0.55]} c={color} r={0.03} rough={0.95} />
    <B p={[0, 0.12, -0.235]} s={[0.7, 0.15, 0.08]} c={color} r={0.04} rough={0.95} />
    {[-1, 1].map((x) => <B key={x} p={[x * 0.31, 0.12, 0.03]} s={[0.08, 0.15, 0.49]} c={color} r={0.04} rough={0.95} />)}
    <B p={[0, 0.11, 0.04]} s={[0.54, 0.04, 0.46]} c="#e9e0d2" r={0.02} rough={0.95} />
  </>)
  return (<>
    <group scale={[0.28, 0.36, 0.22]}><mesh position={[0, 0.25, 0]} rotation={[X, 0, 0]} castShadow><torusGeometry args={[1, 0.25, 14, 48]} /><Mat c={color} rough={0.95} /></mesh></group>
    <Cy p={[0, 0.04, 0]} r={1} h={0.07} seg={40} sc={[0.29, 1, 0.23]} c="#e9e0d2" rough={0.95} />
  </>)
}

function CatTree({ color }: { color: string }) {
  const sisal = '#cdb894'
  return (<>
    <B p={[0, 0.03, 0]} s={[0.5, 0.06, 0.5]} c={color} r={0.02} rough={0.95} />
    <B p={[0.08, 0.22, 0.08]} s={[0.32, 0.32, 0.32]} c={color} r={0.02} rough={0.95} />
    <Cy p={[0.08, 0.22, 0.241]} rot={[X, 0, 0]} r={0.08} h={0.01} seg={24} c="#2a2420" />
    <Cy p={[-0.15, 0.42, -0.15]} r={0.05} h={0.76} seg={16} c={sisal} rough={1} />
    <B p={[-0.04, 0.82, -0.04]} s={[0.4, 0.04, 0.38]} c={color} r={0.015} rough={0.95} />
    <Cy p={[0.1, 1.08, -0.05]} r={0.05} h={0.5} seg={16} c={sisal} rough={1} />
    <Cy p={[0.05, 1.355, 0]} r={0.2} h={0.05} seg={32} c={color} rough={0.95} />
    <mesh position={[0.05, 1.385, 0]} rotation={[X, 0, 0]}><torusGeometry args={[0.18, 0.035, 10, 36]} /><Mat c={color} rough={0.95} /></mesh>
    <Cy p={[-0.2, 0.71, 0.1]} r={0.003} h={0.18} seg={4} c="#888" />
    <Sp p={[-0.2, 0.6, 0.1]} r={0.03} c="#e57a8f" />
  </>)
}

/* ---------- lighting, decor ---------- */

function TableLamp({ color, style }: { color: string; style?: string }) {
  if (style === 'dome') return (<>
    <Cy p={[0, 0.12, 0]} r={0.06} r2={0.1} h={0.24} seg={32} c="#c9b79c" rough={0.4} />
    <Sp p={[0, 0.24, 0]} r={0.15} cap={Math.PI / 2} sc={[1, 0.85, 1]} c={color} rough={0.5} glow={WARM} gi={0.35} />
    <Sp p={[0, 0.25, 0]} r={0.035} c="#fff6e0" glow={WARM} gi={2} />
  </>)
  if (style === 'globe') return (<>
    <Cy p={[0, 0.015, 0]} r={0.07} h={0.03} seg={28} c={GOLD} metal={0.85} rough={0.25} />
    <Cy p={[0, 0.11, 0]} r={0.01} h={0.18} seg={10} c={GOLD} metal={0.85} rough={0.25} />
    <Sp p={[0, 0.34, 0]} r={0.14} c="#fbf8f2" rough={0.3} glow="#fff1d6" gi={0.9} />
  </>)
  return (<>
    <Cy p={[0, 0.06, 0]} r={0.09} r2={0.08} h={0.12} seg={28} c="#d8d2c6" rough={0.3} />
    <Cy p={[0, 0.2, 0]} r={0.012} h={0.18} seg={10} c={GOLD} metal={0.85} rough={0.25} />
    <Cy p={[0, 0.39, 0]} r={0.15} h={0.21} seg={36} open c={color} rough={0.8} glow={WARM} gi={0.4} />
  </>)
}

function PendantLight({ color, style }: { color: string; style?: string }) {
  const cord = (x: number, z: number, y0: number) => <Cy key={x + '' + z} p={[x, (y0 + 0.59) / 2, z]} r={0.004} h={0.59 - y0} seg={6} c="#222" />
  if (style === 'cluster') return (<>
    <Cy p={[0, 0.59, 0]} r={0.15} h={0.02} seg={28} c={color} metal={0.4} rough={0.4} />
    {[[-0.12, 0.08, 0.1], [0.12, 0.05, 0.22], [0, -0.12, 0.34]].map(([x, z, y], i) => <group key={i}>
      {cord(x, z, y + 0.08)}
      <Sp p={[x, y, z]} r={0.08} c="#fbf8f2" rough={0.3} glow="#fff1d6" gi={1} />
    </group>)}
  </>)
  if (style === 'globe') return (<>
    <Cy p={[0, 0.59, 0]} r={0.05} h={0.02} c={color} />
    {cord(0, 0, 0.34)}
    <Cy p={[0, 0.35, 0]} r={0.03} h={0.04} c={color} metal={0.5} rough={0.3} />
    <Sp p={[0, 0.17, 0]} r={0.17} c="#fbf8f2" rough={0.3} glow="#fff1d6" gi={1} />
  </>)
  return (<>
    <Cy p={[0, 0.59, 0]} r={0.05} h={0.02} c={color} />
    {cord(0, 0, 0.24)}
    <Cy p={[0, 0.23, 0]} r={0.03} h={0.04} c={color} />
    <Sp p={[0, 0, 0]} r={0.22} cap={Math.PI / 2} c={color} rough={0.4} metal={0.3} />
    <Sp p={[0, 0.06, 0]} r={0.045} c="#fff6e0" glow={WARM} gi={2.2} />
  </>)
}

function WallLamp({ color, style }: { color: string; style?: string }) {
  if (style === 'drum') return (<>
    <B p={[0, 0.1, -0.09]} s={[0.05, 0.15, 0.018]} c="#e4e4e2" r={0.004} rough={0.35} tex="plain" />
    <Cy p={[0, 0.1, -0.03]} rot={[X, 0, 0]} r={0.007} h={0.11} seg={10} c="#d5d5d3" metal={0.4} rough={0.3} /><Cy p={[0, 0.11, 0.02]} r={0.007} h={0.16} seg={10} c="#d5d5d3" metal={0.4} rough={0.3} />
    <Cy p={[0, 0.21, 0.02]} r={0.068} h={0.15} seg={36} open c={color} rough={0.92} tex="fabric" />
    <Cy p={[0, 0.21, 0.02]} r={0.065} h={0.145} seg={36} open c="#d9c9a8" rough={0.6} /><Sp p={[0, 0.21, 0.02]} r={0.028} c="#fff6e0" glow={WARM} gi={1.6} />
  </>)
  if (style === 'swing') return (<>
    <Bx p={[0, 0.18, -0.09]} s={[0.07, 0.12, 0.02]} c={color} metal={0.4} rough={0.4} />
    <Cy p={[0, 0.2, 0]} rot={[X, 0, 0]} r={0.008} h={0.18} seg={8} c={color} metal={0.5} rough={0.3} />
    <Cy p={[0, 0.15, 0.08]} r={0.03} r2={0.07} h={0.11} seg={28} open c={color} rough={0.4} />
    <Sp p={[0, 0.12, 0.08]} r={0.025} c="#fff6e0" glow={WARM} gi={2} />
  </>)
  return (<>
    <Cy p={[0, 0.15, -0.09]} rot={[X, 0, 0]} r={0.05} h={0.02} seg={24} c={color} metal={0.5} rough={0.3} />
    <Cy p={[0, 0.15, -0.04]} rot={[X, 0, 0]} r={0.01} h={0.1} seg={8} c={color} metal={0.5} rough={0.3} />
    <Cy p={[0, 0.15, 0.02]} r={0.07} r2={0.085} h={0.16} seg={32} open c="#f2ead8" rough={0.8} glow={WARM} gi={0.6} />
  </>)
}

function WallClock({ color, style }: { color: string; style?: string }) {
  const c = 0.175
  const hands = (<>
    <group position={[0, c, 0.028]} rotation={[0, 0, -0.9]}><Bx p={[0, 0.04, 0]} s={[0.008, 0.08, 0.003]} c="#111" /></group>
    <group position={[0, c, 0.03]} rotation={[0, 0, 2.2]}><Bx p={[0, 0.06, 0]} s={[0.005, 0.12, 0.003]} c="#111" /></group>
    <Cy p={[0, c, 0.031]} rot={[X, 0, 0]} r={0.008} h={0.004} c="#111" />
    {Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return <group key={i} position={[Math.sin(a) * 0.13, c + Math.cos(a) * 0.13, 0.026]} rotation={[0, 0, -a]}><Bx p={[0, 0, 0]} s={[0.006, i % 3 ? 0.012 : 0.024, 0.002]} c="#222" /></group> })}
  </>)
  if (style === 'square') return (<>
    <B p={[0, c, 0]} s={[0.35, 0.35, 0.04]} c={color} r={0.008} />
    <Bx p={[0, c, 0.021]} s={[0.31, 0.31, 0.004]} c={WHITE} rough={0.8} />
    {hands}
  </>)
  return (<>
    <Cy p={[0, c, 0]} rot={[X, 0, 0]} r={0.175} h={0.04} seg={48} c={color} />
    <Cy p={[0, c, 0.021]} rot={[X, 0, 0]} r={0.16} h={0.004} seg={48} c={WHITE} rough={0.8} />
    {hands}
  </>)
}

function Curtains({ color, style, open }: { color: string; style?: string; open?: boolean }) {
  const effStyle = open ? (style === 'closed' ? 'open' : 'closed') : style
  const W = 1.6, rodY = 2.44, H = rodY - 0.03
  const rod = (<>
    <Cy p={[0, rodY, 0.0]} rot={[0, 0, X]} r={0.011} h={W} seg={12} c={DARK} metal={0.6} rough={0.35} />
    {[-1, 1].map((x) => <Sp key={x} p={[x * W / 2, rodY, 0]} r={0.022} c={DARK} metal={0.6} rough={0.35} />)}
    {[-1, 1].map((x) => <Bx key={x} p={[x * (W / 2 - 0.08), rodY, -0.03]} s={[0.014, 0.03, 0.06]} c={DARK} metal={0.6} rough={0.35} />)}
  </>)
  const cloth = (x: number, w: number, waves: number, seed: number) => (<group key={x}>
    <Geo g={curtain(w, H, waves, 0.085, seed)} p={[x, 0.01, 0.01]} c={color} rough={0.95} side tex="fabric" />
    {Array.from({ length: Math.round(waves) }, (_, i) => <Torus key={i} p={[x - w / 2 + ((i + 0.5) * w) / waves, rodY, 0]} rot={[0, X, 0]} r={0.019} t={0.003} seg={14} c={DARK} metal={0.6} rough={0.35} />)}
  </group>)
  if (effStyle === 'blind') return (<>
    <B p={[0, rodY, 0]} s={[W, 0.06, 0.06]} c={WHITE} r={0.01} />
    <Bx p={[0, 1.95, 0.0]} s={[W - 0.06, 0.92, 0.012]} c={color} rough={0.95} />
    {[0, 1, 2, 3].map((i) => <B key={i} p={[0, 2.3 - i * 0.075, 0.018]} s={[W - 0.06, 0.1, 0.034]} c={color} r={0.015} rough={0.95} soft={{ puff: [0, 0, 0.006] }} />)}
    <Bx p={[0, 1.49, 0.006]} s={[W - 0.06, 0.024, 0.02]} c={shade(color, 0.9)} rough={0.9} />
    <Cy p={[W / 2 - 0.08, 1.9, 0.04]} r={0.002} h={1} seg={5} c="#ddd" />
  </>)
  if (effStyle === 'closed') return (<>{rod}{cloth(-W / 4 + 0.005, W / 2 - 0.02, 8, 1)}{cloth(W / 4 - 0.005, W / 2 - 0.02, 8, 4)}</>)
  return (<>
    {rod}
    {cloth(-W / 2 + 0.2, 0.38, 5, 1)}{cloth(W / 2 - 0.2, 0.38, 5, 4)}
    {effStyle !== 'drapes' && <mesh raycast={() => {}} /* see-through: no hitbox over the window */ position={[0, 0.02, -0.035]} geometry={curtain(W - 0.5, H - 0.01, 14, 0.03, 2)} userData={{ tex: 'plain' }}><Mat c="#fbf9f4" rough={0.9} alpha={0.42} side /></mesh>}
  </>)
}

function Radiator({ color, style }: { color: string; style?: string }) {
  if (style === 'column') return (<>
    {Array.from({ length: 16 }, (_, i) => <group key={i} position={[-0.375 + i * 0.05, 0.3, 0]}>
      {[-0.024, 0.024].map((z) => <Cy key={z} p={[0, 0, z]} r={0.0115} h={0.52} seg={10} c={color} rough={0.3} />)}
      {[-0.27, 0.27].map((y) => <B key={y} p={[0, y, 0]} s={[0.043, 0.06, 0.075]} c={color} r={0.018} rough={0.3} />)}
    </group>)}
    <Cy p={[0.41, 0.05, 0.02]} rot={[0, 0, X]} r={0.012} h={0.04} c={METAL} metal={0.8} rough={0.3} />
  </>)
  return (<>
    <B p={[0, 0.3, 0.022]} s={[0.8, 0.58, 0.018]} c={color} r={0.007} rough={0.32} /><B p={[0, 0.3, -0.022]} s={[0.8, 0.58, 0.014]} c={color} r={0.006} rough={0.32} />
    {Array.from({ length: 22 }, (_, i) => <B key={i} p={[-0.3675 + i * 0.035, 0.3, 0.031]} s={[0.022, 0.53, 0.008]} c={color} r={0.004} rough={0.32} />)}
    {[-1, 1].map((s) => <Bx key={s} p={[s * 0.394, 0.3, 0]} s={[0.012, 0.58, 0.056]} c={color} rough={0.32} />)}
    {Array.from({ length: 19 }, (_, i) => <Bx key={i} p={[-0.36 + i * 0.04, 0.59, 0]} s={[0.028, 0.01, 0.05]} c={shade(color, 0.88)} rough={0.4} />)}
    <Cy p={[-0.36, 0.02, 0]} r={0.009} h={0.1} c="#c9cdd1" metal={0.8} rough={0.3} />
    <Cy p={[0.37, 0.65, 0.0]} r={0.016} h={0.08} c={WHITE} rough={0.3} />
  </>)
}

function FloorMirror({ color, style }: { color: string; style?: string }) {
  const arch = style !== 'rect'
  return (<group position={[0, 0, 0.1]} rotation={[-0.08, 0, 0]}>
    {arch ? (<>
      <B p={[0, 0.7, 0]} s={[0.6, 1.4, 0.035]} c={color} r={0.008} metal={0.7} rough={0.3} />
      <Cy p={[0, 1.4, 0]} rot={[X, 0, 0]} r={0.3} h={0.035} seg={48} c={color} metal={0.7} rough={0.3} />
      <Bx p={[0, 0.72, 0.019]} s={[0.52, 1.38, 0.004]} {...MIRROR} />
      <Cy p={[0, 1.4, 0.019]} rot={[X, 0, 0]} r={0.26} h={0.004} seg={48} {...MIRROR} />
    </>) : (<>
      <B p={[0, 0.85, 0]} s={[0.6, 1.7, 0.035]} c={color} r={0.008} metal={0.7} rough={0.3} />
      <Bx p={[0, 0.85, 0.019]} s={[0.52, 1.62, 0.004]} {...MIRROR} />
    </>)}
  </group>)
}

const VASE = lathe([[0, 0], [0.09, 0], [0.13, 0.08], [0.15, 0.22], [0.12, 0.42], [0.06, 0.55], [0.055, 0.6], [0.07, 0.62], [0.06, 0.62], [0, 0.58]])
function FloorVase({ color, style }: { color: string; style?: string }) {
  return (<>
    <mesh geometry={VASE} castShadow receiveShadow><Mat c={color} rough={0.5} /></mesh>
    {style === 'branches' && [[-0.25, 0.3, 0.32], [0.2, -0.4, 0.3], [0.05, 0.9, 0.28], [-0.1, -1.8, 0.26], [0.3, 2.4, 0.3]].map(([tilt, yaw, len], i) => (
      <group key={i} position={[0, 0.58, 0]} rotation={[0, yaw, tilt]}>
        <Cy p={[0, len / 2, 0]} r={0.004} r2={0.007} h={len} seg={5} c="#5a4632" rough={0.9} />
        <Geo g={foliage('branch' + i, { n: 18, len: 0.055, w: 0.034, arch: 0.3, seed: i + 2, at: (k, r) => ({ p: [0, len * (0.25 + (k / 18) * 0.75), 0], yaw: k * 2.4, pitch: 0.2 + r() * 0.6 }) })} c="#7f9a70" rough={0.6} side />
      </group>
    ))}
    {style === 'pampas' && [[-0.22, 0.2], [0.15, 1.4], [0.02, 2.6], [0.28, 3.6], [-0.1, 4.8]].map(([tilt, yaw], i) => (
      <group key={i} position={[0, 0.58, 0]} rotation={[0, yaw, tilt]}>
        <Cy p={[0, 0.12, 0]} r={0.003} h={0.24} seg={4} c="#b9a27a" />
        <Geo g={foliage('pampas' + i, { n: 90, len: 0.075, w: 0.007, arch: -0.2, seed: i + 3, at: (k, r) => ({ p: [0, 0.18 + (k / 90) * 0.19, 0], yaw: k * 2.4, pitch: 0.5 + r() * 0.8, s: 0.5 + Math.sin((k / 90) * 3) * 0.7 }) })} c="#e3d3b2" rough={0.85} side />
      </group>
    ))}
  </>)
}

function Decor({ color, style }: { color: string; style?: string }) {
  if (style === 'candles') return (<>
    <B p={[0, 0.01, 0]} s={[0.36, 0.02, 0.16]} c={color} r={0.008} metal={0.6} rough={0.3} />
    {[[-0.11, 0.16], [0, 0.22], [0.11, 0.12]].map(([x, h]) => <group key={x}>
      <Cy p={[x, 0.02 + h / 2, 0]} r={0.035} h={h} seg={20} c="#f4efe4" rough={0.7} />
      <Sp p={[x, 0.035 + h, 0]} r={0.008} sc={[1, 2, 1]} c="#ffcf6b" glow="#ffb347" gi={2.5} />
    </group>)}
  </>)
  if (style === 'bowl') return (<>
    <Sp p={[0, 0.11, 0]} r={0.12} rot={[Math.PI, 0, 0]} cap={Math.PI / 2} sc={[1, 0.8, 0.8]} c={color} rough={0.4} />
    <Cy p={[0, 0.01, 0]} r={0.05} h={0.02} c={color} />
    {[[-0.04, 0.12, '#e2a33a'], [0.04, 0.12, '#c9302c'], [0, 0.15, '#9bbf4a'], [0.06, 0.13, '#e2a33a']].map(([x, y, c], i) => <Sp key={i} p={[x as number, y as number, (i % 2 ? 0.02 : -0.02)]} r={0.035} c={c as string} rough={0.5} />)}
  </>)
  const books = ['#2f3d55', '#b5525c', '#c9b79c', '#4f6b4f', '#e9e5de', '#7a5a3a']
  return (<>
    {books.map((c, i) => { const h = 0.18 + (i % 3) * 0.025; return <B key={i} p={[-0.16 + i * 0.035, h / 2, 0]} s={[0.032, h, 0.15]} c={c} r={0.004} rough={0.8} /> })}
    <B p={[0.1, 0.015, 0]} s={[0.18, 0.03, 0.14]} c="#5f7d8c" r={0.004} rough={0.8} />
    <B p={[0.1, 0.045, 0]} s={[0.16, 0.03, 0.13]} c="#d8c27a" r={0.004} rough={0.8} />
    <Sp p={[0.1, 0.09, 0]} r={0.03} c={color} rough={0.4} />
  </>)
}

function Fan({ color, style }: { color: string; style?: string }) {
  if (style === 'tower') return (<>
    <Cy p={[0, 0.015, 0]} r={0.16} h={0.03} seg={32} c={DARK} />
    <B p={[0, 0.6, 0]} s={[0.2, 1.1, 0.2]} c={color} r={0.09} rough={0.4} />
    <Bx p={[0, 0.58, 0.101]} s={[0.09, 0.8, 0.004]} c="#3a3d42" />
    <Cy p={[0, 1.15, 0]} r={0.04} h={0.005} c="#3a8fd8" glow="#3a8fd8" gi={0.6} />
  </>)
  if (style === 'purifier') return (<>
    <B p={[0, 0.33, 0]} s={[0.32, 0.65, 0.32]} c={color} r={0.05} rough={0.4} />
    <Cy p={[0, 0.656, 0]} r={0.12} h={0.01} seg={36} c="#5a5f66" />
    <mesh position={[0, 0.5, 0.161]}><torusGeometry args={[0.03, 0.005, 6, 24]} /><Mat c="#6fd38a" glow="#6fd38a" gi={1} /></mesh>
    {Array.from({ length: 8 }, (_, i) => <Bx key={i} p={[0, 0.08 + i * 0.03, 0.161]} s={[0.24, 0.008, 0.004]} c="#cfd3d6" />)}
  </>)
  return (<>
    <Cy p={[0, 0.015, 0]} r={0.17} h={0.03} seg={32} c={color} />
    <Cy p={[0, 0.5, 0]} r={0.015} h={0.94} seg={10} c={METAL} metal={0.8} rough={0.3} />
    <Cy p={[0, 1.0, -0.05]} rot={[X, 0, 0]} r={0.06} h={0.12} seg={20} c={color} />
    <mesh position={[0, 1.0, 0.05]} castShadow><torusGeometry args={[0.19, 0.006, 6, 48]} /><Mat c={color} /></mesh>
    {Array.from({ length: 8 }, (_, i) => <group key={i} position={[0, 1.0, 0.05]} rotation={[0, 0, (i / 8) * Math.PI * 2]}><Bx p={[0, 0.095, 0]} s={[0.004, 0.19, 0.004]} c={color} /></group>)}
    {[0, 1, 2].map((i) => <group key={i} position={[0, 1.0, 0.05]} rotation={[0, 0, (i / 3) * Math.PI * 2]}><Bx p={[0, 0.08, 0]} rot={[0, 0.4, 0]} s={[0.07, 0.15, 0.004]} c="#cfd8de" alpha={0.8} /></group>)}
    <Cy p={[0, 1.0, 0.055]} rot={[X, 0, 0]} r={0.025} h={0.02} c={color} />
  </>)
}

/** Slatted wood panel on a dark felt back, drawn with the real number of slats for its width. */
function WallPanel({ color, w = 2 }: { color: string; w?: number }) {
  const W = 2, H = 2.62, n = Math.max(4, Math.round(w / 0.042)), k = W / n
  return (<>
    <Bx p={[0, H / 2, -0.0105]} s={[W, H, 0.009]} c="#1d1a19" rough={0.95} tex="plain" />
    {Array.from({ length: n }, (_, i) => <B key={i} p={[-W / 2 + (i + 0.5) * k, H / 2, 0.004]} s={[k * 0.62, H, 0.02]} c={color} r={0.002} rough={0.5} tex="wood" />)}
  </>)
}

function Gallery({ color, style }: { color: string; style?: string }) {
  const frame = (x: number, y: number, w: number, h: number, i: number) => (<group key={i}>
    <B p={[x, y, 0]} s={[w, h, 0.025]} c={color} r={0.004} rough={0.5} />
    <Bx p={[x, y, 0.013]} s={[w - 0.04, h - 0.04, 0.003]} c="#f2ede2" rough={0.95} />
    <Picture p={[x, y, 0.0152]} w={(w - 0.04) * 0.74} h={(h - 0.04) * 0.74} map={artMap(i)} plain={{ c: ['#c8795a', '#7d9a86', '#d08a4a', '#8c5b6b', '#c4a24c', '#55606b'][i % 6], r: 0.9 }} />
  </group>)
  if (style === 'mixed') return (<>
    {frame(0, 0.4, 0.46, 0.66, 0)}
    {frame(-0.42, 0.56, 0.3, 0.3, 1)}{frame(-0.42, 0.2, 0.3, 0.3, 2)}
    {frame(0.42, 0.6, 0.26, 0.36, 3)}{frame(0.42, 0.2, 0.32, 0.26, 4)}
  </>)
  return (<>{[0, 1].flatMap((r) => [-0.4, 0, 0.4].map((x, i) => frame(x, 0.2 + r * 0.4, 0.34, 0.34, r * 3 + i)))}</>)
}

function BistroSet({ color, style }: { color: string; style?: string }) {
  const wood = style === 'wood'
  const m = wood ? { c: color } : { c: color, metal: 0.6, rough: 0.35 }
  const chair = (s: number) => (<group key={s} position={[s * 0.5, 0, 0]}>
    {wood ? <B p={[0, 0.45, 0]} s={[0.4, 0.03, 0.4]} c={color} r={0.008} /> : <Cy p={[0, 0.45, 0]} r={0.19} h={0.025} seg={32} {...m} />}
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Bx key={i} p={[x * 0.15, 0.22, z * 0.15]} s={[0.022, 0.45, 0.022]} {...m} />)}
    <group position={[s * 0.17, 0.66, 0]} rotation={[0, 0, s * 0.12]}>
      {wood ? [0.06, -0.06].map((y) => <Bx key={y} p={[0, y, 0]} s={[0.025, 0.08, 0.38]} {...m} />)
        : <Bx p={[0, 0, 0]} s={[0.02, 0.36, 0.36]} {...m} />}
    </group>
  </group>)
  return (<>
    {wood ? <B p={[0, 0.72, 0]} s={[0.6, 0.03, 0.6]} c={color} r={0.01} /> : <Cy p={[0, 0.72, 0]} r={0.3} h={0.02} seg={40} {...m} />}
    <Cy p={[0, 0.36, 0]} r={0.02} h={0.7} seg={10} {...m} />
    {[0, 1, 2].map((i) => <group key={i} rotation={[0, (i * 2 * Math.PI) / 3, 0]}><Bx p={[0.11, 0.02, 0]} s={[0.22, 0.02, 0.03]} {...m} /></group>)}
    {chair(-1)}{chair(1)}
    <Cy p={[0.08, 0.8, 0.05]} r={0.03} h={0.13} c={WHITE} rough={0.3} />
  </>)
}

function FloatingConsole({ color, style }: { color: string; style?: string }) {
  // hangs on the wall (Mounted at = underside); the back is against the wall at -z
  const W = 1.6, H = 0.3, D = 0.35, f = D / 2 + 0.002
  const gap = (x: number) => <Bx key={x} p={[x, H / 2, f]} s={[0.005, H - 0.03, 0.004]} c="#000000" alpha={0.35} rough={1} />
  if (style === 'flap') return (<>
    <B p={[0, H / 2, 0]} s={[W, H, D]} c={color} r={0.008} rough={0.45} />
    <Bx p={[0, H / 2, 0.02]} s={[W / 3 - 0.04, H - 0.05, D - 0.02]} c="#3a3532" rough={0.9} />
    <Bx p={[0.06, 0.08, 0.04]} s={[0.22, 0.05, 0.2]} c="#1b1c1f" rough={0.4} />
    <Cy p={[0.06, 0.1, 0.141]} rot={[X, 0, 0]} r={0.004} h={0.004} c="#3aff7a" glow="#3aff7a" gi={2} />
    {gap(-W / 6)}{gap(W / 6)}
    {[-1, 1].map((sd) => <Bx key={sd} p={[sd * W / 3, H - 0.035, f + 0.004]} s={[0.18, 0.012, 0.008]} c={DARK} metal={0.6} rough={0.35} />)}
  </>)
  if (style === 'slats') return (<>
    <B p={[0, H / 2, -0.01]} s={[W, H, D - 0.02]} c={color} r={0.008} rough={0.45} />
    {Array.from({ length: 38 }, (_, i) => <Bx key={i} p={[-W / 2 + 0.021 + i * 0.042, H / 2, D / 2 - 0.008]} s={[0.026, H - 0.01, 0.016]} c={WOOD} rough={0.55} />)}
    <Bx p={[0, -0.004, -0.02]} s={[W - 0.1, 0.006, D - 0.12]} c="#fff3dc" glow="#ffd9a0" gi={1.6} />
  </>)
  return (<>
    <B p={[0, H / 2, -0.008]} s={[W, H, D - 0.016]} c={color} r={0.005} rough={0.48} />
    <Bx p={[0, H / 2, f - 0.0155]} s={[W - 0.03, H - 0.03, 0.003]} c={GAP} tex="plain" />
    {[-W / 3 + 0.005, 0, W / 3 - 0.005].map((x) => <group key={x}><Front p={[x, H / 2 - 0.006, f - 0.0085]} w={(W - 0.03) / 3} h={H - 0.042} c={color} /></group>)}
    <Bx p={[0, 0.0, -0.06]} s={[W - 0.14, 0.006, 0.03]} c="#ffe9c8" glow="#ffd9a0" gi={1.3} />
  </>)
}

/** GamePro RS100 Black racing simulator cockpit (55×136×108 cm + 20 cm right-side shifter mount = 75×136×108 cm):
 *  tubular steel frame, black reclining bucket seat, angled wheel deck, 3-pedal plate, right-side gearbox mount, and optional monitor stand. Front faces +z. */
function SimCockpit({ color, style }: { color: string; style?: string }) {
  const frame = { c: '#16181c', metal: 0.62, rough: 0.38 }
  const seatBlack = '#191b1f', shell = '#121317', steel = { c: '#b8bdc2', metal: 0.9, rough: 0.24 }
  const withMon = style === 'single' || style === 'triple'
  const monitor = (w: number, h: number) => (<>
    <B p={[0, 0, 0]} s={[w, h, 0.022]} c="#141518" r={0.006} rough={0.35} />
    <Picture p={[0, 0, -0.012]} rot={[0, Math.PI, 0]} w={w - 0.024} h={h - 0.024} map={screenMap('game')} glow={0.55} plain={{ c: '#2a63ff', r: 0.1, e: '#2a63ff', ei: 0.8 }} />
  </>)
  return (<>
    {/* Main 55×136 cm cockpit shifted +0.10 along x so the 20 cm right-side shifter (-x from driver's view) fits inside [-0.375, +0.375] */}
    <group position={[0.1, 0, 0]}>
      {/* Tubular powder-coated steel chassis & rubber leveling feet */}
      {[[-0.21, -0.58], [0.21, -0.58], [-0.21, 0.62], [0.21, 0.62]].map(([x, z], i) => (
        <Cy key={i} p={[x, 0.014, z]} r={0.022} h={0.028} seg={14} c="#111215" rough={0.85} />
      ))}
      {[-0.21, 0.21].map((x) => (
        <Tube key={x} pts={[[x, 0.048, -0.62], [x, 0.048, 0.64]]} r={0.022} seg={14} {...frame} />
      ))}
      {[-0.6, -0.14, 0.28, 0.63].map((z) => (
        <Cy key={z} p={[0, 0.048, z]} rot={[0, 0, X]} r={0.018} h={0.42} seg={14} {...frame} />
      ))}

      {/* Reclining black sports bucket seat (seat width 46 cm, shoulder width 55 cm, height 108 cm) */}
      {[-0.16, 0.16].map((x) => <Bx key={x} p={[x, 0.105, -0.34]} s={[0.024, 0.075, 0.38]} {...frame} />)}
      <B p={[0, 0.17, -0.32]} s={[0.45, 0.075, 0.46]} c={shell} r={0.026} rough={0.4} />
      <B p={[0, 0.205, -0.3]} s={[0.35, 0.07, 0.43]} c={seatBlack} r={0.028} rough={0.88} tex="fabric" />
      {[-1, 1].map((s) => (
        <group key={s}>
          <B p={[s * 0.205, 0.245, -0.3]} rot={[0, 0, s * 0.18]} s={[0.068, 0.115, 0.43]} c={color} r={0.028} rough={0.82} tex="fabric" />
          <Cy p={[s * 0.235, 0.23, -0.5]} rot={[0, 0, X]} r={0.028} h={0.022} seg={16} c="#22252b" rough={0.5} />
        </group>
      ))}
      <group position={[0, 0.54, -0.54]} rotation={[-0.22, 0, 0]}>
        <B p={[0, 0.03, -0.026]} s={[0.45, 0.76, 0.056]} c={shell} r={0.028} rough={0.35} />
        <B p={[0, 0.0, 0.014]} s={[0.32, 0.66, 0.058]} c={seatBlack} r={0.026} rough={0.88} tex="fabric" />
        <B p={[0, 0.34, 0.018]} s={[0.24, 0.16, 0.062]} c={seatBlack} r={0.032} rough={0.85} tex="fabric" />
        <B p={[0, 0.35, 0.048]} s={[0.14, 0.03, 0.008]} c={color} r={0.004} rough={0.6} />
        {[-1, 1].map((s) => (
          <group key={s}>
            <B p={[s * 0.205, -0.03, 0.058]} rot={[0, -s * 0.26, 0]} s={[0.074, 0.54, 0.125]} c={seatBlack} r={0.03} rough={0.88} tex="fabric" />
            <B p={[s * 0.232, 0.17, 0.052]} rot={[0, -s * 0.22, 0]} s={[0.082, 0.22, 0.115]} c={color} r={0.032} rough={0.82} tex="fabric" />
            <Bx p={[s * 0.068, 0.22, 0.044]} s={[0.05, 0.032, 0.016]} c="#0c0d10" />
          </group>
        ))}
      </group>

      {/* Twin angled tubular steel wheel-mount arms & tiltable wheel deck */}
      {[-0.21, 0.21].map((x) => (
        <Tube key={x} pts={[[x, 0.048, 0.12], [x, 0.34, 0.21], [x, 0.62, 0.15]]} r={0.02} seg={14} {...frame} />
      ))}
      <Cy p={[0, 0.62, 0.15]} rot={[0, 0, X]} r={0.018} h={0.44} seg={14} {...frame} />
      <group position={[0, 0.655, 0.13]} rotation={[0.2, 0, 0]}>
        <B p={[0, -0.022, 0]} s={[0.32, 0.012, 0.2]} r={0.003} {...frame} />
        <B p={[0, 0.044, 0.025]} s={[0.15, 0.12, 0.19]} c="#181a1f" r={0.016} metal={0.5} rough={0.35} />
        <Cy p={[0, 0.044, -0.095]} rot={[X, 0, 0]} r={0.024} h={0.07} seg={18} {...steel} />
        <group position={[0, 0.044, -0.14]}>
          <Torus p={[0, 0, 0]} r={0.138} t={0.015} seg={36} c="#1b1c20" rough={0.78} />
          <Bx p={[0, 0.138, 0]} s={[0.02, 0.032, 0.032]} c="#c1272d" rough={0.5} />
          <B p={[0, -0.008, 0.004]} s={[0.13, 0.08, 0.024]} c="#181a1f" r={0.008} metal={0.5} rough={0.35} />
          <Bx p={[0, 0.01, -0.012]} s={[0.25, 0.02, 0.01]} c="#2f333a" metal={0.7} rough={0.3} />
          {[-0.08, 0.08].map((x) => <Bx key={x} p={[x, 0.014, 0.02]} s={[0.042, 0.05, 0.006]} {...steel} />)}
        </group>
      </group>

      {/* Angled steel pedal plate (15°) & 3 racing pedals */}
      <group position={[0, 0.125, 0.47]} rotation={[-0.26, 0, 0]}>
        <B p={[0, 0, 0]} s={[0.4, 0.016, 0.32]} r={0.004} {...frame} />
        {[-0.115, 0, 0.115].map((x, i) => (
          <group key={x} position={[x, 0.008, 0.03]}>
            <Bx p={[0, 0.085, -0.01]} rot={[0.18, 0, 0]} s={[0.014, 0.17, 0.018]} {...steel} />
            <B p={[0, 0.16, -0.02]} rot={[0.18, 0, 0]} s={[i === 1 ? 0.064 : 0.052, 0.105, 0.01]} r={0.004} {...steel} />
            <Cy p={[0, 0.075, 0.045]} rot={[X - 0.3, 0, 0]} r={0.012} h={0.1} seg={12} c="#3c4048" metal={0.6} rough={0.35} />
          </group>
        ))}
      </group>

      {/* Optional front monitor stand (single ultrawide or triple angled screens) */}
      {withMon && (
        <group>
          {[-0.21, 0.21].map((x) => <B key={x} p={[x, 0.5, 0.61]} s={[0.036, 0.86, 0.036]} r={0.004} {...frame} />)}
          <B p={[0, 0.89, 0.61]} s={[0.48, 0.036, 0.036]} r={0.004} {...frame} />
          {style === 'triple' ? (
            <group position={[0, 0.91, 0.57]}>
              {monitor(0.32, 0.22)}
              <group position={[-0.16, 0, 0]} rotation={[0, -0.72, 0]}><group position={[-0.1, 0, 0]}>{monitor(0.2, 0.22)}</group></group>
              <group position={[0.16, 0, 0]} rotation={[0, 0.72, 0]}><group position={[0.1, 0, 0]}>{monitor(0.2, 0.22)}</group></group>
            </group>
          ) : (
            <group position={[0, 0.91, 0.57]}>{monitor(0.54, 0.26)}</group>
          )}
        </group>
      )}
    </group>

    {/* Attached right-side gearbox mount protruding 20 cm to driver's right (x: -0.375..-0.175) */}
    <Tube pts={[[-0.11, 0.048, -0.02], [-0.28, 0.048, -0.02], [-0.28, 0.44, -0.02]]} r={0.016} seg={12} {...frame} />
    <Tube pts={[[-0.11, 0.24, 0.14], [-0.28, 0.44, -0.02]]} r={0.012} seg={10} {...frame} />
    <B p={[-0.275, 0.452, -0.02]} s={[0.19, 0.014, 0.28]} r={0.004} {...frame} />
    {/* H-pattern / sequential gearbox housing, metal gate, boot, stalk & shift knob */}
    <B p={[-0.295, 0.505, -0.01]} s={[0.12, 0.092, 0.16]} c="#181a1f" r={0.01} metal={0.55} rough={0.38} />
    <B p={[-0.295, 0.554, -0.01]} s={[0.095, 0.008, 0.12]} r={0.003} {...steel} />
    {[-0.025, 0, 0.025].map((x) => <Bx key={x} p={[-0.295 + x, 0.5585, -0.01]} s={[0.007, 0.003, 0.075]} c="#111215" />)}
    <Bx p={[-0.295, 0.5585, -0.01]} s={[0.056, 0.003, 0.008]} c="#111215" />
    <Cy p={[-0.295, 0.575, -0.01]} r={0.014} r2={0.028} h={0.036} seg={16} c="#141518" rough={0.85} />
    <Cy p={[-0.295, 0.63, -0.01]} r={0.0065} h={0.11} seg={12} {...steel} />
    <Sp p={[-0.295, 0.695, -0.01]} r={0.024} c="#1a1c21" rough={0.42} />
    <Cy p={[-0.295, 0.716, -0.01]} r={0.014} h={0.005} seg={16} c="#c1272d" rough={0.4} />
  </>)
}

/** Home cinema projector: ceiling mount (with optional projection beam) or upright on a table/shelf. Front lens faces +z. */
function Projector({ color, style, open }: { color: string; style?: string; open?: boolean }) {
  const table = style === 'table', baseOn = style === 'ceilingOn', beam = open ? !baseOn : baseOn
  const bodyY = table ? 0.068 : 0.062
  const mount = { c: '#23252a', metal: 0.7, rough: 0.35 }
  return (<>
    {/* Ceiling mount bracket (reaches y = 0.26 = CEILING at default mountAt 2.44) or rubber feet for table */}
    {table ? (
      [[-0.12, -0.09], [0.12, -0.09], [-0.12, 0.09], [0.12, 0.09]].map(([x, z], i) => (
        <Cy key={i} p={[x, 0.006, z]} r={0.016} h={0.012} seg={14} c="#1b1c1f" rough={0.85} />
      ))
    ) : (<>
      <Cy p={[0, 0.253, 0]} r={0.062} h={0.014} seg={28} {...mount} />
      <Cy p={[0, 0.19, 0]} r={0.013} h={0.115} seg={16} {...mount} />
      <Cy p={[0, 0.132, 0]} r={0.026} h={0.018} seg={18} {...mount} />
      {[[-0.08, -0.06], [0.08, -0.06], [-0.08, 0.06], [0.08, 0.06]].map(([x, z], i) => (
        <Bx key={i} p={[x * 0.5, 0.126, z * 0.5]} rot={[0, Math.atan2(x, z), 0]} s={[0.012, 0.008, 0.12]} {...mount} />
      ))}
    </>)}

    {/* Main projector chassis */}
    <B p={[0, bodyY, 0]} s={[0.33, 0.112, 0.27]} c={color} r={0.022} rough={0.32} tex="plain" />
    <Bx p={[0, bodyY + 0.0565, -0.04]} s={[0.08, 0.004, 0.05]} c={shade(color, 0.88)} rough={0.45} />
    <Cy p={[-0.1, bodyY + 0.0565, 0.08]} r={0.005} h={0.003} seg={12} c="#44d67c" glow="#44d67c" gi={1.6} />

    {/* Side ventilation louvers */}
    {[-1, 1].map((s) => Array.from({ length: 6 }, (_, i) => (
      <Bx key={s + '-' + i} p={[s * 0.1655, bodyY, -0.065 + i * 0.026]} s={[0.004, 0.062, 0.012]} c="#2d3036" rough={0.6} />
    )))}

    {/* Front recessed lens & optical glass */}
    <Cy p={[0.065, bodyY, 0.126]} rot={[X, 0, 0]} r={0.044} h={0.028} seg={28} c="#1a1c20" metal={0.65} rough={0.3} />
    <Torus p={[0.065, bodyY, 0.139]} r={0.039} t={0.005} seg={28} c={METAL} metal={0.85} rough={0.2} />
    <Cy p={[0.065, bodyY, 0.137]} rot={[X, 0, 0]} r={0.031} h={0.008} seg={28} c="#8ec7f0" metal={0.25} rough={0.06} glow="#cfeaff" gi={beam ? 2.2 : 0.45} />
    <Bx p={[-0.085, bodyY - 0.01, 0.136]} s={[0.036, 0.018, 0.004]} c="#18191d" rough={0.3} />

    {/* Optional translucent projection light cone */}
    {beam && (
      <Cy p={[0.065, bodyY - 0.03, 0.51]} rot={[X + 0.08, 0, 0]} r={0.036} r2={0.24} h={0.74} seg={28} open c="#e0f0ff" glow="#d4ecff" gi={0.5} alpha={0.13} />
    )}
  </>)
}

/** Retractable projector screen: mounts on ceiling or wall, and opens (unrolls) or closes (rolls up into cassette). Front faces +z. */
function ProjectorScreen({ color, style, open, projected }: { color: string; style?: string; open?: boolean; projected?: 'tv' | 'game' }) {
  const W = 2.2, H = 1.4
  const isWall = style?.startsWith('wall')
  const baseClosed = !!style?.endsWith('Closed')
  const isClosed = open ? !baseClosed : baseClosed
  const casY = H - 0.048
  const dark = '#151619'
  const bracket = { c: '#2a2c32', metal: 0.7, rough: 0.35 }
  return (<>
    {/* Top motorized cassette housing */}
    <B p={[0, casY, 0]} s={[W, 0.088, 0.092]} c={color} r={0.012} rough={0.35} tex="plain" />
    {[-1, 1].map((s) => <B key={s} p={[s * (W / 2 - 0.008), casY, 0]} s={[0.018, 0.09, 0.094]} c="#222429" r={0.005} rough={0.4} />)}
    <Bx p={[0, casY - 0.044, 0.008]} s={[W - 0.08, 0.004, 0.022]} c={dark} />
    <Cy p={[-W / 2 + 0.055, casY - 0.01, 0.047]} rot={[X, 0, 0]} r={0.006} h={0.004} seg={12} c="#38c97a" glow="#38c97a" gi={1.2} />

    {/* Wall-mount L-brackets (back -z) OR ceiling-mount clips (top +y) */}
    {isWall ? (
      [-0.96, 0.96].map((x) => (
        <group key={x}>
          <Bx p={[x, casY, -0.049]} s={[0.042, 0.096, 0.008]} {...bracket} />
          <Bx p={[x, casY + 0.046, -0.022]} s={[0.042, 0.008, 0.056]} {...bracket} />
        </group>
      ))
    ) : (
      [-0.96, 0.96].map((x) => (
        <group key={x}>
          <Bx p={[x, H - 0.002, 0]} s={[0.06, 0.008, 0.096]} {...bracket} />
          <Bx p={[x, casY + 0.045, 0]} s={[0.042, 0.01, 0.088]} {...bracket} />
        </group>
      ))
    )}

    {/* Screen canvas (unrolled when open, tucked into cassette when closed) */}
    {isClosed ? (
      <group>
        <B p={[0, casY - 0.054, 0.008]} s={[W - 0.08, 0.022, 0.028]} c={color} r={0.008} rough={0.35} />
        <Torus p={[0, casY - 0.074, 0.008]} r={0.012} t={0.0025} seg={16} c={METAL} metal={0.85} rough={0.25} />
      </group>
    ) : (
      <group>
        {/* Black top drop + outer masking border */}
        <Bx p={[0, 1.258, 0.008]} s={[W - 0.08, 0.092, 0.005]} c={dark} rough={0.92} tex="plain" />
        <Bx p={[0, 0.625, 0.006]} s={[W - 0.08, 1.18, 0.006]} c={dark} rough={0.92} tex="plain" />
        {/* Matte white 16:9 projection fabric (or live projected image when a projector is turned ON) */}
        <Bx p={[0, 0.625, 0.0105]} s={[W - 0.18, 1.1, 0.003]} c="#f8f9fb" rough={0.86} glow="#ffffff" gi={0.05} tex="plain" />
        {projected && (
          <Picture p={[0, 0.625, 0.0135]} w={W - 0.19} h={1.09} map={screenMap(projected)} glow={0.9} plain={{ c: '#2a63ff', r: 0.1, e: '#2a63ff', ei: 0.85 }} />
        )}
        {/* Weighted bottom dowel bar + pull ring */}
        <B p={[0, 0.024, 0.008]} s={[W - 0.06, 0.026, 0.028]} c={color} r={0.009} rough={0.35} />
        {[-1, 1].map((s) => <Bx key={s} p={[s * (W / 2 - 0.03), 0.024, 0.008]} s={[0.014, 0.027, 0.03]} c="#222429" />)}
        <Torus p={[0, 0.004, 0.008]} r={0.012} t={0.0025} seg={16} c={METAL} metal={0.85} rough={0.25} />
      </group>
    )}
  </>)
}

/** Ceiling-hung upper wall cabinet (120×38×48 cm default, flush under 270 cm ceiling). Front faces +z. */
function WallCabinet({ color, style, w = 1.2 }: { color: string; style?: string; w?: number }) {
  const W = 1.2, H = 0.48, D = 0.38, f = D / 2
  const n = Math.max(1, Math.min(5, Math.round(w / 0.55))), dw = (W - 0.024) / n
  if (style === 'lift') return (<>
    <B p={[0, H / 2, -0.01]} s={[W, H, D - 0.02]} c={color} r={0.005} rough={0.45} />
    <Bx p={[0, H / 2, f - 0.019]} s={[W - 0.022, H - 0.022, 0.003]} c={GAP} tex="plain" />
    {n <= 2 ? (
      <Front p={[0, H / 2, f]} w={W - 0.016} h={H - 0.016} c={color} />
    ) : (
      [-W / 4, W / 4].map((x) => <Front key={x} p={[x, H / 2, f]} w={W / 2 - 0.012} h={H - 0.016} c={color} />)
    )}
    <Bx p={[0, 0.024, f + 0.004]} s={[0.16, 0.01, 0.008]} c={DARK} metal={0.65} rough={0.35} />
    <Bx p={[0, 0.002, -0.05]} s={[W - 0.12, 0.006, 0.026]} c="#ffe9c8" glow="#ffd9a0" gi={1.3} />
  </>)
  if (style === 'glass') return (<>
    {/* Open carcass + interior shelf behind tinted glass doors */}
    <Bx p={[0, H / 2, -D / 2 + 0.008]} s={[W, H, 0.016]} c={shade(color, 0.88)} rough={0.6} />
    {[-W / 2 + 0.01, W / 2 - 0.01].map((x) => <Bx key={x} p={[x, H / 2, -0.008]} s={[0.02, H, D - 0.016]} c={color} rough={0.5} />)}
    {[0.01, H - 0.01].map((y) => <Bx key={y} p={[0, y, -0.008]} s={[W - 0.04, 0.02, D - 0.016]} c={color} rough={0.5} />)}
    <Bx p={[0, H / 2, -0.02]} s={[W - 0.04, 0.016, D - 0.06]} c={shade(color, 0.92)} rough={0.55} />
    <Bx p={[0, H - 0.022, -0.04]} s={[W - 0.1, 0.005, 0.02]} c="#fff1d8" glow="#ffd9a0" gi={0.9} />
    {Array.from({ length: n }, (_, i) => {
      const cx = -(W - 0.024) / 2 + (i + 0.5) * dw
      return (
        <group key={i} position={[cx, H / 2, f - 0.008]}>
          {[-1, 1].map((s) => <Bx key={'v' + s} p={[s * (dw / 2 - 0.016), 0, 0]} s={[0.022, H - 0.016, 0.018]} c={DARK} metal={0.6} rough={0.35} />)}
          {[-1, 1].map((s) => <Bx key={'h' + s} p={[0, s * (H / 2 - 0.018), 0]} s={[dw - 0.01, 0.022, 0.018]} c={DARK} metal={0.6} rough={0.35} />)}
          <Bx p={[0, 0, 0]} s={[dw - 0.054, H - 0.058, 0.006]} c="#39444c" rough={0.08} metal={0.15} alpha={0.38} />
        </group>
      )
    })}
  </>)
  return (<>
    <B p={[0, H / 2, -0.01]} s={[W, H, D - 0.02]} c={color} r={0.005} rough={0.45} />
    <Bx p={[0, H / 2, f - 0.019]} s={[W - 0.022, H - 0.022, 0.003]} c={GAP} tex="plain" />
    {Array.from({ length: n }, (_, i) => {
      const cx = -(W - 0.024) / 2 + (i + 0.5) * dw
      const hx = cx + (i % 2 === 0 ? dw / 2 - 0.038 : -dw / 2 + 0.038)
      return (
        <group key={i}>
          <Front p={[cx, H / 2, f]} w={dw} h={H - 0.016} c={color} />
          {style === 'handles' && <B p={[n === 1 ? cx + dw / 2 - 0.038 : hx, 0.1, f + 0.007]} s={[0.01, 0.12, 0.014]} c={DARK} r={0.003} metal={0.65} rough={0.35} />}
        </group>
      )
    })}
  </>)
}

/** Stacked washing machine + tumble dryer joined by a dedicated stacking kit (spacer with optional pull-out laundry shelf). 60×60×176 cm. */
function WasherDryer({ color, style, open }: { color: string; style?: string; open?: boolean }) {
  const steel = { c: '#c4c8cc', metal: 0.85, rough: 0.24 }
  const plain = style === 'plain', shelfOpen = open ? style !== 'shelfOpen' : style === 'shelfOpen'
  const kitH = plain ? 0.04 : 0.06, topY = 0.85 + kitH
  const unit = (y0: number, isDryer: boolean) => (
    <group position={[0, y0, 0]}>
      {[[-0.24, -0.23], [0.24, -0.23], [-0.24, 0.23], [0.24, 0.23]].map(([x, z], i) => (
        <Cy key={i} p={[x, 0.008, z]} r={0.018} h={0.016} seg={14} c="#1a1c20" rough={0.85} />
      ))}
      <B p={[0, 0.432, -0.005]} s={[0.6, 0.835, 0.585]} c={color} r={0.016} rough={0.28} />
      <Bx p={[0, 0.718, 0.2885]} s={[0.585, 0.003, 0.002]} c={GAP} />
      {/* Detergent drawer (washer) or condensation tank drawer (dryer) */}
      <B p={[-0.19, 0.782, 0.289]} s={[0.175, 0.086, 0.008]} c={shade(color, 0.96)} r={0.003} rough={0.28} />
      <Bx p={[-0.19, 0.752, 0.294]} s={[0.09, 0.008, 0.004]} c={DARK} />
      {/* Rotary program selector dial */}
      <Cy p={[0.02, 0.782, 0.301]} rot={[X, 0, 0]} r={0.032} r2={0.036} h={0.028} seg={24} {...steel} />
      <Bx p={[0.02, 0.804, 0.316]} s={[0.004, 0.016, 0.002]} c="#333" />
      {/* Digital LED control display */}
      <Bx p={[0.175, 0.782, 0.2885]} s={[0.155, 0.052, 0.003]} c="#10151b" rough={0.12} />
      <Bx p={[0.16, 0.784, 0.2905]} s={[0.062, 0.02, 0.001]} c={isDryer ? '#ffd58a' : '#9fe0ff'} glow={isDryer ? '#ffbe55' : '#9fe0ff'} gi={0.95} />
      {/* Front porthole door (swings open when interacted) */}
      {open && <Cy p={[0, 0.41, 0.285]} rot={[X, 0, 0]} r={0.17} h={0.014} seg={36} c="#14171c" rough={0.5} />}
      <group position={[-0.19, 0.41, 0.291]} rotation={[0, open ? -1.25 : 0, 0]}>
        <group position={[0.19, 0, 0]}>
          <Torus p={[0, 0, 0]} r={isDryer ? 0.195 : 0.185} t={0.026} seg={48} sc={[1, 1, 0.7]} c={isDryer ? '#25282e' : '#c9cdd1'} metal={isDryer ? 0.4 : 0.85} rough={0.22} />
          <Cy p={[0, 0, -0.005]} rot={[X, 0, 0]} r={isDryer ? 0.178 : 0.17} h={0.01} seg={40} c="#1d2126" rough={0.35} />
          <Sp p={[0, 0, -0.021]} r={isDryer ? 0.168 : 0.16} rot={[X, 0, 0]} cap={X} sc={[1, 0.28, 1]} c={isDryer ? '#2a3038' : '#3b4650'} rough={0.04} metal={0.5} />
          <Bx p={[0.205, 0, 0.021]} s={[0.018, 0.072, 0.012]} c={isDryer ? '#353940' : '#e9ebed'} rough={0.3} />
        </group>
      </group>
      {/* Lower filter / heat-exchanger service flap */}
      <Bx p={[-0.19, 0.068, 0.2885]} s={[isDryer ? 0.18 : 0.12, 0.065, 0.003]} c={shade(color, 0.92)} rough={0.3} />
    </group>
  )
  return (<>
    {/* Bottom: Washing machine (0..85 cm) */}
    {unit(0, false)}

    {/* Middle: Dedicated stacking kit / spacer (85..91 cm) */}
    <group position={[0, 0.85, 0]}>
      <Bx p={[0, 0.003, -0.005]} s={[0.59, 0.006, 0.575]} c="#22252a" rough={0.85} />
      <B p={[0, kitH / 2 + 0.002, -0.004]} s={[0.602, kitH - 0.004, 0.59]} c={shade(color, 0.94)} r={0.007} rough={0.36} />
      {/* Raised side & back retaining rails that lock the dryer feet in place */}
      {[-0.296, 0.296].map((x) => <B key={x} p={[x, kitH + 0.008, -0.004]} s={[0.012, 0.022, 0.585]} c={shade(color, 0.9)} r={0.003} rough={0.4} />)}
      <Bx p={[0, kitH + 0.008, -0.293]} s={[0.59, 0.022, 0.012]} c={shade(color, 0.9)} rough={0.4} />
      {!plain && (
        shelfOpen ? (
          <group position={[0, kitH / 2 + 0.002, 0.31]}>
            {/* Pull-out laundry basket shelf extended forward */}
            <B p={[0, 0, 0.12]} s={[0.52, 0.016, 0.3]} c={shade(color, 0.98)} r={0.004} rough={0.35} />
            {[-0.255, 0.255].map((x) => <Bx key={x} p={[x, 0.012, 0.12]} s={[0.012, 0.024, 0.3]} c={shade(color, 0.9)} rough={0.4} />)}
            <B p={[0, 0.006, 0.27]} s={[0.53, 0.036, 0.014]} c={color} r={0.004} rough={0.32} />
            <Bx p={[0, 0.006, 0.278]} s={[0.12, 0.008, 0.006]} c={DARK} metal={0.5} rough={0.35} />
          </group>
        ) : (
          <group>
            {/* Flush recessed pull-out shelf front + grip */}
            <B p={[0, kitH / 2 + 0.002, 0.293]} s={[0.52, kitH - 0.016, 0.012]} c={color} r={0.004} rough={0.32} />
            <Bx p={[0, kitH / 2 + 0.002, 0.3]} s={[0.12, 0.009, 0.004]} c={DARK} metal={0.5} rough={0.35} />
          </group>
        )
      )}
    </group>

    {/* Top: Heat-pump tumble dryer (91..176 cm) */}
    {unit(topY, true)}
  </>)
}

/** Architectural contour LED profile light for ceilings (linear or 4-sided perimeter frame) or walls (horizontal, vertical, frame). */
function ContourLight({ color, style, w = 2.0, d = 0.04, h = 0.04, open }: { color: string; style?: string; w?: number; d?: number; h?: number; open?: boolean }) {
  const lit = !open
  const prof = { c: '#23252a', metal: 0.6, rough: 0.38 }
  const led = lit ? { c: '#ffffff', glow: color, gi: 2.5, rough: 0.25 } : { c: '#cfd4d8', rough: 0.55 }
  const halo = { c: color, glow: color, gi: 1.5, alpha: 0.22, rough: 1 }
  const t = 0.026
  const barX = (len: number, y: number, z: number, down: boolean) => (
    <group position={[0, y, z]}>
      <Bx p={[0, 0, 0]} s={[len, t, t]} {...prof} />
      <Bx p={[0, down ? -t * 0.48 : 0, down ? 0 : t * 0.48]} s={[len - 0.01, down ? 0.006 : t * 0.58, down ? t * 0.58 : 0.006]} {...led} />
      {lit && <Bx p={[0, down ? -t * 1.1 : 0, down ? 0 : t * 1.1]} s={[len, down ? 0.02 : t * 1.5, down ? t * 1.5 : 0.02]} {...halo} />}
    </group>
  )
  const barZ = (len: number, x: number, y: number) => (
    <group position={[x, y, 0]}>
      <Bx p={[0, 0, 0]} s={[t, t, len]} {...prof} />
      <Bx p={[0, -t * 0.48, 0]} s={[t * 0.58, 0.006, len - 0.01]} {...led} />
      {lit && <Bx p={[0, -t * 1.1, 0]} s={[t * 1.5, 0.02, len]} {...halo} />}
    </group>
  )
  const barY = (len: number, x: number, y: number, z: number) => (
    <group position={[x, y, z]}>
      <Bx p={[0, 0, 0]} s={[t, len, t]} {...prof} />
      <Bx p={[0, 0, t * 0.48]} s={[t * 0.58, len - 0.01, 0.006]} {...led} />
      {lit && <Bx p={[0, 0, t * 1.1]} s={[t * 1.5, len, 0.02]} {...halo} />}
    </group>
  )

  if (style === 'ceilFrame') {
    const dd = Math.max(0.25, d), y = h - t / 2
    return (<>
      {barX(w, y, -dd / 2 + t / 2, true)}
      {barX(w, y, dd / 2 - t / 2, true)}
      {barZ(Math.max(0.05, dd - 2 * t), -w / 2 + t / 2, y)}
      {barZ(Math.max(0.05, dd - 2 * t), w / 2 - t / 2, y)}
    </>)
  }
  if (style === 'wallVert') {
    const hh = Math.max(0.3, h)
    return barY(hh, 0, hh / 2, 0)
  }
  if (style === 'wallFrame') {
    const hh = Math.max(0.25, h)
    return (<>
      {barX(w, hh - t / 2, 0, false)}
      {barX(w, t / 2, 0, false)}
      {barY(Math.max(0.05, hh - 2 * t), -w / 2 + t / 2, hh / 2, 0)}
      {barY(Math.max(0.05, hh - 2 * t), w / 2 - t / 2, hh / 2, 0)}
    </>)
  }
  if (style === 'wallLine') return barX(w, h / 2, 0, false)
  return barX(w, h - t / 2, 0, true)
}

/** Model of a newer catalog item, or null when the type is not one of these. */
export function MoreModel({ type, color, style, w, d, h, open, projected }: { type: FType; color: string; style?: string; w?: number; d?: number; h?: number; open?: boolean; projected?: 'tv' | 'game' }) {
  const p = { color, style }
  switch (type) {
    case 'sideTable': return <SideTable {...p} />
    case 'consoleTable': return <ConsoleTable {...p} />
    case 'sideboard': return <Sideboard {...p} />
    case 'bench': return <Bench {...p} />
    case 'beanBag': return <BeanBag {...p} />
    case 'loungeChair': return <LoungeChair {...p} />
    case 'piano': return <Piano {...p} />
    case 'fireplace': return <Fireplace {...p} />
    case 'speaker': return <Speaker {...p} />
    case 'barCart': return <BarCart color={color} />
    case 'trashBin': return <TrashBin {...p} />
    case 'dryer': return <Dryer color={color} open={open} />
    case 'bunkBed': return <BunkBed {...p} />
    case 'crib': return <Crib {...p} />
    case 'dressingTable': return <DressingTable {...p} />
    case 'girlVanity': return <GirlVanity {...p} />
    case 'clothesRack': return <ClothesRack {...p} />
    case 'closetShelves': return <ClosetShelves {...p} />
    case 'closetRail': return <ClosetRail {...p} w={w} />
    case 'closetTop': return <ClosetTop color={color} />
    case 'cubeShelf': return <CubeShelf {...p} w={w} h={h} />
    case 'coatRack': return <CoatRack {...p} />
    case 'laundryBasket': return <LaundryBasket {...p} />
    case 'drawerUnit': return <DrawerUnit {...p} />
    case 'bathCabinet': return <BathCabinet {...p} />
    case 'exerciseBike': return <ExerciseBike {...p} />
    case 'yogaMat': return <YogaMat {...p} />
    case 'toyBox': return <ToyBox {...p} />
    case 'petBed': return <PetBed {...p} />
    case 'catTree': return <CatTree color={color} />
    case 'tableLamp': return <TableLamp {...p} />
    case 'pendantLight': return <PendantLight {...p} />
    case 'wallLamp': return <WallLamp {...p} />
    case 'wallClock': return <WallClock {...p} />
    case 'curtains': return <Curtains {...p} open={open} />
    case 'radiator': return <Radiator {...p} />
    case 'floorMirror': return <FloorMirror {...p} />
    case 'floorVase': return <FloorVase {...p} />
    case 'decor': return <Decor {...p} />
    case 'fan': return <Fan {...p} />
    case 'wallPanel': return <WallPanel color={color} w={w} />
    case 'gallery': return <Gallery {...p} />
    case 'bistroSet': return <BistroSet {...p} />
    case 'floatingConsole': return <FloatingConsole {...p} />
    case 'simCockpit': return <SimCockpit {...p} />
    case 'projector': return <Projector {...p} open={open} />
    case 'projectorScreen': return <ProjectorScreen {...p} open={open} projected={projected} />
    case 'wallCabinet': return <WallCabinet {...p} w={w} />
    case 'washerDryer': return <WasherDryer {...p} open={open} />
    case 'contourLight': return <ContourLight {...p} w={w} d={d} h={h} open={open} />
    default: return null
  }
}
