// The people and pets of the Life mode: a few capsules on joints, moved towards the pose they should have. All figures share the same
// shapes and none of them casts a real shadow (a soft disc under the feet does), so a full flat costs a few dozen small draw calls.
import * as THREE from 'three'
import type { Being, Hands } from './lib/life'
import type { Pose } from './lib/lifeWorld'

const noHit = () => {}
const capsule = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 10)
let kit: ReturnType<typeof shapes> | null = null
function shapes() {
  const down = <T extends THREE.BufferGeometry>(g: T, y: number) => g.translate(0, y, 0), disc = document.createElement('canvas'); disc.width = disc.height = 64
  const c = disc.getContext('2d')!, g = c.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64)
  return {
    pelvis: capsule(0.098, 0.13).rotateZ(Math.PI / 2).scale(1, 1, 0.92), chest: down(new THREE.CylinderGeometry(0.155, 0.125, 0.4, 14).scale(1, 1, 0.66), 0.25), shoulders: down(capsule(0.082, 0.21).rotateZ(Math.PI / 2), 0.45), neck: down(capsule(0.042, 0.06), 0.55),
    head: new THREE.SphereGeometry(0.108, 18, 14).scale(0.92, 1.14, 1), hair: new THREE.SphereGeometry(0.117, 18, 12, 0, Math.PI * 2, 0, 1.75).scale(0.96, 1.12, 1.03).rotateX(-0.42), long: capsule(0.085, 0.16).scale(1.05, 1, 0.6), nose: new THREE.SphereGeometry(0.016, 8, 6), eye: new THREE.SphereGeometry(0.0125, 8, 6),
    upper: down(capsule(0.041, 0.2), -0.12), fore: down(capsule(0.034, 0.18), -0.11), hand: down(new THREE.SphereGeometry(0.04, 10, 8), -0.25), thigh: down(capsule(0.072, 0.29), -0.2), shin: down(capsule(0.05, 0.29), -0.2), foot: capsule(0.043, 0.12).rotateX(Math.PI / 2).translate(0, -0.42, 0.06),
    body: capsule(0.085, 0.24).rotateX(Math.PI / 2), paw: down(capsule(0.021, 0.12), -0.07), skull: new THREE.SphereGeometry(0.075, 14, 10), ear: new THREE.ConeGeometry(0.026, 0.055, 8), tail: down(capsule(0.017, 0.2), 0.11), snout: capsule(0.03, 0.03).rotateX(Math.PI / 2),
    hit: new THREE.CapsuleGeometry(0.3, 1.2, 3, 8), blob: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blobMap: new THREE.CanvasTexture(disc), blanket: capsule(0.3, 0.85).rotateX(Math.PI / 2).scale(1, 0.55, 1), stool: down(new THREE.CylinderGeometry(0.17, 0.15, 0.44, 20), 0.22), box: new THREE.BoxGeometry(1, 1, 1), stick: new THREE.CylinderGeometry(0.012, 0.012, 1, 8), plate: new THREE.CylinderGeometry(0.1, 0.07, 0.018, 20),
  }
}
const mats = new Map<string, THREE.MeshStandardMaterial>()
const paint = (color: string, rough = 0.85, glow = 0) => { const k = color + rough + glow; let m = mats.get(k); if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, ...(glow && { emissive: new THREE.Color(color), emissiveIntensity: glow }) }); mats.set(k, m) } return m }
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number] = [0, 0, 0]) => { const o = new THREE.Mesh(g, m); o.position.set(...p); o.raycast = noHit; return o }
const node = (parent: THREE.Object3D, x: number, y: number, z: number, ...parts: THREE.Object3D[]) => { const g = new THREE.Group(); g.position.set(x, y, z); if (parts.length) g.add(...parts); parent.add(g); return g }

// hips: height over the place, tilt of the whole body; then the joints: back, thighs, knees, upper arms (forward, aside), elbows, head
type Joints = [hip: number, tilt: number, back: number, thL: number, knL: number, thR: number, knR: number, armL: number, sideL: number, elL: number, armR: number, sideR: number, elR: number, head: number]
const X = Math.PI / 2
const BODY: Record<Pose, Joints> = {
  stand: [0.9, 0, 0, 0, 0, 0, 0, 0.05, 0.1, -0.12, 0.05, 0.1, -0.12, 0],
  sit: [0.1, 0, -0.1, -1.5, 1.5, -1.5, 1.5, -0.2, 0.1, -0.75, -0.2, 0.1, -0.75, 0.05],
  lie: [0.13, -X, 0.27, -0.03, 0.05, 0.02, 0.02, 0, 0.2, -0.15, -0.05, 0.2, -0.2, 0.1],
  bath: [0.1, 0, -0.55, -1.45, 0.25, -1.3, 0.35, -0.3, 0.45, -0.6, -0.3, 0.45, -0.6, 0.25],
  drive: [0.1, 0, -0.35, -1.6, 0.55, -1.6, 0.55, -1.05, 0, -0.45, -1.05, 0, -0.45, 0.25],
  floor: [0.1, 0, 0.12, -1.35, 2.1, -1.35, 2.1, -0.7, 0.1, -0.6, -0.7, 0.1, -0.6, 0.25],
  run: [0.88, 0, 0.12, 0, 0.2, 0, 0.2, 0, 0.1, -1.5, 0, 0.1, -1.5, 0],
  cycle: [0.1, 0, 0.42, -1, 1.3, -1, 1.3, -1.25, 0.05, -0.2, -1.25, 0.05, -0.2, -0.25],
  yoga: [0.9, 0, 0, 0, 0, 0, 0, 0, 0.1, 0, 0, 0.1, 0, 0],
  crouch: [0.46, 0, 0.35, -1.75, 2.1, -1.2, 2.1, -1, 0.1, -0.4, -1, 0.1, -0.4, 0],
}
/** What the hands do, over the pose of the body: [armL, sideL, elL, armR, sideR, elR, back, head] with a swing in time. */
function hands(j: Joints, h: Hands, t: number) {
  const s = Math.sin(t), f = Math.sin(t * 9), set = (a: number, b: number, c: number, d: number, e: number, g: number) => { j[7] = a; j[8] = b; j[9] = c; j[10] = d; j[11] = e; j[12] = g }
  switch (h) {
    case 'type': set(-0.72 + f * 0.02, 0.05, -0.8, -0.72 - f * 0.02, 0.05, -0.8 + 0.05 * s); break
    case 'laptop': set(-0.55, 0, -0.95 + f * 0.03, -0.55, 0, -0.95 - f * 0.03); j[13] = 0.3; break
    case 'eat': { const k = Math.max(0, Math.sin(t * 1.7)); set(-0.6, 0.1, -0.9, -0.65 - k * 0.45, 0.05, -0.95 - k * 1.1); j[13] = 0.15; break }
    case 'cook': set(-0.75, 0.05, -0.7, -0.85 + Math.sin(t * 4) * 0.1, 0.05 + Math.cos(t * 4) * 0.12, -0.65); j[2] = 0.1; j[13] = 0.3; break
    case 'book': set(-0.75, -0.05, -1.25, -0.75, -0.05, -1.25); j[13] = 0.28 + s * 0.03; break
    case 'phone': set(j[7], j[8], j[9], -0.6, -0.1, -1.55); j[13] = 0.3; break
    case 'wash': set(-1.1 + Math.sin(t * 5) * 0.25, 0.1, -1.5, -1.1 - Math.sin(t * 5) * 0.25, 0.1, -1.5); break
    case 'sweep': set(-0.75 + Math.sin(t * 3) * 0.2, 0, -0.5, -0.45 + Math.sin(t * 3) * 0.25, 0, -0.9); j[2] = 0.18; j[13] = 0.25; break
    case 'dance': set(-1.7 + Math.sin(t * 5) * 0.7, 0.5, -1, -1.7 - Math.sin(t * 5) * 0.7, 0.5, -1); j[2] = Math.sin(t * 5) * 0.08; j[3] = -0.25 - Math.sin(t * 5) * 0.25; j[4] = 0.4 + Math.sin(t * 5) * 0.4; j[5] = -0.25 + Math.sin(t * 5) * 0.25; j[6] = 0.4 - Math.sin(t * 5) * 0.4; j[0] -= 0.03 + Math.abs(Math.sin(t * 5)) * 0.03; break
    case 'talk': set(-0.5 + Math.sin(t * 2.3) * 0.25, 0.15, -1 + Math.sin(t * 3.1) * 0.3, -0.3, 0.1, -0.7 + Math.sin(t * 1.9) * 0.4); j[13] = Math.sin(t * 2) * 0.06; break
    case 'piano': set(-0.75, 0.1 + s * 0.15, -0.75 + f * 0.05, -0.75, 0.1 - s * 0.15, -0.75 - f * 0.05); j[2] = Math.sin(t * 1.5) * 0.05; break
    case 'reach': set(-1.25 + s * 0.3, 0.05, -0.4, -1.1 - s * 0.35, 0.05, -0.6); break
    case 'water': set(0, 0.1, -0.2, -0.95, 0, -0.35 + s * 0.05); j[13] = 0.25; break
    case 'wheel': j[7] += Math.sin(t * 1.3) * 0.12; j[10] -= Math.sin(t * 1.3) * 0.12; break
  }
}

export abstract class Figure {
  root = new THREE.Group(); t = Math.random() * 20; protected blob: THREE.Mesh; protected step = 0; protected s: number; private snap = true
  constructor(s: number) {
    this.s = s
    kit ??= shapes()
    this.blob = mesh(kit.blob, new THREE.MeshBasicMaterial({ map: kit.blobMap, transparent: true, depthWrite: false, toneMapped: false })); this.blob.renderOrder = 3
    this.root.add(this.blob)
    const hit = new THREE.Mesh(kit.hit, new THREE.MeshBasicMaterial()); hit.visible = false; hit.position.y = 0.85 * s; hit.scale.setScalar(s); this.root.add(hit)
  }
  /** Moves to where the simulation has it; `dt` seconds. */
  update(b: Being, dt: number, pace: number) {
    this.root.visible = !b.away
    if (b.away) { this.snap = true; return }
    this.t += dt; this.step += b.moving * dt * Math.min(pace, 2.2) * (Math.PI / 0.68) * 0.8
    this.root.position.set(b.x, b.y, b.z); this.root.rotation.y = b.rot
    this.pose(b, this.snap ? 1 : 1 - Math.exp(-9 * dt)); this.snap = false
  }
  height() { return 1.95 * this.s }
  protected abstract pose(b: Being, k: number): void
  dispose() { (this.blob.material as THREE.Material).dispose() }
}

export class PersonFigure extends Figure {
  private j: Joints = [...BODY.stand]
  private body: THREE.Group; private back: THREE.Group; private head: THREE.Group; private limbs: THREE.Group[] /* thigh, knee, thigh, knee, arm, elbow, arm, elbow */; private props = new Map<string, THREE.Object3D>(); private blanket: THREE.Mesh; private seat: THREE.Mesh
  constructor(b: Being) {
    super(b.r.kind === 'child' ? 0.72 : b.r.long ? 0.97 : 1.03)
    const K = kit!, r = b.r, skin = paint(r.skin, 0.7), top = paint(r.top), legs = paint(r.legs), hair = paint(r.hair, 0.75), dark = paint('#22252b', 0.6), scale = node(this.root, 0, 0, 0)
    scale.scale.setScalar(this.s)
    this.body = node(scale, 0, 0.9, 0, mesh(K.pelvis, legs))
    this.back = node(this.body, 0, 0.03, 0, mesh(K.chest, top), mesh(K.shoulders, top), mesh(K.neck, skin))
    this.head = node(this.back, 0, 0.62, 0.012, mesh(K.head, skin, [0, 0.075, 0]), mesh(K.hair, hair, [0, 0.082, -0.006]), mesh(K.nose, skin, [0, 0.065, 0.108]), mesh(K.eye, dark, [0.036, 0.09, 0.094]), mesh(K.eye, dark, [-0.036, 0.09, 0.094]))
    if (r.long) this.head.add(mesh(K.long, hair, [0, -0.02, -0.07]))
    if (r.kind === 'child') this.head.scale.setScalar(1.22)
    const leg = (s: number) => { const th = node(this.body, s * 0.085, -0.02, 0, mesh(K.thigh, legs)), kn = node(th, 0, -0.42, 0, mesh(K.shin, legs), mesh(K.foot, dark)); return [th, kn] }
    const arm = (s: number) => { const up = node(this.back, s * 0.19, 0.45, 0, mesh(K.upper, top)), el = node(up, 0, -0.27, 0, mesh(K.fore, skin), mesh(K.hand, skin)); return [up, el] }
    this.limbs = [...leg(1), ...leg(-1), ...arm(1), ...arm(-1)]
    this.blanket = mesh(K.blanket, paint('#9fb0c2', 0.95), [0, 0.11, 0.43]); this.blanket.visible = false; scale.add(this.blanket)
    this.seat = mesh(K.stool, paint('#b99468', 0.6)); this.seat.visible = false; this.root.add(this.seat)
  }
  /** Things in the hands are made when they are first needed. */
  private prop(id: string): THREE.Object3D {
    let o = this.props.get(id)
    if (o) return o
    const K = kit!, box = (c: string, s: [number, number, number], p: [number, number, number], glow = 0) => { const q = mesh(K.box, paint(c, 0.6, glow), p); q.scale.set(...s); return q }, el = this.limbs[7], g = new THREE.Group()
    if (id === 'phone') { g.add(box('#17191d', [0.07, 0.14, 0.01], [0, -0.3, 0.02]), box('#9fd0ff', [0.06, 0.125, 0.004], [0, -0.3, 0.013], 0.9)); el.add(g) }
    else if (id === 'book') { g.add(box('#a8473c', [0.27, 0.02, 0.19], [0.14, -0.3, 0.03]), box('#f6f1e4', [0.25, 0.024, 0.175], [0.14, -0.29, 0.03])); el.add(g) }
    else if (id === 'plate') { g.add(mesh(K.plate, paint('#f7f5f0', 0.3))); g.position.set(0, 0.24, 0.42); this.body.add(g) }
    else if (id === 'fork') { g.add(box('#c9ccd0', [0.012, 0.15, 0.006], [0, -0.32, 0.02])); el.add(g) }
    else if (id === 'spoon') { g.add(box('#a5794c', [0.02, 0.24, 0.014], [0, -0.36, 0.02])); el.add(g) }
    else if (id === 'broom') { const st = mesh(K.stick, paint('#c49a62'), [0, -0.35, 0]); st.scale.y = 1.35; g.add(st, box('#3f7f96', [0.3, 0.09, 0.07], [0, -1.04, 0])); g.position.set(0.12, -0.2, 0.05); g.rotation.x = 0.95; el.add(g) }
    else if (id === 'can') { g.add(box('#4f9a7a', [0.11, 0.13, 0.17], [0, -0.33, 0.05]), box('#4f9a7a', [0.022, 0.022, 0.17], [0, -0.34, 0.2])); el.add(g) }
    else if (id === 'laptop') { const lid = box('#3b4048', [0.32, 0.21, 0.01], [0, 0.11, 0.115]); lid.rotation.x = 0.25; const scr = box('#bcd9f5', [0.29, 0.18, 0.004], [0, 0.11, 0.106], 0.7); scr.rotation.x = 0.25; g.add(box('#8b9098', [0.32, 0.015, 0.22], [0, 0, 0]), lid, scr); g.position.set(0, 0.12, 0.34); this.body.add(g) }
    this.props.set(id, g)
    return g
  }
  protected pose(b: Being, k: number) {
    const to: Joints = [...BODY[b.pose]], t = this.t, T = Math.sin(t * 1.4), step = b.phase === 'act' ? b.step : null, act = step?.act, asleep = act === 'sleep' || act === 'nap'
    if (b.moving > 0.05) { // walking: the legs and arms swing against each other
      const a = Math.sin(this.step), w = Math.min(1, b.moving)
      to[3] = -a * 0.52 * w; to[5] = a * 0.52 * w; to[4] = Math.max(0, Math.sin(this.step + 2.2)) * 0.75 * w; to[6] = Math.max(0, Math.sin(this.step + 2.2 + Math.PI)) * 0.75 * w
      to[7] = a * 0.45 * w; to[10] = -a * 0.45 * w; to[9] = to[12] = -0.35; to[0] = 0.9 - Math.abs(a) * 0.022; to[2] = 0.05
      k = Math.max(k, 0.55)
    } else {
      to[2] += T * 0.012 // breath
      if (b.pose === 'run') { const q = t * 8.5; to[3] = -Math.sin(q) * 0.75 - 0.15; to[5] = Math.sin(q) * 0.75 - 0.15; to[4] = 0.35 + Math.max(0, Math.sin(q + 2.2)) * 1.1; to[6] = 0.35 + Math.max(0, Math.sin(q + 5.34)) * 1.1; to[7] = Math.sin(q) * 0.7; to[10] = -Math.sin(q) * 0.7; to[0] = 0.88 + Math.abs(Math.cos(q)) * 0.05; k = 1 }
      if (b.pose === 'cycle') { const q = t * 6; to[3] = -1 - Math.sin(q) * 0.32; to[5] = -1 + Math.sin(q) * 0.32; to[4] = 1.25 + Math.cos(q) * 0.35; to[6] = 1.25 - Math.cos(q) * 0.35; k = 1 }
      if (b.pose === 'yoga') { const n = Math.floor(t / 7) % 3; if (n === 0) { to[7] = to[10] = -2.95; to[8] = to[11] = 0.05 } else if (n === 1) { to[0] = 0.72; to[3] = -1.1; to[4] = 1.1; to[5] = 0.75; to[8] = to[11] = 1.5 } else { to[0] = 0.1; to[3] = to[5] = -1.4; to[4] = to[6] = 2.2; to[8] = to[11] = 0.45; to[7] = to[10] = -0.4; to[9] = to[12] = -0.5 } k *= 0.35 }
      if (b.pose === 'floor') { to[7] += T * 0.3; to[10] -= T * 0.3 }
      if (b.pose === 'lie' && !asleep) { to[1] = -X + 0.62; to[2] = 0; to[3] = to[5] = -0.62; to[13] = 0.15 } // sitting up in bed to read or to watch
      if (b.phase === 'queue') { const q = Math.sin(t * 7) * 0.09; to[3] = q; to[5] = -q; to[4] = to[6] = 0.12; hands(to, 'phone', t) } // hopping from foot to foot
      hands(to, b.hands === 'none' && b.hello > 0 && act !== 'sleep' && b.pose !== 'lie' && this.talking ? 'talk' : b.hands, t)
    }
    const j = this.j; for (let i = 0; i < j.length; i++) j[i] += (to[i] - j[i]) * k
    const [thL, knL, thR, knR, aL, eL, aR, eR] = this.limbs
    this.body.position.y = j[0]; this.body.rotation.x = j[1]; this.back.rotation.x = j[2]; this.head.rotation.x = j[13]
    thL.rotation.x = j[3]; knL.rotation.x = j[4]; thR.rotation.x = j[5]; knR.rotation.x = j[6]
    if (b.pose === 'floor' || (b.pose === 'yoga' && j[0] < 0.3)) { thL.rotation.z = 0.75; thR.rotation.z = -0.75 } else { thL.rotation.z = 0.03; thR.rotation.z = -0.03 }
    aL.rotation.set(j[7], 0, j[8]); eL.rotation.x = j[9]; aR.rotation.set(j[10], 0, -j[11]); eR.rotation.x = j[12]
    this.blanket.visible = asleep && j[1] < -1.2; this.blanket.scale.y = 1 + T * 0.03
    knL.children[1].visible = knR.children[1].visible = !this.blanket.visible // no shoes in bed
    this.seat.visible = !!step?.spot.stool && b.phase === 'act'; if (this.seat.visible) this.seat.position.y = -b.y
    const held = b.phase === 'queue' ? ['phone'] : b.moving > 0.05 ? [] : b.hands === 'phone' ? ['phone'] : b.hands === 'book' ? ['book'] : b.hands === 'eat' ? ['plate', 'fork'] : b.hands === 'cook' ? ['spoon'] : b.hands === 'sweep' ? ['broom'] : b.hands === 'water' ? ['can'] : b.hands === 'laptop' ? ['laptop'] : []
    for (const id of held) this.prop(id).visible = true
    for (const [id, o] of this.props) if (!held.includes(id)) o.visible = false
    const flat = j[1] < -0.6; this.blob.scale.set(0.75 * this.s, 1, (flat ? 1.8 : 0.75) * this.s); this.blob.position.y = 0.022 - b.y; this.blob.visible = b.y < 0.2
  }
  talking = false
  height() { return (this.j[1] < -0.6 ? 0.75 : this.j[0] + 1.08) * this.s }
}

export class PetFigure extends Figure {
  private body: THREE.Group; private head: THREE.Group; private paws: THREE.Group[]; private tail: THREE.Group; private dog: boolean; private y = 0.2; private tilt = 0
  constructor(b: Being) {
    const dog = b.r.kind === 'dog'
    super(dog ? 1.45 : 1)
    this.dog = dog
    const K = kit!, fur = paint(b.r.top, 0.95), dark = paint('#22252b', 0.5), scale = node(this.root, 0, 0, 0)
    scale.scale.setScalar(this.s)
    this.body = node(scale, 0, 0.2, 0, mesh(K.body, fur))
    this.head = node(this.body, 0, 0.1, 0.22, mesh(K.skull, fur), mesh(K.snout, fur, [0, -0.02, 0.07]), mesh(K.eye, dark, [0.03, 0.02, 0.066]), mesh(K.eye, dark, [-0.03, 0.02, 0.066]), mesh(K.nose, dark, [0, -0.008, 0.112]))
    for (const s of [-1, 1]) { const e = mesh(K.ear, fur, [s * 0.043, dog ? 0.045 : 0.08, dog ? 0 : 0.005]); if (dog) { e.rotation.z = s * 2.5; e.position.x = s * 0.075 } this.head.add(e) }
    this.paws = [[0.05, 0.13], [-0.05, 0.13], [0.05, -0.13], [-0.05, -0.13]].map(([x, z]) => node(this.body, x, -0.04, z, mesh(K.paw, fur)))
    this.tail = node(this.body, 0, 0.04, -0.2, mesh(K.tail, fur))
  }
  protected pose(b: Being, k: number) {
    const walk = b.moving > 0.05, lie = !walk && b.pose === 'lie', sit = !walk && b.pose === 'sit', eat = !walk && b.pose === 'crouch', q = this.step * 1.5
    this.y += ((lie ? 0.095 : sit ? 0.17 : 0.2) - this.y) * k; this.tilt += ((sit ? -0.6 : 0) - this.tilt) * k
    this.body.position.y = this.y; this.body.rotation.x = this.tilt
    this.head.position.y += ((lie ? 0.03 : eat ? -0.09 : 0.1) - this.head.position.y) * k; this.head.rotation.x = eat ? 0.7 + Math.sin(this.t * 7) * 0.12 : sit ? 0.55 : lie ? 0.1 + Math.sin(this.t) * 0.02 : 0
    this.paws.forEach((p, i) => { p.rotation.x = walk ? Math.sin(q + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6 : lie ? (i < 2 ? -1.45 : 1.45) : sit ? (i < 2 ? 0.6 : -0.9) : 0 })
    this.tail.rotation.set(lie ? -1.75 : this.dog ? -0.7 : -0.5, 0, Math.sin(this.t * (this.dog && !lie ? 9 : 1.6)) * (lie ? 0.15 : 0.45))
    this.blob.scale.set(0.35 * this.s, 1, 0.65 * this.s); this.blob.position.y = 0.022 - b.y; this.blob.visible = b.y < 0.2
  }
  height() { return 0.5 * this.s }
}
