import * as THREE from 'three'

/** The rooms as a fine white picture on black, so that a coarse map laid over the floor still ends cleanly at the walls. `box`: x0 z0 x1 z1 in metres. */
export function roomMask(rooms: { full: [number, number][] }[], [x0, z0, x1, z1]: [number, number, number, number]): THREE.CanvasTexture {
  const w = x1 - x0, d = z1 - z0, k = Math.min(48, 1600 / Math.max(w, d)), c = document.createElement('canvas')
  c.width = Math.ceil(w * k); c.height = Math.ceil(d * k)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  for (const r of rooms) { g.beginPath(); r.full.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](((x - x0) / w) * c.width, ((z - z0) / d) * c.height)); g.fill() }
  const t = new THREE.CanvasTexture(c)
  t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter
  return t
}
