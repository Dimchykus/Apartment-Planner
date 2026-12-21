import * as THREE from 'three'
import { useStore } from './store'
import type { LightGroup } from './wiring'

const rc = new THREE.Raycaster()
const CENTRE = new THREE.Vector2(0, 0)
type Target = { type: string; key?: string; rooms?: string[]; group?: LightGroup }

/** The door, window or switch in the middle of the screen (within about 2.5 m, nothing solid in between). */
export function targetAhead(camera: THREE.Camera, scene: THREE.Scene): Target | null {
  rc.setFromCamera(CENTRE, camera)
  rc.far = 2.5
  for (const h of rc.intersectObjects(scene.children, true)) {
    if (!(h.object as THREE.Mesh).isMesh) continue
    let o: THREE.Object3D | null = h.object, data: Target | undefined, pass = false
    while (o && !data) { data = o.userData?.interact; pass ||= !!o.userData?.passRay; o = o.parent }
    if (pass) continue // a curtain does not stand between you and the window
    if (!data) { if ((h.object as THREE.Mesh).material && ((h.object as THREE.Mesh).material as THREE.Material).transparent) continue; return null } // something solid is in the way
    return data
  }
  return null
}

/** What "E" would do with it, for the on-screen prompt. */
export function actionLabel(t: Target | null): string | null {
  if (!t) return null
  return t.type === 'door' ? 'Use door' : t.type === 'window' ? 'Use window' : t.type === 'switch' ? 'Light switch' : null
}

/** "Press E": use the door, window or wall switch you are looking at. */
export function interactAhead(camera: THREE.Camera, scene: THREE.Scene): boolean {
  const data = targetAhead(camera, scene)
  if (!data) return false
  const s = useStore.getState()
  if (data.type === 'door' && data.key) { const c = s.doorState[data.key]; s.setDoor(data.key, { state: (((c?.state ?? 1) + 1) % 3) as 0 | 1 | 2 }); return true }
  if (data.type === 'window' && data.key) { s.setDoor(data.key, { state: (((s.doorState[data.key]?.state ?? 0) + 1) % 3) as 0 | 1 | 2 }); return true }
  if (data.type === 'switch' && data.rooms) { for (const r of data.rooms) s.toggleLight(r, data.group ?? 'main'); return true }
  return false
}
