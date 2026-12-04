import { useContext } from 'react'
import * as THREE from 'three'
import { B, FurnOpacity } from './Models'
import type { FType } from './catalog'

/** Parametric models of the newer catalog items. Same rules as Models.tsx: drawn at the catalog's default size,
 *  origin on the floor at the centre, front facing +z; Editor stretches them to the item's size. */

type V3 = [number, number, number]
type MatP = { c: string; rough?: number; metal?: number; glow?: string; gi?: number; side?: boolean; alpha?: number }

function Mat({ c, rough = 0.6, metal = 0, glow, gi = 0.6, side, alpha = 1 }: MatP) {
  const op = useContext(FurnOpacity) * alpha
  return <meshStandardMaterial color={c} roughness={rough} metalness={metal} emissive={glow ?? '#000000'} emissiveIntensity={glow ? gi : 0}
    side={side ? THREE.DoubleSide : THREE.FrontSide} transparent={op < 0.99} opacity={op} depthWrite={op >= 0.99} />
}
/** plain box (cheaper than the rounded B for small parts) */
const Bx = ({ p, s, rot, ...m }: { p: V3; s: V3; rot?: V3 } & MatP) => <mesh position={p} rotation={rot} castShadow receiveShadow><boxGeometry args={s} /><Mat {...m} /></mesh>
const Cy = ({ p, r, r2, h, seg = 24, rot, open, sc, ...m }: { p: V3; r: number; r2?: number; h: number; seg?: number; rot?: V3; open?: boolean; sc?: V3 } & MatP) => (
  <mesh position={p} rotation={rot} scale={sc} castShadow receiveShadow><cylinderGeometry args={[r, r2 ?? r, h, seg, 1, open]} /><Mat {...m} side={m.side ?? open} /></mesh>
)
const Sp = ({ p, r, sc, rot, cap, ...m }: { p: V3; r: number; sc?: V3; rot?: V3; cap?: number } & MatP) => (
  <mesh position={p} scale={sc} rotation={rot} castShadow><sphereGeometry args={[r, 24, 16, 0, Math.PI * 2, 0, cap ?? Math.PI]} /><Mat {...m} side={m.side ?? !!cap} /></mesh>
)
const lathe = (pts: number[][], seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg)

const X = Math.PI / 2 // rot [X,0,0]: a cylinder lying along z · rot [0,0,X]: along x
const DARK = '#2b2b2e', METAL = '#9a9ea2', WOOD = '#8a6a45', WHITE = '#f4f2ee', GOLD = '#c9a24a'
const MIRROR: MatP = { c: '#cfdde6', rough: 0.08, metal: 0.35 } // not fully metallic: without an environment map a perfect mirror renders black
const GLASS: MatP = { c: '#bcd4dc', rough: 0.05, alpha: 0.45 }
const WARM = '#ffd9a0'
const TOYS = ['#e8a33d', '#5aa0d8', '#7ac07a', '#e57a8f', '#f2d24b', '#9a86d6']
const ART = ['#3f6f8f', '#e08a3c', '#5c7f5a', '#c9b79c', '#b5525c', '#d8c27a']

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

function Sideboard({ color, style }: { color: string; style?: string }) {
  const gap = (p: V3, s: V3) => <Bx p={p} s={s} c="#000000" rough={1} alpha={0.35} />
  if (style === 'mid') return (<>
    <B p={[0, 0.5, 0]} s={[1.6, 0.6, 0.45]} c={color} r={0.012} rough={0.5} />
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => <Cy key={i} p={[x * 0.72, 0.1, z * 0.17]} rot={[-z * 0.1, 0, x * 0.1]} r={0.02} r2={0.013} h={0.22} c={WOOD} />)}
    {Array.from({ length: 19 }, (_, i) => <Bx key={i} p={[-0.36 + i * 0.04, 0.5, 0.228]} s={[0.022, 0.54, 0.012]} c={WOOD} rough={0.55} />)}
    {[-0.6, 0.6].map((x) => <Bx key={x} p={[x * 1.0, 0.5, 0.228]} s={[0.36, 0.54, 0.006]} c={color} rough={0.5} />)}
  </>)
  const drawers = style === 'drawers'
  return (<>
    <Bx p={[0, 0.05, 0]} s={[1.54, 0.1, 0.4]} c={DARK} />
    <B p={[0, 0.45, 0]} s={[1.6, 0.7, 0.45]} c={color} r={0.01} rough={0.5} />
    {drawers ? (<>
      {gap([0, 0.45, 0.227], [0.006, 0.66, 0.004])}
      {[0.33, 0.57].map((y) => gap([0, y, 0.227], [1.56, 0.006, 0.004]))}
      {[-0.4, 0.4].flatMap((x) => [0.69, 0.45, 0.21].map((y) => <Bx key={x + '' + y} p={[x, y + 0.06, 0.235]} s={[0.3, 0.014, 0.014]} c={DARK} metal={0.6} rough={0.35} />))}
    </>) : (<>
      {[-0.4, 0, 0.4].map((x) => gap([x, 0.45, 0.227], [0.006, 0.66, 0.004]))}
      {[-0.6, -0.2, 0.2, 0.6].map((x, i) => <Bx key={x} p={[x + (i % 2 ? -0.16 : 0.16), 0.55, 0.235]} s={[0.014, 0.18, 0.014]} c={DARK} metal={0.6} rough={0.35} />)}
    </>)}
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
    {[-0.48, -0.32, 0.08, 0.3].map((x, i) => <B key={x} p={[x, 0.09, 0.07]} s={[0.1, 0.08, 0.24]} c={['#5c4033', '#2b2b2e', '#8a8f96', '#7a3b2e'][i]} r={0.03} />)}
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
    <B p={[0, 0.17, 0.08]} s={[0.8, 0.34, 0.64]} c={color} r={0.15} rough={0.95} />
    <group position={[0, 0.42, -0.26]} rotation={[-0.25, 0, 0]}><B p={[0, 0, 0]} s={[0.78, 0.62, 0.24]} c={color} r={0.11} rough={0.95} /></group>
  </>)
  return (<>
    <Sp p={[0, 0.26, 0.02]} r={0.4} sc={[1, 0.65, 0.95]} c={color} rough={0.95} />
    <Sp p={[0, 0.48, -0.12]} r={0.27} sc={[1.1, 0.95, 0.8]} c={color} rough={0.95} />
  </>)
}

function LoungeChair({ color, style }: { color: string; style?: string }) {
  if (style === 'recliner') return (<>
    <B p={[0, 0.24, 0.02]} s={[0.8, 0.4, 0.8]} c={color} r={0.06} rough={0.9} />
    {[-1, 1].map((x) => <B key={x} p={[x * 0.32, 0.5, 0.02]} s={[0.16, 0.22, 0.78]} c={color} r={0.07} rough={0.9} />)}
    <group position={[0, 0.62, -0.28]} rotation={[-0.18, 0, 0]}><B p={[0, 0, 0]} s={[0.5, 0.5, 0.2]} c={color} r={0.08} rough={0.9} /></group>
    <B p={[0, 0.47, 0.1]} s={[0.48, 0.12, 0.6]} c={color} r={0.05} rough={0.9} />
  </>)
  return (<>
    {[-1, 1].map((x) => (
      <group key={x}>
        <Bx p={[x * 0.36, 0.56, 0]} s={[0.05, 0.035, 0.78]} c={WOOD} rough={0.5} />
        <Bx p={[x * 0.36, 0.28, 0.33]} s={[0.045, 0.56, 0.045]} c={WOOD} />
        <group position={[x * 0.36, 0.42, -0.3]} rotation={[-0.3, 0, 0]}><Bx p={[0, 0, 0]} s={[0.045, 0.86, 0.045]} c={WOOD} /></group>
        <Bx p={[x * 0.36, 0.2, 0]} s={[0.04, 0.04, 0.7]} c={WOOD} />
      </group>
    ))}
    <B p={[0, 0.35, 0.06]} s={[0.66, 0.12, 0.62]} c={color} r={0.04} rough={0.95} />
    <group position={[0, 0.62, -0.25]} rotation={[-0.3, 0, 0]}><B p={[0, 0, 0]} s={[0.64, 0.52, 0.11]} c={color} r={0.04} rough={0.95} /></group>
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
    <Flames p={[0, 0.06, -0.03]} />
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
    <Bx p={[0, 0.01, 0]} s={[0.29, 0.02, 0.34]} c={DARK} metal={0.5} rough={0.4} />
    <B p={[0, 0.51, 0]} s={[0.25, 0.98, 0.3]} c={color} r={0.012} rough={0.4} />
    {driver(0.88, 0.025, 0.151)}{driver(0.7, 0.075, 0.151)}{driver(0.5, 0.075, 0.151)}{driver(0.3, 0.075, 0.151)}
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
    <Bx p={[0, 0.03, 0.18]} s={[0.12, 0.02, 0.04]} c={DARK} />
  </>)
  return (<>
    <Cy p={[0, 0.31, 0]} r={0.17} h={0.6} seg={36} c={color} metal={0.7} rough={0.3} />
    <Cy p={[0, 0.625, 0]} r={0.172} r2={0.175} h={0.03} seg={36} c={color} metal={0.7} rough={0.25} />
    <Cy p={[0, 0.006, 0]} r={0.165} h={0.012} seg={36} c={DARK} />
    <Bx p={[0, 0.03, 0.18]} s={[0.09, 0.02, 0.05]} c={DARK} />
  </>)
}

function Dryer({ color }: { color: string }) {
  return (<>
    <B p={[0, 0.425, 0]} s={[0.6, 0.85, 0.6]} c={color} r={0.02} rough={0.3} />
    <Bx p={[0, 0.78, 0.295]} s={[0.56, 0.1, 0.02]} c="#dfe3e6" rough={0.3} />
    <Cy p={[0.18, 0.78, 0.31]} rot={[X, 0, 0]} r={0.03} h={0.02} c={METAL} metal={0.7} rough={0.3} />
    <Bx p={[-0.12, 0.78, 0.306]} s={[0.16, 0.04, 0.005]} c="#1a2a3a" glow="#4aa3ff" gi={0.4} />
    <Cy p={[0, 0.4, 0.305]} rot={[X, 0, 0]} r={0.2} h={0.025} seg={40} c="#c7ccd1" metal={0.5} rough={0.3} />
    <Cy p={[0, 0.4, 0.315]} rot={[X, 0, 0]} r={0.15} h={0.01} seg={40} c="#2b3138" rough={0.1} />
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
    {[-0.4, -0.2, 0.25].map((x, i) => <B key={x} p={[x, 0.2, 0.05]} s={[0.1, 0.08, 0.26]} c={['#2b2b2e', '#e9e5de', '#7a3b2e'][i]} r={0.03} />)}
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
      if (tops[row] - y < 0.25) return [-0.3, -0.14, 0.1, 0.26].map((x, i) => <B key={row + '-' + i} p={[x, y + 0.055, 0.02]} s={[0.1, 0.085, 0.28]} c={['#2b2b2e', '#e9e5de', '#7a3b2e', '#b38a6a'][(i + row) % 4]} r={0.035} rough={0.8} />)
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
    <B p={[0, -0.14, 0]} s={[t, 0.11, 0.42]} c={c} r={0.03} rough={0.95} />
    <B p={[0, -0.12 - len / 2, 0]} s={[t * 0.9, len, coat ? 0.36 : 0.34]} c={c} r={0.025} rough={0.95} />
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
      ? [-0.3, -0.18, 0.12, 0.24].map((x, i) => <B key={x} p={[x, 0.145, 0.05]} s={[0.09, 0.09, 0.28]} c={i < 2 ? '#2b2b2e' : '#7a3b2e'} r={0.035} rough={0.8} />)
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
    {[-0.1, 0.1].map((x) => <B key={x} p={[x, 0.2, 0.03]} s={[0.1, 0.08, 0.26]} c={x < 0 ? '#2b2b2e' : '#7a3b2e'} r={0.03} />)}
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

function Curtains({ color, style }: { color: string; style?: string }) {
  const W = 1.6, rodY = 2.44
  const rod = (<>
    <Cy p={[0, rodY, 0.02]} rot={[0, 0, X]} r={0.012} h={W} seg={12} c={DARK} metal={0.6} rough={0.35} />
    {[-1, 1].map((x) => <Sp key={x} p={[x * W / 2, rodY, 0.02]} r={0.025} c={DARK} metal={0.6} rough={0.35} />)}
  </>)
  const folds = (x0: number, x1: number, n: number) => Array.from({ length: n }, (_, i) => (
    <Cy key={x0 + '-' + i} p={[x0 + ((x1 - x0) * (i + 0.5)) / n, (rodY - 0.03) / 2 + 0.01, (i % 2) * 0.02]} r={((x1 - x0) / n) * 0.62} h={rodY - 0.03} seg={10} c={color} rough={0.95} />
  ))
  if (style === 'blind') return (<>
    <Bx p={[0, rodY, 0]} s={[W, 0.06, 0.06]} c={WHITE} />
    <Bx p={[0, 1.95, 0.0]} s={[W - 0.06, 0.92, 0.015]} c={color} rough={0.95} />
    {[0, 1, 2, 3].map((i) => <B key={i} p={[0, 2.3 - i * 0.07, 0.02]} s={[W - 0.06, 0.07, 0.04]} c={color} r={0.02} rough={0.95} />)}
    <Bx p={[0, 1.49, 0.01]} s={[W - 0.06, 0.02, 0.02]} c={color} rough={0.9} />
  </>)
  if (style === 'closed') return (<>{rod}{folds(-W / 2 + 0.02, W / 2 - 0.02, 26)}</>)
  return (<>
    {rod}
    {folds(-W / 2 + 0.02, -W / 2 + 0.36, 6)}
    {folds(W / 2 - 0.36, W / 2 - 0.02, 6)}
    <Bx p={[0, (rodY - 0.03) / 2 + 0.01, -0.03]} s={[W - 0.7, rodY - 0.03, 0.004]} c="#f6f3ec" rough={0.9} alpha={0.55} />
  </>)
}

function Radiator({ color, style }: { color: string; style?: string }) {
  if (style === 'column') return (<>
    {Array.from({ length: 16 }, (_, i) => <B key={i} p={[-0.375 + i * 0.05, 0.3, 0]} s={[0.04, 0.6, 0.07]} c={color} r={0.015} rough={0.35} />)}
    <Cy p={[0.41, 0.05, 0.02]} rot={[0, 0, X]} r={0.012} h={0.04} c={METAL} metal={0.8} rough={0.3} />
  </>)
  return (<>
    <B p={[0, 0.3, 0]} s={[0.8, 0.6, 0.07]} c={color} r={0.01} rough={0.35} />
    {Array.from({ length: 15 }, (_, i) => <Bx key={i} p={[-0.35 + i * 0.05, 0.3, 0.036]} s={[0.012, 0.56, 0.004]} c="#e1e3e6" rough={0.4} />)}
    <Bx p={[0, 0.6, 0]} s={[0.78, 0.008, 0.06]} c="#9aa0a6" />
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
        {[0.4, 0.6, 0.8, 0.95].map((t) => <Sp key={t} p={[0.02, len * t, 0]} r={0.025} sc={[1.4, 0.5, 1]} c="#6f8f5a" rough={0.9} />)}
      </group>
    ))}
    {style === 'pampas' && [[-0.22, 0.2], [0.15, 1.4], [0.02, 2.6], [0.28, 3.6], [-0.1, 4.8]].map(([tilt, yaw], i) => (
      <group key={i} position={[0, 0.58, 0]} rotation={[0, yaw, tilt]}>
        <Cy p={[0, 0.12, 0]} r={0.003} h={0.24} seg={4} c="#b9a27a" />
        <Sp p={[0, 0.3, 0]} r={0.05} sc={[0.7, 2.2, 0.7]} c="#e8dcc0" rough={1} />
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

function Gallery({ color, style }: { color: string; style?: string }) {
  const frame = (x: number, y: number, w: number, h: number, i: number) => (<group key={i}>
    <B p={[x, y, 0]} s={[w, h, 0.025]} c={color} r={0.004} rough={0.5} />
    <Bx p={[x, y, 0.013]} s={[w - 0.04, h - 0.04, 0.003]} c="#f2ede2" rough={0.95} />
    <Bx p={[x, y, 0.015]} s={[(w - 0.04) * 0.65, (h - 0.04) * 0.65, 0.003]} c={ART[i % ART.length]} rough={0.9} />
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
    <B p={[0, H / 2, 0]} s={[W, H, D]} c={color} r={0.008} rough={0.45} />
    {gap(-W / 6)}{gap(W / 6)}
    {[-W / 3, 0, W / 3].map((x) => <Bx key={x} p={[x, H - 0.035, f + 0.004]} s={[0.2, 0.012, 0.008]} c={DARK} metal={0.6} rough={0.35} />)}
  </>)
}

/** Model of a newer catalog item, or null when the type is not one of these. */
export function MoreModel({ type, color, style, w, h }: { type: FType; color: string; style?: string; w?: number; h?: number }) {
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
    case 'dryer': return <Dryer color={color} />
    case 'bunkBed': return <BunkBed {...p} />
    case 'crib': return <Crib {...p} />
    case 'dressingTable': return <DressingTable {...p} />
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
    case 'curtains': return <Curtains {...p} />
    case 'radiator': return <Radiator {...p} />
    case 'floorMirror': return <FloorMirror {...p} />
    case 'floorVase': return <FloorVase {...p} />
    case 'decor': return <Decor {...p} />
    case 'fan': return <Fan {...p} />
    case 'gallery': return <Gallery {...p} />
    case 'bistroSet': return <BistroSet {...p} />
    case 'floatingConsole': return <FloatingConsole {...p} />
    default: return null
  }
}
