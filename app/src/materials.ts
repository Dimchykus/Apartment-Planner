import * as THREE from 'three'

// Floor finishes (procedural textures: nothing to download) and wall colours.
export type FloorId = 'parquet' | 'herringbone' | 'laminate' | 'darkwood' | 'tile' | 'tileWarm' | 'marble' | 'concrete' | 'carpet' | 'stone'
export const FLOORS: { id: FloorId; label: string; swatch: string; repeat: number; rough: number }[] = [
  { id: 'parquet', label: 'Oak parquet', swatch: '#b98a58', repeat: 1 / 2.4, rough: 0.5 },
  { id: 'herringbone', label: 'Herringbone', swatch: '#a97c4e', repeat: 1 / 1, rough: 0.5 },
  { id: 'laminate', label: 'Light laminate', swatch: '#d9c3a0', repeat: 1 / 2.4, rough: 0.55 },
  { id: 'darkwood', label: 'Dark walnut', swatch: '#5b3d28', repeat: 1 / 2.4, rough: 0.45 },
  { id: 'tile', label: 'Grey tile', swatch: '#c3c8cd', repeat: 1 / 1.2, rough: 0.35 },
  { id: 'tileWarm', label: 'Warm tile', swatch: '#d8cbb8', repeat: 1 / 1.2, rough: 0.35 },
  { id: 'marble', label: 'White marble', swatch: '#eceae6', repeat: 1 / 1.6, rough: 0.2 },
  { id: 'concrete', label: 'Microcement', swatch: '#a4a6a8', repeat: 1 / 3, rough: 0.8 },
  { id: 'carpet', label: 'Soft carpet', swatch: '#cfc6bb', repeat: 1 / 1.2, rough: 1 },
  { id: 'stone', label: 'Dark stone', swatch: '#6f6a64', repeat: 1 / 1.2, rough: 0.5 },
]
export const floorInfo = (id: string) => FLOORS.find((f) => f.id === id) ?? FLOORS[0]

/** Wall colours offered in the UI. */
export const WALL_COLORS = ['#f1ede6', '#ffffff', '#e8dcc8', '#d9e2d2', '#cfdde8', '#e9d3cf', '#e6d9ee', '#f2e3a8', '#b7c4b0', '#8aa0b5', '#6f7f8f', '#4a4f57']
export const DEFAULT_WALL = '#f1ede6'
export const WALL_TOP = '#484c53'   // the cut through the walls seen from above, like the black walls of a plan
export const CASING = '#b9ac96'     // oak door frames
export const TRIM = '#f8f6f2'       // skirting boards, window and door frames

const rnd = (() => { let s = 1234567; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296) })()

const N = 1024
type Maps = { color: HTMLCanvasElement; bump?: HTMLCanvasElement }
function canvas(n = N) { const c = document.createElement('canvas'); c.width = c.height = n; return { c, g: c.getContext('2d')! } }

/** One board: colour, soft grain along its length, a groove around it. Drawn lying along x. */
function board(g: CanvasRenderingContext2D, b: CanvasRenderingContext2D, l: number, w: number, hue: number, sat: number, light: number, groove: string) {
  g.fillStyle = `hsl(${hue},${sat}%,${light}%)`; g.fillRect(0, 0, l, w)
  g.save(); g.beginPath(); g.rect(0, 0, l, w); g.clip()
  for (let k = 0; k < w / 3; k++) {
    const y = rnd() * w, a = rnd() * 4
    g.strokeStyle = rnd() < 0.7 ? `hsla(${hue - 6},${sat}%,${light * 0.62}%,${0.05 + rnd() * 0.16})` : `hsla(${hue + 4},${sat}%,${Math.min(95, light * 1.2)}%,${0.05 + rnd() * 0.12})`
    g.lineWidth = 0.6 + rnd() * 1.8; g.beginPath(); for (let x = 0; x <= l; x += 24) g.lineTo(x, y + Math.sin(x * 0.011 + a) * a); g.stroke()
  }
  if (rnd() < 0.22) { const x = l * (0.2 + rnd() * 0.6), y = w * (0.3 + rnd() * 0.4); for (let q = 4; q > 0; q--) { g.strokeStyle = `hsla(${hue - 8},${sat}%,${light * 0.5}%,.16)`; g.beginPath(); g.ellipse(x, y, q * 5, q * 1.8, 0, 0, 7); g.stroke() } }
  g.restore()
  g.strokeStyle = groove; g.lineWidth = 1.6; g.strokeRect(0, 0, l, w)
  b.fillStyle = '#fff'; b.fillRect(0, 0, l, w); b.strokeStyle = '#000'; b.lineWidth = 4; b.strokeRect(0, 0, l, w)
}
/** Long boards (the tile covers 2.4 m: 14 rows of 17 cm, boards of 1 to 2 m with their joints staggered). */
function planks(hue: number, sat: number, light: number, spread: number, groove: string, rows = 14): Maps {
  const { c, g } = canvas(), { c: bc, g: b } = canvas(), w = N / rows
  for (let r = 0; r < rows; r++) {
    const off = rnd() * N, cut = N * (0.42 + rnd() * 0.16)
    for (const [x0, l] of [[off, cut], [off + cut, N - cut]]) {
      const h = hue + (rnd() - 0.5) * 5, s = sat + (rnd() - 0.5) * 8, li = light + (rnd() - 0.5) * spread, seed = [h, s, li] as const
      for (const wrap of [0, -N]) { g.save(); b.save(); g.translate(x0 + wrap, r * w); b.translate(x0 + wrap, r * w); board(g, b, l, w, ...seed, groove); g.restore(); b.restore() }
    }
  }
  return { color: c, bump: bc }
}
/** Real herringbone: boards 1 : 5 laid at right angles, the pattern turned by 45 degrees on the floor (see `turn`). */
function herringbone(): Maps {
  const { c, g } = canvas(), { c: bc, g: b } = canvas(), k = 5, w = N / (k * 2), l = w * k
  for (let j = -k * 2; j < k * 4; j++) for (let i = -1; i < 3; i++) {
    const x = j * w + i * 2 * l, y = j * w
    for (const dir of [0, 1]) {
      g.save(); b.save()
      if (dir) { for (const q of [g, b]) { q.translate(x + l + w, y); q.rotate(Math.PI / 2) } } else for (const q of [g, b]) q.translate(x, y)
      board(g, b, l, w, 31 + ((j * 7 + i * 3 + dir * 5 + 70) % 5), 36, 49 + (((j + 40) * 13 + dir * 29) % 11) - 5, 'rgba(60,36,16,.55)')
      g.restore(); b.restore()
    }
  }
  return { color: c, bump: bc }
}
/** Square tiles, n × n per texture, thin joints, each tile a touch different. */
function tiles(hue: number, sat: number, light: number, grout: string, n: number, spread: number, cloud = 0.05, dark = false): Maps {
  const { c, g } = canvas(), { c: bc, g: b } = canvas(), s = N / n, j = Math.max(3, s * 0.011)
  g.fillStyle = grout; g.fillRect(0, 0, N, N); b.fillStyle = '#000'; b.fillRect(0, 0, N, N)
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
    g.save(); g.beginPath(); g.rect(i * s + j / 2, k * s + j / 2, s - j, s - j); g.clip()
    g.fillStyle = `hsl(${hue},${sat}%,${light + (rnd() - 0.5) * spread}%)`; g.fillRect(i * s, k * s, s, s)
    for (let q = 0; q < 26; q++) { const x = i * s + rnd() * s, y = k * s + rnd() * s, r = s * (0.1 + rnd() * 0.3), gr = g.createRadialGradient(x, y, 0, x, y, r); const t = rnd() < 0.5 && !dark ? '60,60,64' : '255,255,255'; gr.addColorStop(0, `rgba(${t},${rnd() * cloud})`); gr.addColorStop(1, `rgba(${t},0)`); g.fillStyle = gr; g.fillRect(i * s, k * s, s, s) }
    g.restore()
    b.fillStyle = '#fff'; b.fillRect(i * s + j / 2, k * s + j / 2, s - j, s - j)
  }
  return { color: c, bump: bc }
}
function marble(): Maps {
  const t = tiles(40, 10, 93, '#cfccc6', 2, 1.5, 0.05), g = t.color.getContext('2d')!, s = N / 2
  for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
    g.save(); g.beginPath(); g.rect(i * s + 3, k * s + 3, s - 6, s - 6); g.clip()
    for (let v = 0; v < 7; v++) {
      let x = i * s + rnd() * s, y = k * s - 20, a = 0.9 + rnd() * 0.9; const w = 0.5 + rnd() * 2.4, o = 0.1 + rnd() * 0.22
      g.beginPath(); g.moveTo(x, y)
      for (let q = 0; q < 40; q++) { a += (rnd() - 0.5) * 0.5; a = Math.max(0.3, Math.min(2.6, a)); x += Math.cos(a) * 18; y += Math.sin(a) * 18; g.lineTo(x, y) }
      g.strokeStyle = `rgba(120,118,124,${o * 0.35})`; g.lineWidth = w * 5; g.stroke(); g.strokeStyle = `rgba(110,106,108,${o})`; g.lineWidth = w; g.stroke()
    }
    g.restore()
  }
  return t
}
function cloudy(base: [number, number, number], amp: number, speck: number, size: number): Maps {
  const { c, g } = canvas()
  g.fillStyle = `rgb(${base.join(',')})`; g.fillRect(0, 0, N, N)
  if (speck < 12000) for (let q = 0; q < 70; q++) for (const [ox, oy] of [[0, 0], [N, 0], [0, N], [N, N]]) { const x = ((q * 379) % N) - ox + 200, y = ((q * 613) % N) - oy + 200, r = 120 + ((q * 97) % 220), gr = g.createRadialGradient(x, y, 0, x, y, r), t = q % 2 ? '255,255,255' : '70,70,74'; gr.addColorStop(0, `rgba(${t},.05)`); gr.addColorStop(1, `rgba(${t},0)`); g.fillStyle = gr; g.fillRect(0, 0, N, N) }
  for (let i = 0; i < speck; i++) { const v = (rnd() - 0.5) * amp; g.fillStyle = `rgb(${base.map((b) => Math.max(0, Math.min(255, b + v))).join(',')})`; g.fillRect(rnd() * N, rnd() * N, size, size) }
  return { color: c, bump: speck > 12000 ? c : undefined }
}

const cache = new Map<string, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture | null }>()
/** Colour and relief (joints between boards and tiles) of a floor. */
export function floorTextures(id: FloorId) {
  const hit = cache.get(id)
  if (hit) return hit
  const src = {
    parquet: () => planks(32, 29, 59, 8, 'rgba(74,50,28,.55)'),
    herringbone,
    laminate: () => planks(35, 30, 74, 6, 'rgba(120,92,62,.5)', 12),
    darkwood: () => planks(23, 34, 25, 7, 'rgba(12,6,2,.75)'),
    tile: () => tiles(210, 5, 78, '#a3a7aa', 2, 3),
    tileWarm: () => tiles(36, 24, 80, '#b5a998', 2, 3),
    marble,
    concrete: () => cloudy([172, 173, 173], 10, 9000, 3),
    carpet: () => cloudy([206, 198, 187], 46, 60000, 3),
    stone: () => tiles(30, 5, 41, '#2f2d2b', 2, 6, 0.06, true),
  }[id]()
  const make = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c), r = floorInfo(id).repeat
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 12
    t.repeat.set(r, r)
    if (id === 'herringbone') t.rotation = Math.PI / 4
    return t
  }
  const out = { map: make(src.color, true), bump: src.bump ? make(src.bump, false) : null }
  cache.set(id, out)
  return out
}

/** Floor of a room when the user has not chosen one (from the room's own type). */
export const defaultFloor = (f: 'parquet' | 'tile' | 'loggia'): FloorId => (f === 'tile' ? 'tile' : f === 'loggia' ? 'stone' : 'parquet')

/** What a wall is covered with. `tint` is its colour when the user has not picked one; `size` = metres the picture covers. */
export type WallFinish = 'plaster' | 'brick' | 'tile' | 'smooth'
export const WALL_FINISHES: { id: WallFinish; label: string; swatch: string; tint: string; rough: number; size: [number, number] }[] = [
  { id: 'plaster', label: 'Textured plaster', swatch: '#ece8e1', tint: DEFAULT_WALL, rough: 0.94, size: [1.6, 1.6] },
  { id: 'smooth', label: 'Smooth paint', swatch: '#f6f4ef', tint: DEFAULT_WALL, rough: 0.9, size: [1, 1] },
  { id: 'brick', label: 'Brick', swatch: '#c68e72', tint: '#ffffff', rough: 0.9, size: [2, 1.5] },
  { id: 'tile', label: 'Large tiles', swatch: '#dccdbd', tint: '#eadfd2', rough: 0.3, size: [1.2, 1.2] },
]
export const wallFinish = (id?: string) => WALL_FINISHES.find((f) => f.id === id) ?? WALL_FINISHES[0]

/** Long thin facing bricks in running bond, every brick a slightly different red. 22 rows of 7 cm, bricks of 28 cm. */
function bricks(): Maps {
  const { c, g } = canvas(), { c: bc, g: b } = canvas(), rows = 22, n = 7, h = N / rows, w = N / n, j = 6
  g.fillStyle = '#cbb9a8'; g.fillRect(0, 0, N, N); b.fillStyle = '#222'; b.fillRect(0, 0, N, N)
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const off = ((r % 2) * 0.5 + (r % 4 > 1 ? 0.17 : 0)) * w, x = i * w + off, hue = 17 + rnd() * 5, sat = 33 + rnd() * 6, li = 61 + rnd() * 7 - (rnd() < 0.1 ? 5 : 0)
    for (const wrap of [0, -N]) {
      g.fillStyle = `hsl(${hue},${sat}%,${li}%)`; g.fillRect(x + wrap + j / 2, r * h + j / 2, w - j, h - j)
      b.fillStyle = '#e8e8e8'; b.fillRect(x + wrap + j / 2, r * h + j / 2, w - j, h - j)
    }
  }
  for (let k = 0; k < 26000; k++) { const x = rnd() * N, y = rnd() * N, d = rnd() < 0.5; g.fillStyle = `rgba(${d ? '70,35,20' : '255,225,200'},${rnd() * 0.1})`; g.fillRect(x, y, 2 + rnd() * 6, 1.5); if (k % 3 === 0) { b.fillStyle = `rgba(0,0,0,${rnd() * 0.25})`; b.fillRect(x, y, 2 + rnd() * 4, 1.5) } }
  return { color: c, bump: bc }
}
/** Roughcast: only relief, the colour stays plain. */
function roughcast(): HTMLCanvasElement {
  const { c, g } = canvas()
  g.fillStyle = '#808080'; g.fillRect(0, 0, N, N)
  for (let k = 0; k < 15000; k++) { const v = rnd() < 0.5 ? 255 : 0, x = rnd() * N, y = rnd() * N; g.fillStyle = `rgba(${v},${v},${v},${0.04 + rnd() * 0.13})`; g.beginPath(); g.ellipse(x, y, 3 + rnd() * 9, 1.2 + rnd() * 2.4, (rnd() - 0.5) * 0.7, 0, 7); g.fill() }
  return c
}
const wallCache = new Map<WallFinish, { map: THREE.CanvasTexture | null; bump: THREE.CanvasTexture | null }>()
export function wallTextures(id: WallFinish) {
  const hit = wallCache.get(id)
  if (hit) return hit
  const [sx, sy] = wallFinish(id).size
  const make = (c: HTMLCanvasElement | undefined, srgb: boolean) => {
    if (!c) return null
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / sx, 1 / sy); t.anisotropy = 8
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const src: Partial<Maps> = id === 'brick' ? bricks() : id === 'tile' ? tiles(30, 6, 96, '#b9b2a8', 2, 2.5, 0.05) : id === 'plaster' ? { bump: roughcast() } : {}
  const out = { map: make(src.color, true), bump: make(src.bump, false) }
  wallCache.set(id, out)
  return out
}
