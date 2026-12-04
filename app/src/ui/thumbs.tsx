import { useEffect, useRef, useSyncExternalStore } from 'react'
import { createRoot, useThree, type ReconcilerRoot } from '@react-three/fiber'
import * as THREE from 'three'
import { Model } from '../Models'
import { CATALOG, type FType } from '../catalog'

/** Pictures of furniture models (type + style), rendered once off screen with one shared WebGL context and kept as data URLs. */
const W = 320, H = 240
const cache = new Map<string, string>()
const subs = new Set<() => void>()
const queue: { type: FType; style?: string }[] = []
let root: ReconcilerRoot<HTMLCanvasElement> | null = null
let busy = false

const keyOf = (type: FType, style?: string) => type + '|' + (style ?? '')

function Shot({ type, style, done }: { type: FType; style?: string; done: (url: string) => void }) {
  const { gl, scene, camera } = useThree()
  const group = useRef<THREE.Group>(null)
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const box = new THREE.Box3().setFromObject(group.current!)
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2 || 0.5
    const wall = CATALOG[type].wallMounted
    const dir = (wall ? new THREE.Vector3(0.55, 0.25, 1.4) : new THREE.Vector3(0.9, 0.8, 1.35)).normalize()
    const fit = Math.min(cam.fov, (2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) * 180) / Math.PI)
    cam.position.copy(c).addScaledVector(dir, (r / Math.sin((fit * Math.PI) / 360)) * 1.02)
    cam.near = 0.01; cam.far = 100
    cam.lookAt(c)
    cam.updateProjectionMatrix()
    gl.render(scene, cam)
    done(gl.domElement.toDataURL('image/png'))
  }, [gl, scene, camera, type, done])
  const cat = CATALOG[type]
  return (<>
    <hemisphereLight args={['#ffffff', '#b9b2a6', 1.6]} />
    <directionalLight position={[2, 4, 3]} intensity={2.2} />
    <directionalLight position={[-3, 2, -1]} intensity={0.6} />
    <group ref={group}><Model type={type} color={cat.color} w={cat.w} style={style} /></group>
  </>)
}

async function pump() {
  if (busy) return
  busy = true
  try {
    if (!root) {
      const canvas = document.createElement('canvas')
      canvas.width = W; canvas.height = H
      root = createRoot(canvas)
      await root.configure({
        size: { width: W / 2, height: H / 2, top: 0, left: 0 }, dpr: 2, frameloop: 'never', events: undefined,
        gl: { preserveDrawingBuffer: true, antialias: true, alpha: true }, camera: { fov: 28, position: [0, 0, 5] },
      })
    }
    while (queue.length) {
      const { type, style } = queue.shift()!
      const k = keyOf(type, style)
      if (cache.has(k)) continue
      const url = await new Promise<string>((done) => root!.render(<Shot key={k} type={type} style={style} done={done} />))
      cache.set(k, url)
      subs.forEach((f) => f())
      await new Promise((r) => setTimeout(r, 0)) // keep the page responsive between shots
    }
  } finally { busy = false }
}

/** Queue pictures (first in the list comes first). Already rendered ones are skipped. */
export function requestThumbs(items: { type: FType; style?: string }[]) {
  for (const it of items) if (!cache.has(keyOf(it.type, it.style)) && !queue.some((q) => q.type === it.type && q.style === it.style)) queue.push(it)
  void pump()
}

/** Data URL of the picture, or undefined until it is rendered. */
export function useThumb(type: FType, style?: string) {
  const k = keyOf(type, style)
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => cache.get(k))
}
