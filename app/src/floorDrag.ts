import * as THREE from 'three'
import type { RootState } from '@react-three/fiber'

/** Follows the pointer from a press on something until it is let go, as a way over the level plane at height y (metres). The camera stays still meanwhile. */
export function floorDrag(three: RootState, start: PointerEvent, y: number, move: (dx: number, dz: number, x: number, z: number) => void, end: (moved: boolean) => void) {
  const { camera, gl } = three, controls = three.controls as unknown as { enabled: boolean } | null, plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), ray = new THREE.Raycaster(), hit = new THREE.Vector3(), el = gl.domElement
  const at = (q: PointerEvent) => { const b = el.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((q.clientX - b.left) / b.width) * 2 - 1, 1 - ((q.clientY - b.top) / b.height) * 2), camera); return ray.ray.intersectPlane(plane, hit) }
  const from = at(start)?.clone()
  if (!from) return
  let moved = false
  if (controls) controls.enabled = false
  const go = (q: PointerEvent) => {
    if (q.pointerId !== start.pointerId || (!moved && Math.hypot(q.clientX - start.clientX, q.clientY - start.clientY) < 4)) return
    if (at(q)) { moved = true; move(hit.x - from.x, hit.z - from.z, hit.x, hit.z) }
  }
  const up = (q: PointerEvent) => {
    if (q.pointerId !== start.pointerId) return
    removeEventListener('pointermove', go); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
    if (controls) controls.enabled = true
    end(moved)
  }
  addEventListener('pointermove', go); addEventListener('pointerup', up); addEventListener('pointercancel', up)
}
