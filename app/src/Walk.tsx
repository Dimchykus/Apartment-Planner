import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { PointerLockControls } from '@react-three/drei'
import * as THREE from 'three'
import { m, openingsOf, flat, PX_PER_M } from './plan'
import { useStore, getAllWalls } from './store'
import { interactAhead, targetAhead, actionLabel } from './interact'
import { useFurnInteract } from './lib/furnInteract'
import { sizeOf, partBoxes, type FType } from './catalog'
import { useWalkHud } from './ui/walkStore'
import { touchInput } from './ui/touch'
import { isTouch, useUI } from './ui/uiStore'

const R = 0.22, FURN_R = 0.16 // body radius against walls / against furniture (flats are tight)
const EYE = 1.62, CROUCH_EYE = 1.05
const SPEED = { walk: 1.8, run: 3.4, crouch: 0.9 } // m/s
const FOV = 68, RUN_FOV = 75 // a game lens; the overview's 42° feels like looking through a tube
const JUMP = 2.4, GRAVITY = 9.8
/** Lie on the floor or hang flat on a wall: nothing to bump into. */
const SOFT = new Set<FType>(['rug', 'curtains', 'yogaMat', 'petBed', 'wallPanel', 'gallery', 'painting', 'projector', 'projectorScreen', 'contourLight'])

function hitsWall(x: number, z: number) {
  const nodes = useStore.getState().nodes
  for (const w of getAllWalls()) {
    const A = nodes[w.a], Bn = nodes[w.b]
    if (!A || !Bn) continue
    const ax = m(A[0]), az = m(A[1]), bx = m(Bn[0]), bz = m(Bn[1])
    const dx = bx - ax, dz = bz - az
    const L2 = dx * dx + dz * dz
    if (L2 < 1e-6) continue
    const t = ((x - ax) * dx + (z - az) * dz) / L2
    const cl = Math.max(0, Math.min(1, t))
    const px = ax + dx * cl, pz = az + dz * cl
    if (Math.hypot(x - px, z - pz) < m(w.thick) / 2 + R) {
      // allow walking through open / half-open door openings
      const pxAlong = t * Math.sqrt((Bn[0] - A[0]) ** 2 + (Bn[1] - A[1]) ** 2)
      const dst = useStore.getState().doorState
      if (openingsOf(w, nodes).some((o) => o.kind === 'door' && (dst[w.id + ':' + (o.i ?? 0)]?.state ?? (w.thick / PX_PER_M >= 0.21 ? 0 : 1)) !== 0 && pxAlong > o.from + 6 && pxAlong < o.to - 6)) continue // closed doors stop you
      return true
    }
  }
  return false
}

/** Furniture is solid too. A piece you already stand in (start point, moved onto you) doesn't count, so you can always get out. */
function hitsFurniture(x: number, z: number, fromX: number, fromZ: number) {
  for (const q of useStore.getState().furniture) {
    const y = q.y ?? 0
    if (SOFT.has(q.type) || y > 1.2 || y + sizeOf(q).h < 0.25) continue
    const c = Math.cos(q.rot), s = Math.sin(q.rot)
    for (const b of partBoxes(q)) {
      const inside = (px: number, pz: number) => {
        const dx = px - q.x, dz = pz - q.z
        const ox = Math.max(0, Math.abs(dx * c - dz * s - b.lx) - b.w / 2), oz = Math.max(0, Math.abs(dx * s + dz * c - b.lz) - b.d / 2)
        return Math.hypot(ox, oz) < FURN_R
      }
      if (inside(x, z) && !inside(fromX, fromZ)) return true
    }
  }
  return false
}

const blocked = (x: number, z: number, fromX: number, fromZ: number) => hitsWall(x, z) || hitsFurniture(x, z, fromX, fromZ)
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

/** First person, like a game: weight in the steps, head bob, run, jump, crouch, solid furniture. */
export function Walker() {
  const { camera, scene, gl } = useThree()
  const keys = useRef<Record<string, boolean>>({})
  const body = useRef({ vx: 0, vz: 0, eye: EYE, lift: 0, vy: 0, step: 0, bob: 0, look: 0, seatId: null as string | null })
  useEffect(() => {
    const [sx, sy] = flat.start.pos, [lx, ly] = flat.start.look
    const cam = camera as THREE.PerspectiveCamera
    const before = { fov: cam.fov, near: cam.near }
    cam.fov = FOV; cam.near = 0.05; cam.updateProjectionMatrix()
    camera.up.set(0, 1, 0)
    const initSeat = useFurnInteract.getState().seat
    if (initSeat) {
      camera.position.set(initSeat.x, initSeat.y, initSeat.z)
      camera.rotation.order = 'YXZ'
      camera.rotation.set(0, initSeat.yaw, 0)
      body.current.seatId = initSeat.id
    } else {
      camera.position.set(m(sx), EYE, m(sy))
      camera.lookAt(m(lx), EYE, m(ly))
    }
    const d = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, select')) return
      keys.current[e.code] = true
      if (e.code === 'Space') e.preventDefault() // otherwise it presses the last clicked button
      if (e.code === 'Space' && !e.repeat) {
        if (useFurnInteract.getState().seat) { useFurnInteract.getState().stand(); return }
        if (body.current.lift === 0) body.current.vy = JUMP
      }
      if (e.code === 'KeyE' && !e.repeat) interactAhead(camera, scene)
    }
    const u = (e: KeyboardEvent) => (keys.current[e.code] = false)
    const blur = () => { keys.current = {} }
    const locked = () => { const on = document.pointerLockElement != null; useWalkHud.setState({ locked: on }); document.body.classList.toggle('playing', on); if (!on) blur() }
    addEventListener('keydown', d); addEventListener('keyup', u); addEventListener('blur', blur); document.addEventListener('pointerlockchange', locked)
    return () => {
      removeEventListener('keydown', d); removeEventListener('keyup', u); removeEventListener('blur', blur); document.removeEventListener('pointerlockchange', locked)
      document.body.classList.remove('playing'); useWalkHud.setState({ locked: false, action: null })
      useFurnInteract.getState().stand()
      cam.fov = before.fov; cam.near = before.near; cam.updateProjectionMatrix()
    }
  }, [camera, scene, gl])

  useFrame((_, delta) => {
    const dt = Math.max(0, Math.min(delta, 0.05)), p = camera.position, k = keys.current, b = body.current
    const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + touchInput.y
    const s = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + touchInput.x
    const seat = useFurnInteract.getState().seat
    if (seat) {
      if (Math.abs(f) > 0.25 || Math.abs(s) > 0.25) {
        useFurnInteract.getState().stand()
        b.seatId = null
      } else {
        if (b.seatId !== seat.id) {
          b.seatId = seat.id
          camera.rotation.order = 'YXZ'
          camera.rotation.set(0, seat.yaw, 0)
        }
        const t = ease(10, dt)
        p.x += (seat.x - p.x) * t; p.y += (seat.y - p.y) * t; p.z += (seat.z - p.z) * t
        b.vx = 0; b.vz = 0
        b.look += dt
        if (b.look > 0.15) {
          b.look = 0
          const action = actionLabel(targetAhead(camera, scene))
          if (action !== useWalkHud.getState().action) useWalkHud.setState({ action })
        }
        return
      }
    } else if (b.seatId) {
      b.seatId = null
    }
    const crouch = !!k.KeyC, run = !crouch && !!(k.ShiftLeft || k.ShiftRight)

    const dir = new THREE.Vector3()
    camera.getWorldDirection(dir); dir.y = 0; dir.normalize()
    // wanted velocity; a half-pushed stick walks slower
    let wx = dir.x * f - dir.z * s, wz = dir.z * f + dir.x * s
    const len = Math.hypot(wx, wz), top = (crouch ? SPEED.crouch : run ? SPEED.run : SPEED.walk) / Math.max(1, len)
    wx *= len < 0.05 ? 0 : top; wz *= len < 0.05 ? 0 : top
    const grip = ease(b.lift > 0 ? 2 : len < 0.05 ? 14 : 10, dt)
    b.vx += (wx - b.vx) * grip; b.vz += (wz - b.vz) * grip

    // Sub-step so wall collisions can never be tunneled through on slow frames
    const ox = p.x, oz = p.z, total = Math.hypot(b.vx, b.vz) * dt
    const steps = Math.max(1, Math.ceil(total / 0.06))
    const sx = (b.vx * dt) / steps, sz = (b.vz * dt) / steps
    for (let i = 0; i < steps; i++) {
      if (!blocked(p.x + sx, p.z, p.x, p.z)) p.x += sx
      if (!blocked(p.x, p.z + sz, p.x, p.z)) p.z += sz
    }
    const speed = dt > 0 ? Math.hypot(p.x - ox, p.z - oz) / dt : 0 // real speed: no bobbing while pushing into a wall

    // jump, crouch, head bob
    if (b.vy !== 0 || b.lift > 0) {
      b.vy -= GRAVITY * dt; b.lift += b.vy * dt
      if (b.lift <= 0) { b.eye += Math.max(-0.12, b.vy * 0.03); b.lift = 0; b.vy = 0 } // knees give on landing
    }
    b.eye += ((crouch ? CROUCH_EYE : EYE) - b.eye) * ease(11, dt)
    b.step += speed * dt * (Math.PI / 0.72) // one dip per 72 cm step
    b.bob += ((b.lift > 0 ? 0 : Math.min(1, speed / SPEED.walk)) - b.bob) * ease(8, dt)
    p.y = b.eye + b.lift + (Math.abs(Math.sin(b.step)) - 0.6) * (run ? 0.055 : 0.032) * b.bob

    const cam = camera as THREE.PerspectiveCamera
    const fov = run && speed > SPEED.walk * 1.15 ? RUN_FOV : FOV
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * ease(8, dt); cam.updateProjectionMatrix() }

    b.look += dt
    if (b.look > 0.15) { // a ray through the whole flat: a few times a second is enough
      b.look = 0
      const action = actionLabel(targetAhead(camera, scene))
      if (action !== useWalkHud.getState().action) useWalkHud.setState({ action })
    }
  })
  return isTouch ? <TouchLook /> : <PointerLockControls makeDefault pointerSpeed={0.8} />
}

/** Look around by dragging on the scene (phones / tablets have no pointer lock). */
function TouchLook() {
  const { camera, gl } = useThree()
  useEffect(() => {
    const el = gl.domElement
    camera.rotation.order = 'YXZ'
    let id = -1, lx = 0, ly = 0
    const down = (e: PointerEvent) => { if (id < 0) { id = e.pointerId; lx = e.clientX; ly = e.clientY } }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      camera.rotation.y -= (e.clientX - lx) * 0.005
      camera.rotation.x = Math.max(-1.4, Math.min(1.4, camera.rotation.x - (e.clientY - ly) * 0.005))
      lx = e.clientX; ly = e.clientY
    }
    const up = (e: PointerEvent) => { if (e.pointerId === id) id = -1 }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }
  }, [camera, gl])
  return null
}

/** Free flight: no gravity, no collisions. WASD along the view direction, Space up, C down, Shift fast, mouse wheel changes speed. */
export function Flyer() {
  const { camera, gl } = useThree()
  const keys = useRef<Record<string, boolean>>({})
  const speed = useRef(3)
  useEffect(() => {
    const d = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest?.('input, textarea, select')) return; keys.current[e.code] = true; if (e.code === 'Space' && document.pointerLockElement) e.preventDefault() }
    const u = (e: KeyboardEvent) => (keys.current[e.code] = false)
    const w = (e: WheelEvent) => { speed.current = Math.min(40, Math.max(0.5, speed.current * (e.deltaY < 0 ? 1.2 : 1 / 1.2))) }
    addEventListener('keydown', d); addEventListener('keyup', u)
    gl.domElement.addEventListener('wheel', w, { passive: true })
    return () => { removeEventListener('keydown', d); removeEventListener('keyup', u); gl.domElement.removeEventListener('wheel', w) }
  }, [gl])

  useFrame((_, dt) => {
    const k = keys.current
    const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + touchInput.y
    const s = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + touchInput.x
    const v = (k.Space ? 1 : 0) - (k.KeyC ? 1 : 0) + touchInput.up
    if (Math.abs(f) < 0.05 && Math.abs(s) < 0.05 && !v) return
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir)
    const right = new THREE.Vector3().crossVectors(dir, camera.up).normalize()
    const mv = dir.multiplyScalar(f).add(right.multiplyScalar(s)).add(new THREE.Vector3(0, v, 0))
    if (mv.lengthSq() === 0) return
    mv.normalize().multiplyScalar(speed.current * (k.ShiftLeft || k.ShiftRight ? 3 : 1) * Math.min(dt, 0.1))
    camera.position.add(mv)
    const minY = -((useUI.getState().floor - 1) * 3 + 0.3) + 0.5
    camera.position.y = Math.max(minY, Math.min(400, camera.position.y)) // stay above street level
  })
  return isTouch ? <TouchLook /> : <PointerLockControls makeDefault />
}
