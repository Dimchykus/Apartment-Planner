// Small procedural pictures: wood grain and cloth weave (grey, tinted by the item's colour), screens and wall art.
import * as THREE from 'three'
import { rng } from './geo'

const canvas = (w: number, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, g: c.getContext('2d')! } }
const store = new Map<string, THREE.CanvasTexture>()
function tex(key: string, make: () => HTMLCanvasElement, srgb = true, repeat = true) {
  let t = store.get(key)
  if (!t) {
    t = new THREE.CanvasTexture(make())
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    store.set(key, t)
  }
  return t
}

/** Grain runs along v. Near white, so that it only modulates the colour below it. */
export const woodMap = () => tex('wood', () => {
  const { c, g } = canvas(512), r = rng(11)
  g.fillStyle = '#f3efea'; g.fillRect(0, 0, 512, 512)
  for (let k = 0; k < 16; k++) { const x = r() * 512, w = 20 + r() * 70; const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, 'rgba(120,85,55,0)'); gr.addColorStop(0.5, `rgba(120,85,55,${0.05 + r() * 0.1})`); gr.addColorStop(1, 'rgba(120,85,55,0)'); g.fillStyle = gr; g.fillRect(x, 0, w, 512) }
  for (let k = 0; k < 210; k++) {
    const x0 = r() * 512, a = 2 + r() * 5, ph = r() * 6.3, f = Math.PI * 2 / 512
    g.strokeStyle = `rgba(95,62,36,${0.04 + r() * 0.17})`; g.lineWidth = 0.5 + r() * 1.3; g.beginPath()
    for (let y = 0; y <= 512; y += 16) g.lineTo(x0 + Math.sin(y * f + ph) * a + Math.sin(y * f * 3 + ph * 2) * a * 0.25, y)
    g.stroke()
  }
  return c
})

const weave = (bump: boolean) => {
  const { c, g } = canvas(256), r = rng(3), n = 32, s = 256 / n
  g.fillStyle = bump ? '#555' : '#e9e7e4'; g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const over = (i + j) % 2 === 0, v = bump ? 150 + r() * 105 : 225 + r() * 30
    g.fillStyle = `rgb(${v},${v},${v})`
    if (over) g.fillRect(i * s + 0.5, j * s + 1.5, s - 1, s - 3); else g.fillRect(i * s + 1.5, j * s + 0.5, s - 3, s - 1)
  }
  return c
}
export const fabricMap = () => tex('fab', () => weave(false))
export const fabricBump = () => tex('fabB', () => weave(true), false)

/** Light marble with grey and beige veins. */
export const marbleMap = () => tex('marble', () => {
  const { c, g } = canvas(1024), r = rng(77), N = 1024
  g.fillStyle = '#f1efec'; g.fillRect(0, 0, N, N)
  for (let k = 0; k < 40; k++) { const x = r() * N, y = r() * N, R = 80 + r() * 220, gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, `rgba(${r() < 0.5 ? '188,178,164' : '176,178,184'},${0.05 + r() * 0.1})`); gr.addColorStop(1, 'rgba(180,180,180,0)'); g.fillStyle = gr; g.fillRect(0, 0, N, N) }
  for (let v = 0; v < 26; v++) {
    let x = r() * N, y = r() * N, a = 0.5 + r() * 0.9; const w = 0.6 + r() * 3, warm = r() < 0.4, pts: [number, number][] = []
    for (let q = 0; q < 50; q++) { a += (r() - 0.5) * 0.7; a = Math.max(0, Math.min(1.7, a)); x += Math.cos(a) * 15; y += Math.sin(a) * 15; pts.push([x, y]) }
    for (const [lw, al] of [[w * 7, 0.05], [w * 2.4, 0.1], [w, 0.3]]) { g.strokeStyle = `rgba(${warm ? '150,128,104' : '128,128,134'},${al})`; g.lineWidth = lw; for (const ox of [0, -N]) for (const oy of [0, -N]) { g.beginPath(); pts.forEach(([px, py]) => g.lineTo(px + ox, py + oy)); g.stroke() } }
  }
  return c
})

const land = (g: CanvasRenderingContext2D, w: number, h: number, sky: string[], hills: string[], seed: number, sun?: string) => {
  const r = rng(seed), gr = g.createLinearGradient(0, 0, 0, h); sky.forEach((s, i) => gr.addColorStop(i / (sky.length - 1), s)); g.fillStyle = gr; g.fillRect(0, 0, w, h)
  if (sun) { g.fillStyle = sun; g.beginPath(); g.arc(w * 0.68, h * 0.36, h * 0.1, 0, 7); g.fill() }
  hills.forEach((c, k) => {
    const y0 = h * (0.5 + (k * 0.46) / hills.length), a = h * (0.12 - k * 0.015), p = r() * 6, q = r() * 6
    g.fillStyle = c; g.beginPath(); g.moveTo(0, h)
    for (let x = 0; x <= w; x += 4) g.lineTo(x, y0 + Math.sin((x / w) * 5 + p) * a * 0.6 + Math.sin((x / w) * 13 + q) * a * 0.3 + Math.sin((x / w) * 31 + p) * a * 0.1)
    g.lineTo(w, h); g.fill()
  })
}
export type ScreenId = 'tv' | 'desk' | 'game'
export const screenMap = (id: ScreenId) => tex('scr' + id, () => {
  const { c, g } = canvas(640, 360)
  if (id === 'tv') land(g, 640, 360, ['#20344c', '#50708a', '#d9a77c', '#f0cfa0'], ['#7c7f8e', '#525c70', '#343f52', '#1d2634'], 4, '#ffe9c4')
  if (id === 'game') land(g, 640, 360, ['#120b35', '#4b1f7d', '#c2407f', '#ff9a62'], ['#50277a', '#321a5c', '#1c1140', '#0d0824'], 9, '#ffd98a')
  if (id === 'desk') {
    land(g, 640, 360, ['#b9d3e6', '#dfeaf0', '#f3ece0'], ['#a9bfc9', '#7f9eac', '#587c8c'], 6)
    g.fillStyle = '#f9fafb'; g.fillRect(56, 44, 330, 230); g.fillStyle = '#e6e9ee'; g.fillRect(56, 44, 330, 24)
    for (const [i, k] of ['#ee6a5f', '#f5bd4f', '#61c454'].entries()) { g.fillStyle = k; g.beginPath(); g.arc(72 + i * 16, 56, 4.5, 0, 7); g.fill() }
    const r = rng(8); for (let y = 88; y < 262; y += 13) { let x = 74 + (y % 3) * 10; while (x < 340 && r() > 0.12) { const w = 14 + r() * 60; g.fillStyle = ['#8aa0b8', '#c98aa6', '#7fb295', '#b9c2cc'][Math.floor(r() * 4)]; g.fillRect(x, y, Math.min(w, 372 - x), 5); x += w + 8 } }
    g.fillStyle = 'rgba(40,48,60,.55)'; g.fillRect(210, 326, 220, 24); for (let i = 0; i < 8; i++) { g.fillStyle = ['#5aa0f2', '#f2a25a', '#7ac07a', '#e57a8f'][i % 4]; g.fillRect(220 + i * 26, 330, 16, 16) }
  }
  return c
}, true, false)

const ART_PAL = [['#efe6d8', '#c8795a', '#2f4a52', '#d9b48a'], ['#e9ebe6', '#7d9a86', '#2e4038', '#d7c39a'], ['#f1ece4', '#31506b', '#d08a4a', '#a9bfca'], ['#ece4dc', '#8c5b6b', '#3b3140', '#d8a79a'], ['#f0ebdf', '#c4a24c', '#44505a', '#b9b2a0'], ['#e8e6e1', '#55606b', '#b5525c', '#c9c2b4']]
/** Six abstract prints. */
export const artMap = (i: number) => tex('art' + (i % 6), () => {
  const { c, g } = canvas(384, 384), p = ART_PAL[i % 6], r = rng(40 + (i % 6) * 7), S = 384
  g.fillStyle = p[0]; g.fillRect(0, 0, S, S)
  const blob = (x: number, y: number, R: number, col: string) => { g.fillStyle = col; g.beginPath(); for (let a = 0; a <= 6.3; a += 0.15) g.lineTo(x + Math.cos(a) * R * (1 + 0.16 * Math.sin(a * 3 + i)), y + Math.sin(a) * R * (1 + 0.12 * Math.cos(a * 2 + i * 2))); g.fill() }
  if (i % 3 === 0) { land(g, S, S, [p[0], p[0]], [p[3], p[1], p[2]], 20 + i, p[1]) }
  else if (i % 3 === 1) { blob(S * 0.4, S * 0.42, S * 0.25, p[1]); blob(S * 0.62, S * 0.62, S * 0.2, p[3]); g.strokeStyle = p[2]; g.lineWidth = 4; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(S * (0.28 + k * 0.13), S * 0.88); g.quadraticCurveTo(S * (0.2 + k * 0.2), S * 0.5, S * (0.34 + k * 0.12), S * 0.14); g.stroke() } }
  else { for (let k = 0; k < 5; k++) { g.fillStyle = p[1 + (k % 3)]; g.globalAlpha = 0.9; const R = S * (0.42 - k * 0.075); g.beginPath(); g.arc(S / 2, S * 0.78, R, Math.PI, 0); g.fill(); g.globalAlpha = 1 } g.fillStyle = p[2]; g.fillRect(S * 0.08, S * 0.78, S * 0.84, 5) }
  for (let k = 0; k < 2200; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '60,50,40'},.05)`; g.fillRect(r() * S, r() * S, 2, 2) }
  return c
}, true, false)

/** Woven rug patterns in light grey, tinted by the rug's colour. */
export const rugMap = (round: boolean) => tex('rug' + round, () => {
  const { c, g } = canvas(1024, round ? 1024 : 716), r = rng(21), W = 1024, H = c.height
  g.fillStyle = '#f4f1ec'; g.fillRect(0, 0, W, H)
  if (round) {
    for (const [R, w, col] of [[488, 10, '#b9b0a4'], [462, 4, '#cfc7bc'], [330, 3, '#d6cfc5'], [200, 3, '#d6cfc5']] as const) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(512, 512, R, 0, 7); g.stroke() }
    for (let k = 8; k < 505; k += 7) { g.strokeStyle = `rgba(120,108,94,${0.05 + r() * 0.09})`; g.lineWidth = 2.5; g.beginPath(); g.arc(512, 512, k, 0, 7); g.stroke() }
  } else {
    g.strokeStyle = '#b3aa9d'; g.lineWidth = 9; g.strokeRect(34, 34, W - 68, H - 68); g.strokeStyle = '#cbc3b7'; g.lineWidth = 4; g.strokeRect(54, 54, W - 108, H - 108)
    g.save(); g.beginPath(); g.rect(60, 60, W - 120, H - 120); g.clip(); g.strokeStyle = '#c6beb2'; g.lineWidth = 5
    for (let x = -H; x < W + H; x += 128) { g.beginPath(); for (let y = 0; y <= H; y += 8) g.lineTo(x + y + Math.sin(y * 0.3) * 2, y); g.stroke(); g.beginPath(); for (let y = 0; y <= H; y += 8) g.lineTo(x + H - y + Math.sin(y * 0.3) * 2, y); g.stroke() }
    g.restore()
    for (let y = 0; y < H; y += 5) { g.fillStyle = `rgba(110,98,84,${0.03 + r() * 0.07})`; g.fillRect(0, y, W, 2) }
  }
  for (let k = 0; k < 14000; k++) { g.fillStyle = `rgba(90,78,64,${r() * 0.09})`; g.fillRect(r() * W, r() * H, 3, 2) }
  return c
}, true, false)

/** Poured abstract painting: white, sand and gold. */
export const goldArt = () => tex('gold', () => {
  const { c, g } = canvas(512, 720), r = rng(63), W = 512, H = 720
  g.fillStyle = '#ddd2c4'; g.fillRect(0, 0, W, H)
  for (let k = 0; k < 240; k++) { // soft pools of paint along a diagonal
    const t = r(), x = W * (0.15 + t * 0.7) + (r() - 0.5) * W * 0.9, y = H * t + (r() - 0.5) * H * 0.5, R = 14 + r() * 90, col = ['235,230,222', '205,190,172', '184,148,82', '150,118,62', '210,180,168', '196,202,206', '246,243,238'][Math.floor(r() * 7)]
    const gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, `rgba(${col},${0.25 + r() * 0.5})`); gr.addColorStop(0.75, `rgba(${col},${0.1 + r() * 0.3})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.beginPath(); for (let a = 0; a < 6.3; a += 0.25) g.lineTo(x + Math.cos(a) * R * (0.7 + 0.4 * Math.sin(a * 3 + k)), y + Math.sin(a) * R * (0.7 + 0.4 * Math.cos(a * 2 + k))); g.fill()
  }
  for (let k = 0; k < 70; k++) { let x = r() * W, y = r() * H, a = r() * 6.3; g.strokeStyle = `rgba(${r() < 0.5 ? '164,124,52' : '250,247,242'},${0.3 + r() * 0.5})`; g.lineWidth = 0.6 + r() * 2.6; g.beginPath(); for (let q = 0; q < 24; q++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * 7; y += Math.sin(a) * 7; g.lineTo(x, y) } g.stroke() }
  return c
}, true, false)
