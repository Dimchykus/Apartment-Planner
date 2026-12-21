// Life in the flat, like in The Sims: residents with needs, a job and a character of their own choose what to do next, walk there and use the
// furniture. Pure logic (no React, no three.js): `LifeSim.step()` moves the clock; run by lifeRun.ts, drawn by Life.tsx.
import { leafDist, sweepDist, cellAt, cellPos, findPath, nearest, roomAt, type LifeDoor, type Pose, type Spot, type Use, type V, type World } from './lifeWorld'
import { CATALOG } from '../catalog'

export type Need = 'energy' | 'hunger' | 'hygiene' | 'bladder' | 'fun' | 'social'
export const NEEDS: { id: Need; label: string; icon: string }[] = [
  { id: 'energy', label: 'Energy', icon: '⚡' }, { id: 'hunger', label: 'Food', icon: '🍽️' }, { id: 'bladder', label: 'Toilet', icon: '🚽' },
  { id: 'hygiene', label: 'Hygiene', icon: '🫧' }, { id: 'fun', label: 'Fun', icon: '🎉' }, { id: 'social', label: 'Company', icon: '💬' },
]
export type Job = 'office' | 'remote' | 'school' | 'none'
export const JOBS: Record<Job, string> = { office: 'Works in an office', remote: 'Works from home', school: 'Goes to school', none: 'At home' }
export type Trait = 'none' | 'active' | 'bookworm' | 'gamer' | 'neat' | 'social' | 'foodie' | 'lazy'
export const TRAITS: Record<Trait, string> = { none: 'Balanced', active: 'Sporty', bookworm: 'Bookworm', gamer: 'Gamer', neat: 'Neat', social: 'Sociable', foodie: 'Loves to cook', lazy: 'Couch potato' }
export type Resident = { id: string; name: string; kind: 'adult' | 'child' | 'cat' | 'dog'; job: Job; trait: Trait; top: string; legs: string; hair: string; skin: string; long?: boolean }
export type Hands = 'none' | 'type' | 'eat' | 'cook' | 'book' | 'phone' | 'wash' | 'sweep' | 'dance' | 'talk' | 'piano' | 'reach' | 'water' | 'wheel' | 'laptop'

/** One thing to do at one place. */
type Step = { act: ActId; label: string; icon: string; spot: Spot; mins: number; hands: Hands; pose?: Pose; on?: string /* the TV that runs meanwhile */; with?: string; gain?: Partial<Record<Need, number>> /* points an hour, for steps that are only a part of the whole */ }
type Phase = 'idle' | 'walk' | 'queue' | 'in' | 'act' | 'out'
export type Being = {
  id: string; r: Resident; guest: boolean; leaves: number // minute a guest goes home
  needs: Record<Need, number>
  x: number; y: number; z: number; rot: number; pose: Pose; hands: Hands; moving: number // walking speed, m/s
  phase: Phase; steps: Step[]; step: Step | null; next: Step[] | null // `next`: what was ordered meanwhile
  path: V[]; k: number; until: number; from: [number, number, number, number]; waits: number; asked: boolean // asked: ordered by the user
  away: boolean; last: ActId[]; bed: Spot | null; wake: number; sleepy: number; out: [number, number]; gone: number; walked: number; hello: number
  aside: string; after: number // the door they have made way for, and how many corners of the path come after that
}
export type LogLine = { id: number; t: number; who: string; icon: string; text: string }
export type Stats = { rooms: Record<string, number>; used: Record<string, number>; waited: number; trail: Float32Array }

export type ActId = 'sleep' | 'nap' | 'toilet' | 'shower' | 'tub' | 'teeth' | 'dress' | 'mirror' | 'cook' | 'eat' | 'snack' | 'dishes' | 'work' | 'study' | 'tv' | 'read' | 'phone' | 'game' | 'race' | 'piano' | 'dance' | 'run' | 'cycle' | 'yoga' | 'play' | 'clean' | 'laundry' | 'water' | 'air' | 'talk' | 'outing' | 'dogwalk' | 'commute' | 'home'
type Act = { label: string; icon: string; name: string /* in the menu of a piece of furniture */; hands: Hands; mins: [number, number]; gain: Partial<Record<Need, number>> /* points an hour */; fills?: Partial<Record<Need, number>> /* how well it answers a need, 0..1 */; base: number; traits?: Partial<Record<Trait, number>>; use?: Use[]; who?: 'adult' | 'child'; host?: boolean /* not for guests */; when?: (h: number, weekend: boolean) => number }

const between = (h: number, a: number, b: number) => (a < b ? h >= a && h < b : h >= a || h < b)
const evening = (h: number) => (between(h, 18, 23) ? 1.7 : between(h, 23, 7) ? 0.4 : 1)
export const ACTS: Record<ActId, Act> = {
  sleep: { label: 'sleeping', icon: '💤', name: 'Sleep', hands: 'none', mins: [360, 560], gain: { energy: 12 }, base: 0, use: ['bed'], host: true },
  nap: { label: 'taking a nap', icon: '😴', name: 'Take a nap', hands: 'none', mins: [30, 70], gain: { energy: 14 }, fills: { energy: 0.5 }, base: 0, use: ['bed'], traits: { lazy: 2 }, host: true, when: (h) => (between(h, 12, 18) ? 1 : 0.2) },
  toilet: { label: 'in the toilet', icon: '🚽', name: 'Use the toilet', hands: 'none', mins: [4, 9], gain: { bladder: 1100 }, fills: { bladder: 3 }, base: 0, use: ['wc'] },
  shower: { label: 'taking a shower', icon: '🚿', name: 'Take a shower', hands: 'wash', mins: [9, 18], gain: { hygiene: 340 }, fills: { hygiene: 1.7 }, base: 0, use: ['shower'], host: true, when: (h) => (between(h, 6, 10) || between(h, 20, 24) ? 1.6 : 0.8) },
  tub: { label: 'having a bath', icon: '🛁', name: 'Have a bath', hands: 'none', mins: [22, 45], gain: { hygiene: 170, fun: 18, energy: 4 }, fills: { hygiene: 1.5, fun: 0.2 }, base: 0, use: ['tub'], host: true, when: (h) => (between(h, 18, 24) ? 1.6 : 0.6) },
  teeth: { label: 'brushing teeth', icon: '🪥', name: 'Wash and brush teeth', hands: 'wash', mins: [4, 7], gain: { hygiene: 110 }, fills: { hygiene: 0.5 }, base: 0.06, use: ['basin'], when: (h) => (between(h, 6, 10) || between(h, 21, 24) ? 2.4 : 0.4) },
  dress: { label: 'choosing clothes', icon: '👕', name: 'Choose clothes', hands: 'reach', mins: [4, 9], gain: { fun: 6 }, base: 0.08, use: ['clothes'], host: true, when: (h) => (between(h, 6, 10) ? 3 : 0.4) },
  mirror: { label: 'at the mirror', icon: '💄', name: 'Look in the mirror', hands: 'reach', mins: [3, 12], gain: { fun: 10, hygiene: 12 }, base: 0.06, use: ['mirror'], when: (h) => (between(h, 7, 10) ? 2 : 0.7) },
  cook: { label: 'cooking', icon: '🍳', name: 'Cook a meal', hands: 'cook', mins: [18, 40], gain: { fun: 4 }, fills: { hunger: 1.7 }, base: 0.03, use: ['cook'], who: 'adult', host: true, traits: { foodie: 2, lazy: 0.6 }, when: (h) => (between(h, 7, 10) || between(h, 12, 14.5) || between(h, 18, 21) ? 1.5 : between(h, 23, 6) ? 0.15 : 0.7) },
  eat: { label: 'eating', icon: '🍽️', name: 'Eat', hands: 'eat', mins: [16, 30], gain: { hunger: 230, social: 4 }, fills: { hunger: 2.4 }, base: 0, use: ['table'] },
  snack: { label: 'having a snack', icon: '🥪', name: 'Grab a snack', hands: 'eat', mins: [6, 12], gain: { hunger: 170 }, fills: { hunger: 0.9 }, base: 0.02, use: ['fridge'], when: (h) => (between(h, 0, 6) ? 0.4 : 1) },
  dishes: { label: 'washing up', icon: '🧽', name: 'Wash up', hands: 'wash', mins: [7, 15], gain: {}, base: 0, use: ['cook'], who: 'adult', host: true, traits: { neat: 2 } },
  work: { label: 'working', icon: '💻', name: 'Work', hands: 'type', mins: [50, 110], gain: { fun: -4 }, base: 0, use: ['desk'], who: 'adult', host: true },
  study: { label: 'doing homework', icon: '✏️', name: 'Do homework', hands: 'type', mins: [30, 60], gain: { fun: -5 }, base: 0.12, use: ['desk'], who: 'child', host: true, traits: { bookworm: 2 }, when: (h, w) => (between(h, 15, 20) ? (w ? 1 : 2.5) : 0) },
  tv: { label: 'watching TV', icon: '📺', name: 'Watch TV', hands: 'none', mins: [35, 100], gain: { fun: 24, energy: 2 }, fills: { fun: 1 }, base: 0.16, traits: { lazy: 2, active: 0.6, bookworm: 0.6 }, when: evening },
  read: { label: 'reading', icon: '📖', name: 'Read', hands: 'book', mins: [25, 80], gain: { fun: 18, energy: 2 }, fills: { fun: 0.7 }, base: 0.1, use: ['seat', 'bed', 'books'], traits: { bookworm: 3, gamer: 0.5 }, when: evening },
  phone: { label: 'on the phone', icon: '📱', name: 'Scroll the phone', hands: 'phone', mins: [8, 30], gain: { fun: 14, social: 8 }, fills: { fun: 0.4, social: 0.25 }, base: 0.1, use: ['seat'], traits: { social: 1.4 } },
  game: { label: 'playing a video game', icon: '🎮', name: 'Play a game', hands: 'type', mins: [35, 100], gain: { fun: 28 }, fills: { fun: 0.9 }, base: 0.05, use: ['desk'], traits: { gamer: 4, bookworm: 0.4 }, when: evening },
  race: { label: 'racing in the simulator', icon: '🏎️', name: 'Drive a race', hands: 'wheel', mins: [25, 70], gain: { fun: 32 }, fills: { fun: 1 }, base: 0.08, use: ['cockpit'], traits: { gamer: 3 }, when: evening },
  piano: { label: 'playing the piano', icon: '🎹', name: 'Play the piano', hands: 'piano', mins: [20, 50], gain: { fun: 22 }, fills: { fun: 0.7 }, base: 0.12, use: ['piano'], when: (h) => (between(h, 10, 21) ? 1.2 : 0) },
  dance: { label: 'dancing', icon: '💃', name: 'Dance', hands: 'dance', mins: [10, 25], gain: { fun: 40, energy: -9, hygiene: -14 }, fills: { fun: 0.6 }, base: 0.03, use: ['music'], traits: { active: 1.6, social: 1.5 }, when: (h) => (between(h, 11, 22) ? 1 : 0) },
  run: { label: 'running on the treadmill', icon: '🏃', name: 'Run', hands: 'none', mins: [20, 45], gain: { fun: 14, energy: -14, hygiene: -45 }, fills: { fun: 0.4 }, base: 0.13, use: ['run'], traits: { active: 3, lazy: 0.2 }, when: (h) => (between(h, 7, 21) ? 1 : 0) },
  cycle: { label: 'on the exercise bike', icon: '🚴', name: 'Ride', hands: 'wheel', mins: [20, 45], gain: { fun: 14, energy: -13, hygiene: -42 }, fills: { fun: 0.4 }, base: 0.13, use: ['cycle'], traits: { active: 3, lazy: 0.2 }, when: (h) => (between(h, 7, 21) ? 1 : 0) },
  yoga: { label: 'doing yoga', icon: '🧘', name: 'Do yoga', hands: 'none', mins: [20, 45], gain: { fun: 18, energy: 3, hygiene: -10 }, fills: { fun: 0.5 }, base: 0.12, use: ['yoga'], traits: { active: 2.5 }, when: (h) => (between(h, 6, 22) ? 1.2 : 0) },
  play: { label: 'playing on the floor', icon: '🧸', name: 'Play on the floor', hands: 'reach', mins: [25, 70], gain: { fun: 36 }, fills: { fun: 1.3 }, base: 0.25, use: ['toys'], who: 'child' },
  clean: { label: 'cleaning', icon: '🧹', name: 'Clean the flat', hands: 'sweep', mins: [6, 12], gain: { hygiene: -8 }, base: 0.05, who: 'adult', host: true, traits: { neat: 3.5, lazy: 0.3 }, when: (h, w) => (between(h, 9, 20) ? (w ? 2 : 1) : 0) },
  laundry: { label: 'doing the laundry', icon: '🧺', name: 'Do the laundry', hands: 'reach', mins: [5, 10], gain: {}, base: 0.05, use: ['washer'], who: 'adult', host: true, traits: { neat: 2 }, when: (h, w) => (between(h, 8, 21) ? (w ? 1.6 : 1) : 0) },
  water: { label: 'watering the plants', icon: '🪴', name: 'Water', hands: 'water', mins: [2, 5], gain: { fun: 20 }, base: 0.06, use: ['plant'], host: true, when: (h) => (between(h, 8, 21) ? 1 : 0) },
  air: { label: 'getting some fresh air', icon: '🌤️', name: 'Get some fresh air', hands: 'none', mins: [6, 20], gain: { fun: 24, energy: 4 }, fills: { fun: 0.35 }, base: 0.09, use: ['air'], when: (h) => (between(h, 7, 23) ? 1 : 0.1) },
  talk: { label: 'chatting', icon: '💬', name: 'Chat', hands: 'talk', mins: [10, 28], gain: { social: 95, fun: 16 }, fills: { social: 1.6 }, base: 0.06, traits: { social: 2.4 } },
  outing: { label: 'out for a walk', icon: '🚶', name: 'Go out', hands: 'none', mins: [50, 160], gain: { fun: 20, social: 16, energy: -3 }, fills: { fun: 0.6, social: 0.5 }, base: 0.04, who: 'adult', host: true, traits: { active: 1.8, social: 1.6, lazy: 0.4 }, when: (h, w) => (between(h, 10, 20) ? (w ? 2.2 : 0.8) : 0) },
  dogwalk: { label: 'walking the dog', icon: '🐕', name: 'Walk the dog', hands: 'none', mins: [20, 40], gain: { fun: 14, energy: -3 }, base: 0, who: 'adult', host: true },
  commute: { label: 'at work', icon: '💼', name: '', hands: 'none', mins: [0, 0], gain: { social: 9 }, base: 0 },
  home: { label: 'gone home', icon: '👋', name: '', hands: 'none', mins: [0, 0], gain: {}, base: 0 },
}
const DECAY: Record<Need, number> = { energy: 4.7, hunger: 9.5, bladder: 11, hygiene: 4.6, fun: 8, social: 5.5 } // points an hour
const ASLEEP: Partial<Record<Need, number>> = { energy: 0, hunger: 3.5, bladder: 5.5, hygiene: 2, fun: 0, social: 0 }
const SHARED = new Set<ActId>(['tv', 'eat', 'dance', 'game', 'play', 'talk']) // company while doing the same thing in the same room
const PRIVATE = new Set<Use>(['wc', 'shower', 'tub'])
const FIXED = new Set<ActId>(['sleep', 'toilet', 'shower', 'tub', 'commute', 'outing', 'dogwalk', 'home', 'cook', 'work'])
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const START = 6 * 60 + 40 // Monday morning, just before everybody gets up

export const dayName = (t: number) => DAYS[Math.floor(t / 1440) % 7]
export const isWeekend = (t: number) => Math.floor(t / 1440) % 7 > 4
export const mood = (b: Pick<Being, 'needs'>) => { const v = Object.values(b.needs); return (v.reduce((a, c) => a + c, 0) / v.length) * 0.6 + Math.min(...v) * 0.4 }
export const moodIcon = (m: number) => (m > 70 ? '😄' : m > 52 ? '🙂' : m > 36 ? '😐' : m > 20 ? '😟' : '😫')

const NAMES = { a: ['Olena', 'Andrii', 'Sofiia', 'Maksym', 'Iryna', 'Taras', 'Kateryna', 'Roman'], c: ['Marko', 'Zlata', 'Danylo', 'Mila'], cat: ['Murchyk', 'Bilka', 'Simba'], dog: ['Reks', 'Bublyk', 'Luna'] }
const TOPS = ['#c8553d', '#3d6f9e', '#6b8f5e', '#e0a43a', '#7b5ea7', '#3f8f8a', '#b8506f', '#5a6472'], LEGS = ['#2f3b52', '#4a4a4f', '#6a5442', '#38506b'], HAIR = ['#3a2a1e', '#7a5230', '#1f1c1b', '#c79a55', '#8a3f22', '#a9a39b'], SKIN = ['#f0c9a8', '#e3b08a', '#c98d64', '#8d5a3b', '#f5d6bd'], FUR = { cat: ['#d98b45', '#5a5d63', '#efe9df', '#2b2a2c'], dog: ['#b98a58', '#e8dcc6', '#4a3a30'] }
/** A new resident with a name that is not taken yet. */
export function newResident(kind: Resident['kind'], have: Resident[], rnd = Math.random): Resident {
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)], n = have.filter((q) => q.kind === kind).length, names = NAMES[kind === 'adult' ? 'a' : kind === 'child' ? 'c' : kind], name = names.find((q) => !have.some((x) => x.name === q)) ?? names[0] + ' ' + (n + 1)
  const pet = kind === 'cat' || kind === 'dog', fresh = TOPS.filter((c) => !have.some((x) => x.top === c)), traits = (Object.keys(TRAITS) as Trait[]).slice(1)
  return { id: 'p' + Math.floor(rnd() * 1e9).toString(36), name, kind, job: pet ? 'none' : kind === 'child' ? 'school' : n % 2 ? 'office' : 'remote', trait: pet ? 'none' : pick(traits), top: pet ? pick(FUR[kind]) : pick(fresh.length ? fresh : TOPS), legs: pick(LEGS), hair: pick(HAIR), skin: pick(SKIN), long: n % 2 === 0 }
}
/** Who would live here: as many people as there are places to sleep, and a cat. */
export function defaultHousehold(w: World, rnd = Math.random): Resident[] {
  const beds = w.spots.filter((s) => s.use === 'bed'), kids = beds.filter((s) => s.small).length, out: Resident[] = []
  for (let i = 0; i < Math.max(1, Math.min(3, beds.length - kids)); i++) out.push(newResident('adult', out, rnd))
  for (let i = 0; i < Math.min(2, kids); i++) out.push(newResident('child', out, rnd))
  out.push(newResident('cat', out, rnd))
  return out
}

/** A screen can be watched from this seat. */
const faces = (q: Spot, t: { x: number; z: number }) => { const dx = t.x - q.x, dz = t.z - q.z, d = Math.hypot(dx, dz); return d > 0.9 && (Math.sin(q.rot) * dx + Math.cos(q.rot) * dz) / d > 0.35 }

export class LifeSim {
  t = START
  beings: Being[] = []
  log: LogLine[] = []
  stats: Stats
  meals = 0; dirty = 0 // cooked portions left, plates to wash
  lock = new Map<number, string>() // bathroom → who is in it
  party = 0 // until this minute there is a party
  w: World
  private rnd: () => number
  private taken = new Map<string, string>() // place → who has it or is on the way to it
  private n = 0
  private guestDay = -1

  constructor(w: World, people: Resident[], rnd: () => number = Math.random) {
    this.w = w; this.rnd = rnd
    this.stats = { rooms: {}, used: {}, waited: 0, trail: new Float32Array(w.nx * w.nz) }
    this.setPeople(people)
  }

  // ───────── who is here
  setPeople(list: Resident[]) {
    for (const b of this.beings) if (!b.guest && !list.some((r) => r.id === b.id)) this.free(b)
    const old = new Map(this.beings.map((b) => [b.id, b]))
    this.beings = [...list.map((r) => { const b = old.get(r.id); if (!b) return this.born(r); b.r = r; return b }), ...this.beings.filter((b) => b.guest)]
    this.giveBeds()
    for (const b of this.beings) if (!old.has(b.id) && b.bed && this.isNight() && !pet(b)) this.toBed(b)
  }
  private born(r: Resident, guest = false): Being {
    const j = (v: number, d: number) => v + (this.rnd() - 0.5) * 2 * d, any = this.randomCell(), [x, z] = any < 0 ? [0, 0] : cellPos(this.w, any), early = r.job === 'office' || r.job === 'school'
    return { id: r.id, r, guest, leaves: 0, needs: { energy: j(88, 8), hunger: j(58, 10), hygiene: j(60, 15), bladder: j(48, 14), fun: j(65, 15), social: j(65, 15) }, x, y: 0, z, rot: this.rnd() * 6, pose: 'stand', hands: 'none', moving: 0, phase: 'idle', steps: [], step: null, next: null, path: [], k: 0, until: 0, from: [x, 0, z, 0], waits: 0, asked: false, away: false, last: [], bed: null, wake: early ? j(6.9, 0.3) : j(7.8, 0.7), sleepy: r.kind === 'child' ? j(21, 0.4) : j(22.9, 0.7), out: r.job === 'school' ? [j(8, 0.1), j(14.8, 0.4)] : [j(8.4, 0.3), j(17.8, 0.6)], gone: -1, walked: 0, hello: 0, aside: '', after: 0 }
  }
  private giveBeds() {
    const beds = this.w.spots.filter((s) => s.use === 'bed'), left = new Set(beds)
    for (const b of this.beings) b.bed = null
    const people = this.beings.filter((b) => !pet(b) && !b.guest), take = (b: Being, f: (s: Spot) => boolean) => { if (b.bed) return; const s = [...left].find(f); if (s) { b.bed = s; left.delete(s) } }
    for (const b of people) take(b, (s) => (b.r.kind === 'child') === !!s.small)
    for (const b of people) take(b, () => true)
  }
  /** Residents without a bed of their own: they sleep on a sofa or on the floor. */
  bedless() { return this.beings.filter((b) => !pet(b) && !b.guest && !b.bed) }
  /** The flat was changed: everybody stops, looks around and goes on. */
  setWorld(w: World) {
    const same = w.nx === this.w.nx && w.nz === this.w.nz && w.x0 === this.w.x0 && w.z0 === this.w.z0
    this.w = w; this.taken.clear(); this.lock.clear()
    if (!same) this.stats.trail = new Float32Array(w.nx * w.nz)
    for (const b of this.beings) { if (b.away) continue; const c = nearest(w, b.x, b.z, -1, true, 50); if (c >= 0) [b.x, b.z] = cellPos(w, c); this.stand(b) }
    this.giveBeds()
  }
  private stand(b: Being) { b.phase = 'idle'; b.steps = []; b.step = null; b.next = null; b.pose = 'stand'; b.hands = 'none'; b.y = 0; b.moving = 0; b.asked = false }
  private toBed(b: Being) { // the simulation starts with people in their beds
    const s = this.sleep(b)?.[0]
    if (!s) return
    s.mins = 600; b.step = s; this.take(b, s.spot); b.phase = 'act'; b.x = s.spot.x; b.y = s.spot.y; b.z = s.spot.z; b.rot = s.spot.rot; b.pose = 'lie'; b.until = this.t + 600
  }
  invite(n = 1, party = false) {
    if (!this.w.exit) return false
    for (let i = 0; i < n && this.beings.filter((b) => b.guest).length < 4; i++) {
      const b = this.born({ ...newResident('adult', this.beings.map((q) => q.r), this.rnd), job: 'none' }, true), e = this.w.exit
      ;[b.x, b.z] = e.outside; b.rot = e.rot + Math.PI; b.needs = { energy: 90, hunger: 55, hygiene: 95, bladder: 70, fun: 45, social: 25 }
      b.leaves = this.t + (party ? 200 : 110) + this.rnd() * 90; b.phase = 'out'; b.from = [b.x, 0, b.z, b.rot]; b.k = -i * 1.5
      b.step = this.exitStep('home', 0) // coming in is the end of a stay outside
      this.beings.push(b); this.say(b, '🔔', 'comes to visit')
    }
    if (party) { this.party = this.t + 180; this.say(null, '🎉', 'The party starts') }
    return true
  }

  // ───────── time
  hour() { return (this.t / 60) % 24 }
  private isNight() { return between(this.hour(), 22.5, 6.9) }
  /** Nobody is up: the time can run faster. */
  quiet() { return this.beings.length > 0 && this.beings.every((b) => b.away || (b.phase === 'act' && b.step?.act === 'sleep') || pet(b)) }
  /** `dt` seconds on the screen are `min` minutes in the flat; people walk `pace` times faster than in real life, otherwise a way to the kitchen would take hours. */
  step(dt: number, min: number, pace = 1) {
    this.t += min
    this.moveDoors(dt * pace)
    for (const b of [...this.beings]) this.live(b, dt * pace, min)
    const day = Math.floor(this.t / 1440), h = this.hour()
    if (this.guestDay !== day && h > 16.5) { this.guestDay = day; if (this.w.exit && this.beings.some((b) => !b.guest && !b.away && !pet(b)) && this.rnd() < (isWeekend(this.t) ? 0.6 : 0.25)) this.invite(1 + Math.floor(this.rnd() * 2)) }
  }

  private live(b: Being, dt: number, min: number) {
    this.feel(b, min)
    b.moving = 0
    if (b.phase === 'idle') this.decide(b)
    const s = b.step
    if (b.phase === 'walk') this.walk(b, dt)
    else if (b.phase === 'queue' && s) { // the bathroom is busy
      this.stats.waited += min; b.waits += min
      if (!this.lock.has(s.spot.room)) this.go(b, s)
      else if (b.waits > 45 || b.next) { this.free(b); this.stand2(b) }
    } else if (b.phase === 'in' && s) {
      if (s.spot.id === 'exit' && !this.passable(this.w.exit!.key)) return // the entrance door opens first
      b.k = Math.min(1, b.k + dt * (s.spot.id === 'exit' ? 1 : 1.8))
      this.glide(b, b.from, [s.spot.x, s.spot.y, s.spot.z, s.spot.rot], b.k)
      if (b.k > 0.35) { b.pose = s.pose ?? s.spot.pose; b.hands = s.hands }
      if (b.k >= 1) { b.phase = 'act'; b.until = this.t + s.mins; this.begin(b, s) }
    } else if (b.phase === 'act' && s) { if (this.over(b, s)) { if (this.t < b.until) b.steps = []; else this.end(b, s); b.phase = 'out'; b.k = 0; b.from = [b.x, b.y, b.z, s.spot.id === 'exit' ? this.w.exit!.rot + Math.PI : b.rot]; /* they come in face first */ b.pose = 'stand'; b.hands = 'none'; b.away = false } }
    else if (b.phase === 'out' && s) {
      if (s.spot.id === 'exit' && b.k >= 0 && !this.passable(this.w.exit!.key)) return
      b.k += dt * (s.spot.id === 'exit' ? 1 : 2.2)
      this.glide(b, b.from, [s.spot.ax, 0, s.spot.az, b.from[3]], Math.max(0, Math.min(1, b.k)))
      if (b.k >= 1) { this.free(b); const n = b.next ?? (b.needs.bladder < 8 && !pet(b) ? [] : b.steps); b.next = null; if (n.length) this.start(b, n); else this.stand(b) }
    }
  }
  private stand2(b: Being) { const n = b.next, asked = b.asked && !!n; this.stand(b); b.asked = asked; if (n) this.start(b, n) }
  private glide(b: Being, a: number[], z: number[], k: number) {
    const e = k * k * (3 - 2 * k); let d = (z[3] - a[3]) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2
    b.x = a[0] + (z[0] - a[0]) * e; b.y = a[1] + (z[1] - a[1]) * e; b.z = a[2] + (z[2] - a[2]) * e; b.rot = a[3] + d * e
  }
  private walk(b: Being, dt: number) {
    let left = (b.r.kind === 'child' ? 1.15 : pet(b) ? 1.5 : 1.3) * dt
    const cap = left, gate = this.ahead(b)
    if (gate) {
      const { d, far, into } = gate, by = this.shutBy(into)
      if (by && by !== b.id && far < 1.2 && roomAt(this.w, b.x, b.z) !== into) { // somebody has locked it
        if (pet(b)) { this.stand(b); return }
        if (b.step && b.step.spot.room === into) { this.free(b); b.phase = 'queue'; b.waits = 0; return }
        left = 0
      } else if (!this.passable(d.key)) {
        const front = d.leaf && (b.x - d.x) * d.n[0] * d.swing + (b.z - d.z) * d.n[1] * d.swing > 0
        if (!front) left = Math.max(0, Math.min(left, far - (b.r.kind === 'dog' ? 0.6 : 0.42)))
        else if (b.aside !== d.key && away(b, (x, z) => sweepDist(d, x, z)) < girth(b)) this.stepAside(b, d) // it opens towards them
        else if (b.aside !== d.key || b.path.length === b.after) { const [X, Z] = b.path[0], L = Math.hypot(X - b.x, Z - b.z) || 1, k = left / L; if (far < 0.4 || away(b, (x, z) => sweepDist(d, x, z), b.x + (X - b.x) * k, b.z + (Z - b.z) * k) < girth(b) + 0.02) left = 0 }
      }
    }
    const held = cap - left
    while (left > 0 && b.path.length) {
      const [x, z] = b.path[0], dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz)
      if (d > 0.02) { let q = (Math.atan2(dx, dz) - b.rot) % (Math.PI * 2); if (q > Math.PI) q -= Math.PI * 2; if (q < -Math.PI) q += Math.PI * 2; b.rot += q * Math.min(1, dt * 9) }
      const go = Math.min(d, left), was = cellAt(this.w, b.x, b.z)
      if (d > 0) { b.x += (dx / d) * go; b.z += (dz / d) * go }
      const c = cellAt(this.w, b.x, b.z)
      if (c >= 0 && c !== was && !pet(b)) this.stats.trail[c]++
      b.walked += go; left -= go
      if (go >= d - 1e-6) b.path.shift()
    }
    b.moving = dt > 0 ? (1.3 * (cap - held - Math.max(0, left))) / cap : 0
    if (b.next) { this.free(b); this.stand2(b); return }
    if (!b.path.length && b.step) {
      if (this.lock.get(b.step.spot.room) && this.lock.get(b.step.spot.room) !== b.id && this.closed(b.step)) { b.phase = 'queue'; b.waits = 0; return }
      if (Math.hypot(b.step.spot.ax - b.x, b.step.spot.az - b.z) > 0.3) { this.go(b, b.step); return } // went to wait at the door, and the room is free by now
      b.phase = 'in'; b.k = 0; b.from = [b.x, 0, b.z, b.rot]
    }
  }

  // ───────── doors
  private open = new Map<string, number>() // 0 = shut, 1 = wide open
  /** How far a door stands open when nobody needs it: as the user has left it. */
  rest = (d: LifeDoor): number => d.rest
  private passable(key: string) { return (this.open.get(key) ?? 0) > 0.92 }
  /** Who has locked a room from the inside. */
  private shutBy(room: number) { const id = this.lock.get(room), who = id ? this.beings.find((b) => b.id === id) : null; return who && who.phase !== 'walk' ? who.id : null }
  /** The next door on the way of somebody who walks: how far it is and the room behind it. */
  private ahead(b: Being, reach = 2) {
    let x = b.x, z = b.z, gone = 0
    for (const [X, Z] of b.path) {
      const L = Math.hypot(X - x, Z - z); let best: { d: LifeDoor; far: number; into: number } | null = null
      for (const d of this.w.doors) {
        const s = (x - d.x) * d.n[0] + (z - d.z) * d.n[1], e = (X - d.x) * d.n[0] + (Z - d.z) * d.n[1]
        if (s > 0 === e > 0) continue
        const k = s / (s - e), far = gone + L * k
        if (Math.abs((x + (X - x) * k - d.x) * d.n[1] - (z + (Z - z) * k - d.z) * d.n[0]) < d.w / 2 + 0.05 && far < reach && (!best || far < best.far)) best = { d, far, into: d.rooms[s > 0 ? 1 : 0] }
      }
      if (best) return best
      gone += L; x = X; z = Z
      if (gone > reach) return null
    }
    return null
  }
  /** Out of the way of a door that is about to open, and then on to where they were going. */
  private stepAside(b: Being, d: LifeDoor) {
    const room = roomAt(this.w, b.x, b.z), r = b.r.kind === 'dog' ? 0.5 : pet(b) ? 0.38 : girth(b) + 0.06; b.aside = d.key; b.after = b.path.length
    let best = -1, bd = 2.5
    for (const c of this.w.rooms[room]?.cells ?? []) {
      if (!this.w.main[c] || this.w.cost[c] > 12) continue
      const [x, z] = cellPos(this.w, c), k = Math.hypot(x - b.x, z - b.z)
      if (k < bd && sweepDist(d, x, z) > r) { bd = k; best = c }
    }
    const to = b.path.at(-1)!, spot = best < 0 ? null : cellPos(this.w, best), p = spot && findPath(this.w, [b.x, b.z], spot), q = spot && findPath(this.w, spot, to)
    if (p && q) { b.path = [...p.slice(1), ...q.slice(1)]; b.after = q.length - 1 }
  }
  private halted = new Map<string, number>() // how long a door has been held up by somebody in its way
  private moveDoors(dt: number) {
    const need = new Set<string>()
    for (const b of this.beings) {
      if (b.away) continue
      if (b.phase === 'walk') { const g = this.ahead(b), by = g && this.shutBy(g.into); if (g && (!by || by === b.id || roomAt(this.w, b.x, b.z) === g.into)) need.add(g.d.key) }
      else if ((b.phase === 'in' || b.phase === 'out') && b.step?.spot.id === 'exit') need.add(this.w.exit!.key)
    }
    for (const d of this.w.doors) {
      const rest = this.rest(d), now = this.open.get(d.key) ?? rest, locked = d.rooms.some((r) => this.shutBy(r))
      let to = need.has(d.key) ? 1 : locked ? 0 : rest
      if (to < now && this.beings.some((b) => !b.away && (b.phase !== 'act' || !b.step?.spot.item) && Math.hypot(b.x - d.x, b.z - d.z) < d.w + 0.15)) to = now // it does not hit whoever is still in its way
      const next = now + Math.max(-dt * 1.6, Math.min(dt * 2.6, to - now)), held = this.halted.get(d.key) ?? 0
      if (next !== now && held < 4 && this.beings.some((b) => { if (b.away || b.y > 0.05) return false; const k = away(b, (x, z) => leafDist(d, next, x, z)); return k < girth(b) && k < away(b, (x, z) => leafDist(d, now, x, z)) })) { this.halted.set(d.key, held + dt); this.open.set(d.key, now); continue } // never through a person
      if (next === now) this.halted.delete(d.key)
      this.open.set(d.key, next)
    }
  }
  /** The doors that do not stand as the user has left them. */
  doors(): Map<string, number> { return new Map(this.w.doors.flatMap((d) => { const v = this.open.get(d.key); return v === undefined || (Math.abs(v - this.rest(d)) < 1e-3 && !(d.glazed && v > 0)) /* a sash left open by the user leans into the way */ ? [] : [[d.key, v] as [string, number]] })) }

  private feel(b: Being, min: number) {
    const s = b.phase === 'act' ? b.step : null, h = min / 60, asleep = s?.act === 'sleep' || s?.act === 'nap'
    for (const { id } of NEEDS) {
      const down = asleep ? (id === 'hunger' && b.needs.hunger < 15 ? 0 : ASLEEP[id] ?? DECAY[id]) : b.away && id !== 'energy' ? ((id === 'bladder' && b.needs.bladder < 60) || (id === 'hunger' && b.needs.hunger < 25) ? 0 : DECAY[id] * 0.4) /* they eat and go to the toilet there */ : DECAY[id]
      const up = s ? (s.gain ?? ACTS[s.act].gain)[id] ?? 0 : 0
      b.needs[id] = Math.max(0, Math.min(100, b.needs[id] + (up > 0 ? up : up - down) * h))
    }
    if (pet(b)) { b.needs.hygiene = b.needs.bladder = 80; b.needs.social = Math.max(40, b.needs.social) }
    if (b.hello > this.t) b.needs.social = Math.min(100, b.needs.social + 80 * h) // somebody is talking to them
    if (s && !pet(b) && !b.away) {
      if (SHARED.has(s.act) && this.beings.some((q) => q !== b && !pet(q) && q.phase === 'act' && q.step?.act === s.act && q.step.spot.room === s.spot.room)) b.needs.social = Math.min(100, b.needs.social + 26 * h)
      const id = this.w.rooms[s.spot.room]?.id; if (id && !asleep) this.stats.rooms[id] = (this.stats.rooms[id] ?? 0) + min
      if (s.spot.item) this.stats.used[s.spot.item] = (this.stats.used[s.spot.item] ?? 0) + min
      if (s.on) this.stats.used[s.on] = (this.stats.used[s.on] ?? 0) + min
      if (s.spot.chair) this.stats.used[s.spot.chair.id] = (this.stats.used[s.spot.chair.id] ?? 0) + min
    }
    if (b.needs.bladder <= 0 && !b.away) { b.needs.bladder = 70; b.needs.hygiene = Math.min(b.needs.hygiene, 12); this.say(b, '💦', this.w.spots.some((q) => q.use === 'wc') ? 'did not make it to the toilet' : 'needs a toilet, but there is none') }
  }

  /** Is this activity finished? */
  private over(b: Being, s: Step) {
    if (b.next) return true
    if (s.act === 'sleep') return b.needs.bladder < 9 || (b.needs.energy > 75 && between(this.hour(), (b.wake + (isWeekend(this.t) ? 1.3 : 0)) % 24, 20)) || this.t > b.until + 240
    if (this.t >= b.until) return true
    if (b.guest && this.t > b.leaves + 20) return true
    if (b.away || pet(b) || s.act === 'toilet') return false
    if (s.act === 'talk') { const q = this.beings.find((x) => x.id === s.with); if (!q || q.away || q.phase === 'walk' || Math.hypot(q.x - b.x, q.z - b.z) > 2) return true }
    if (b.needs.hunger < 18 && !b.asked && !['eat', 'cook', 'snack', 'shower', 'tub', 'nap'].includes(s.act) && this.w.spots.some((q) => q.use === 'cook')) return true // leaves it for something to eat
    return b.needs.bladder < 8 || (!!this.duty(b) && !b.asked) || (b.needs.energy < 4 && s.act !== 'nap')
  }
  private begin(b: Being, s: Step) {
    if (s.spot.id === 'exit') { b.away = true; if (s.act === 'home') { this.say(b, '👋', 'goes home'); this.beings = this.beings.filter((q) => q !== b); return } }
    if (s.act === 'dogwalk') for (const d of this.beings) if (d.r.kind === 'dog') { this.free(d); this.stand(d); d.away = true; [d.x, d.z] = this.w.exit!.outside; d.phase = 'act'; d.step = this.exitStep('dogwalk', s.mins + 1); d.until = b.until + 1 }
    if (s.act === 'talk') { const q = this.beings.find((x) => x.id === s.with); if (q) { if (s.spot.use !== 'seat') b.rot = Math.atan2(q.x - b.x, q.z - b.z);  q.hello = this.t + s.mins } }
    if (b.last.at(-1) !== s.act) { b.last = [...b.last, s.act].slice(-4); if (!pet(b)) this.say(b, s.icon, 'is ' + (s.act === 'commute' ? (b.r.job === 'school' ? 'at school' : 'at work') : s.label)) }
  }
  private end(b: Being, s: Step) {
    if (s.act === 'cook' && !b.steps.some((q) => q.act === 'cook')) { // dinner is ready: whoever is hungry comes to the table
      const hungry = this.beings.filter((q) => q !== b && !pet(q) && !q.away && q.needs.hunger < 82 && q.phase === 'act' && q.step && !FIXED.has(q.step.act) && !q.asked && !q.next)
      if (this.rnd() < 0.45) this.meals++ // something is left for later
      this.say(b, '🍲', 'has cooked ' + mealOf(this.hour()))
      for (const q of hungry) { const p = this.plan(q, 'eat'); if (p) q.next = p }
    }
    if (s.act === 'eat') this.dirty++
    if (s.act === 'dishes') this.dirty = 0
  }

  // ───────── places
  private take(b: Being, s: Spot) { if (s.id !== 'exit') this.taken.set(s.id, b.id); if (PRIVATE.has(s.use) && this.w.rooms[s.room]?.kind === 'bath') this.lock.set(s.room, b.id) }
  private free(b: Being) { for (const [k, v] of this.taken) if (v === b.id) this.taken.delete(k); for (const [k, v] of this.lock) if (v === b.id) this.lock.delete(k) }
  /** A place in a bathroom that somebody has locked. */
  private closed(s: Step) { return this.w.rooms[s.spot.room]?.kind === 'bath' && s.spot.item !== null }
  private spots(b: Being, uses: Use[], item?: string) {
    return this.w.spots.filter((s) => uses.includes(s.use) && (!item || s.item === item || s.chair?.id === item) && !(s.small && b.r.kind === 'adult' && s.use !== 'bed') && (!this.taken.has(s.id) || this.taken.get(s.id) === b.id))
      .map((s) => ({ s, d: Math.hypot(s.x - b.x, s.z - b.z) + this.rnd() * 3.5 })).sort((p, q) => p.d - q.d).map((q) => q.s)
  }
  /** Nobody stands or lies in a doorway or beside a door. */
  private noDoor(c: number) { const [x, z] = cellPos(this.w, c); return !this.w.doors.some((d) => { const k = Math.hypot(x - d.x, z - d.z); return k < d.w + 0.2 || (k < d.w + 0.8 && sweepDist(d, x, z) < 0.55) }) }
  private randomCell(room = -1) { const all = (room >= 0 ? [this.w.rooms[room]] : this.w.rooms.filter((r) => r.kind !== 'bath')).flatMap((r) => r.cells).filter((c) => this.w.main[c] && this.w.cost[c] === 1), clear = all.filter((c) => this.noDoor(c)); if (clear.length) return clear[Math.floor(this.rnd() * clear.length)]; return all.length ? all[Math.floor(this.rnd() * all.length)] : -1 }
  private floorSpot(c: number, use: Use = 'air', pose: Pose = 'stand'): Spot { const [x, z] = cellPos(this.w, c); return { id: 'floor/' + ++this.n, item: null, use, room: this.w.room[c], x, y: 0, z, rot: this.rnd() * 6.28, pose, ax: x, az: z } }

  // ───────── what to do
  private make(act: ActId, spot: Spot, more: Partial<Step> = {}): Step { const A = ACTS[act]; return { act, label: A.label, icon: A.icon, spot, mins: A.mins[0] + this.rnd() * (A.mins[1] - A.mins[0]), hands: A.hands, ...more } }
  private exitStep(act: ActId, mins: number): Step { const e = this.w.exit!; return this.make(act, { id: 'exit', item: null, use: 'air', room: e.room, x: e.outside[0], y: 0, z: e.outside[1], rot: e.rot, pose: 'stand', ax: e.inside[0], az: e.inside[1] }, { mins }) }
  private sleep(b: Being): Step[] | null {
    if (b.bed) { const by = this.taken.get(b.bed.id); if (!by || by === b.id) return [this.make('sleep', b.bed)] }
    const sofa = this.w.spots.find((s) => s.use === 'seat' && ['sofa', 'lSofa'].includes(this.w.items.get(s.item!)?.type ?? '') && !this.w.spots.some((q) => q.item === s.item && this.taken.has(q.id)))
    if (sofa) { const f = this.w.items.get(sofa.item!)!; return [this.make('sleep', { ...sofa, x: f.x + Math.sin(f.rot) * 0.08, z: f.z + Math.cos(f.rot) * 0.08, rot: f.rot + Math.PI / 2, pose: 'lie' }, { pose: 'lie' })] }
    const room = this.w.rooms.findIndex((r) => ['bedroom', 'living', 'open'].includes(r.kind)), c = this.randomCell(room)
    return c < 0 ? null : [this.make('sleep', this.floorSpot(c, 'bed', 'lie'), { label: 'sleeping on the floor' })]
  }
  /** Seats from which a screen can be watched. */
  private viewers(b: Being, item?: string) {
    const own = !!item && !this.w.tvs.some((t) => t.id === item), tvs = this.w.tvs.filter((t) => !item || own || t.id === item), seats = this.spots(b, ['seat', 'bed'], own ? item : undefined) // `item`: a screen, or a seat in front of one
    for (const t of tvs.sort(() => this.rnd() - 0.5)) {
      const s = seats.filter((q) => q.room === t.room && (q.use !== 'bed' || !this.beings.some((x) => x !== b && x.bed === q && x.step?.act === 'sleep'))).find((q) => faces(q, t))
      if (s) return { t, s }
    }
    const t = tvs[0]; if (!t || own) return null
    const free = this.w.rooms[t.room].cells.filter((q) => this.w.main[q] && this.w.cost[q] === 1).filter((q) => { const [x, z] = cellPos(this.w, q), d = Math.hypot(x - t.x, z - t.z); return d > 1.5 && d < 2.8 }), c = free[Math.floor(this.rnd() * free.length)]
    if (c === undefined) return null
    const s = this.floorSpot(c); s.rot = Math.atan2(t.x - s.x, t.z - s.z)
    return { t, s }
  }
  /** The steps of an activity, or null when there is no place for it (or it is taken). `item`: only at this piece of furniture. */
  plan(b: Being, act: ActId, item?: string): Step[] | null {
    const A = ACTS[act], first = (uses: Use[], id = item) => this.spots(b, uses, id)[0] as Spot | undefined
    const seat = () => first(['seat'], undefined) ?? first(['table'], undefined)
    switch (act) {
      case 'sleep': case 'nap': {
        if (item) { const s = first(['bed']); return s ? [this.make(act, s)] : null }
        const p = this.sleep(b); return p && act === 'nap' ? p.map((s) => this.make('nap', s.spot, { pose: 'lie' })) : p
      }
      case 'tv': { const v = this.viewers(b, item); return v && [this.make('tv', v.s, { on: v.t.id })] }
      case 'cook': {
        const f = first(['fridge'], undefined), a = first(['cook']), h = this.hour(), label = 'cooking ' + mealOf(h)
        if (!a) return null
        const e = this.plan(b, 'eat') ?? []
        return [...(f ? [this.make('cook', f, { label: 'looking into the fridge', icon: '🧊', mins: 3, hands: 'reach' })] : []), this.make('cook', a, { label, mins: h < 11 ? 8 + this.rnd() * 10 : A.mins[0] + this.rnd() * 22 }), ...e]
      }
      case 'eat': { const s = first(['table']) ?? (item ? undefined : seat()); if (s) return [this.make('eat', s)]; const c = nearestIn(this, b, 'cook'); return c < 0 ? null : [this.make('eat', this.floorSpot(c), { label: 'eating standing up' })] }
      case 'snack': { const f = first(['fridge']) ?? first(['cook']), s = this.rnd() < 0.6 ? seat() : undefined; if (!f) return null; return [this.make('snack', f, { label: 'looking for a snack', mins: 2, hands: 'reach', gain: {} }), s ? this.make('snack', s) : this.make('snack', f)] }
      case 'work': { const s = first(['desk']); if (s) return [this.make('work', s)]; const q = item ? undefined : first(['table'], undefined) ?? seat(); return q ? [this.make('work', q, { hands: 'laptop', label: 'working without a desk' })] : null }
      case 'study': { const s = first(['desk']) ?? (item ? undefined : first(['table'], undefined)); return s ? [this.make('study', s)] : null }
      case 'game': { const s = first(['desk']); return s ? [this.make('game', s)] : null }
      case 'read': { const shelf = first(['books']), s = item && !shelf ? first(['seat', 'bed']) : seat() ?? b.bed ?? undefined; if (!s || (this.taken.get(s.id) ?? b.id) !== b.id) return null; return [...(shelf ? [this.make('read', shelf, { label: 'choosing a book', mins: 3, hands: 'reach' })] : []), this.make('read', s)] }
      case 'phone': { const s = this.rnd() < 0.8 || item ? first(['seat']) : undefined, c = s ? -1 : this.randomCell(); return s ? [this.make('phone', s)] : c < 0 ? null : [this.make('phone', this.floorSpot(c))] }
      case 'dance': { const m = first(['music']), living = this.w.rooms.findIndex((r) => r.kind === 'open' || r.kind === 'living'); if (m) return [this.make('dance', m)]; const c = this.randomCell(living); return c < 0 || item ? null : [this.make('dance', this.floorSpot(c))] }
      case 'clean': { const out: Step[] = []; for (let i = 0; i < 4; i++) { const c = this.randomCell(); if (c >= 0) out.push(this.make('clean', this.floorSpot(c))) } return out.length ? out : null }
      case 'laundry': { const a = first(['washer']), c = first(['clothes'], undefined); return a ? [this.make('laundry', a), ...(c ? [this.make('laundry', c, { label: 'putting clothes away', icon: '👚' })] : [])] : null }
      case 'talk': {
        const q = this.beings.filter((x) => x !== b && !pet(x) && !x.away && x.phase === 'act' && x.step && !FIXED.has(x.step.act) && (!item || x.id === item)).sort((x, y) => Number(y.guest) - Number(x.guest) || this.rnd() - 0.5)[0]
        if (!q) return null
        const s = this.w.spots.find((x) => x.use === 'seat' && !this.taken.has(x.id) && x.item === q.step!.spot.item && Math.hypot(x.x - q.x, x.z - q.z) < 1.5) // next to each other on the sofa
        if (s) return [this.make('talk', s, { with: q.id, label: 'chatting with ' + q.r.name })]
        const c = nearest(this.w, q.x + Math.sin(q.rot) * 0.95, q.z + Math.cos(q.rot) * 0.95, roomAt(this.w, q.x, q.z))
        return c < 0 ? null : [this.make('talk', this.floorSpot(c), { with: q.id, label: 'chatting with ' + q.r.name })]
      }
      case 'outing': return this.w.exit && !this.beings.some((q) => q.guest) ? [this.exitStep('outing', A.mins[0] + this.rnd() * (A.mins[1] - A.mins[0]))] : null
      case 'dogwalk': return this.w.exit && this.beings.some((q) => q.r.kind === 'dog' && !q.away) ? [this.exitStep('dogwalk', A.mins[0] + this.rnd() * 20)] : null
      case 'commute': { if (!this.w.exit) return null; const end = Math.floor(this.t / 1440) * 1440 + b.out[1] * 60; return end > this.t ? [this.exitStep('commute', end - this.t)] : null }
      case 'home': return this.w.exit ? [this.exitStep('home', 0)] : null
      default: { const s = A.use && first(A.use); return s ? [this.make(act, s)] : null }
    }
  }
  /** Something with a fixed time: work, school, or a guest who has to go. */
  private duty(b: Being): ActId | null {
    if (b.guest) return this.t > b.leaves ? 'home' : null
    if ((b.r.job !== 'office' && b.r.job !== 'school') || isWeekend(this.t) || !this.w.exit) return null
    const day = Math.floor(this.t / 1440), h = this.hour()
    return b.gone !== day && h >= b.out[0] && h < b.out[1] - 2 ? 'commute' : null
  }

  private decide(b: Being) {
    if (pet(b)) return this.decidePet(b)
    const h = this.hour(), n = b.needs, weekend = isWeekend(this.t), d = this.duty(b)
    if (n.bladder < 14) { const p = this.plan(b, 'toilet'); if (p) return this.start(b, p) }
    if (d) { const p = this.plan(b, d); if (p) { if (d === 'commute') b.gone = Math.floor(this.t / 1440); return this.start(b, p) } }
    const night = between(h, b.sleepy % 24, 5.5) && this.t > this.party
    if (!b.guest && ((night && n.energy < 85) || n.energy < 8)) { if (n.bladder < 45) { const p = this.plan(b, 'toilet'); if (p) return this.start(b, p) } const p = this.sleep(b); if (p) return this.start(b, p) }
    const working = b.r.job === 'remote' && !weekend && between(h, 9, 18) && !between(h, 13, 13.8), dog = this.beings.find((q) => q.r.kind === 'dog' && !q.away)
    const list = (Object.keys(ACTS) as ActId[]).flatMap((id) => {
      const A = ACTS[id]
      if (id === 'commute' || id === 'home' || id === 'sleep' || (A.who && A.who !== b.r.kind) || (A.host && b.guest)) return []
      let v = A.base * (A.traits?.[b.r.trait] ?? 1)
      for (const [k, f] of Object.entries(A.fills ?? {})) v += f * ((100 - n[k as Need]) / 100) ** 2 * (A.traits?.[b.r.trait] ? Math.sqrt(A.traits[b.r.trait]!) : 1)
      v *= A.when?.(h, weekend) ?? 1
      if (id === 'eat') v *= this.meals > 0 ? 1 : 0
      if (n.hunger < 36 && (id === 'eat' || id === 'snack' || id === 'cook')) v = (v + 1) * (id === 'eat' && !this.meals ? 0 : 1) // too hungry for anything else
      if (id === 'cook' && this.meals > 1) v *= 0.1
      if (id === 'snack' && this.meals > 0) v *= 0.4
      if (id === 'dishes') v = this.dirty > 1 ? 0.25 * this.dirty * (A.traits?.[b.r.trait] ?? 1) : 0
      if (id === 'work') v = working ? 1.1 : 0
      if (id === 'dogwalk') v = dog && (between(h, 7, 9) || between(h, 18, 21)) ? 0.6 : 0
      if (id === 'dance' && this.t < this.party) v += 1
      if (id === 'talk' && this.beings.some((q) => q.guest && !q.away) && !b.guest) v += 0.35 // looks after the guests
      if (b.last.at(-1) === id) v *= 0.25; else if (b.last.includes(id)) v *= 0.55 // something new
      return v > 0.005 ? [{ id, v: v * (0.5 + this.rnd()) }] : []
    }).sort((x, y) => y.v - x.v)
    for (const { id } of list.slice(0, 9)) { const p = this.plan(b, id); if (p?.length) { if (id === 'eat') this.meals--; return this.start(b, p) } }
    const c = this.randomCell(); if (c >= 0) this.start(b, [this.make('phone', this.floorSpot(c), { label: 'wondering what to do', icon: '💭', hands: 'none', mins: 6, gain: {} })])
  }
  private decidePet(b: Being) {
    const cat = b.r.kind === 'cat', r = this.rnd(), n = b.needs, pick = (uses: Use[]) => this.spots(b, uses)[0]
    const go = (s: Spot | undefined, label: string, icon: string, mins: number, gain: Step['gain'], pose: Pose = 'lie') => { if (!s) return false; this.start(b, [this.make('phone', { ...s, rot: s.use === 'air' ? s.rot : s.rot + this.rnd() * 6, id: s.use === 'cat' || s.use === 'petBed' ? s.id : s.id + '/' + b.id }, { label, icon, mins, gain, pose, hands: 'none' })]); return true }
    if (n.hunger < 35) { const s = pick(['fridge', 'cook']); if (s && go({ ...s, x: s.ax, z: s.az }, 'eating', '🐟', 8, { hunger: 420 }, 'crouch')) return }
    if (n.energy < 60 || r < 0.35) { const s = r < 0.5 ? pick(['petBed']) ?? (cat ? pick(['cat']) : undefined) : cat ? pick(['cat', 'seat', 'petBed']) : pick(['petBed']); if (go(s, 'sleeping', '💤', 60 + this.rnd() * 120, { energy: 34 })) return }
    const friend = this.beings.filter((q) => !pet(q) && !q.away && q.phase === 'act' && q.step?.act !== 'toilet' && q.step?.act !== 'shower')[Math.floor(this.rnd() * 4)]
    if (friend && r < 0.7) { const c = nearest(this.w, friend.x, friend.z, roomAt(this.w, friend.x, friend.z)); if (c >= 0 && this.noDoor(c) && go({ ...this.floorSpot(c), rot: Math.atan2(friend.x - cellPos(this.w, c)[0], friend.z - cellPos(this.w, c)[1]) }, 'keeping ' + friend.r.name + ' company', '🐾', 15 + this.rnd() * 40, { fun: 40 }, this.rnd() < 0.5 ? 'lie' : 'sit')) return }
    const c = this.randomCell(); if (c >= 0) go(this.floorSpot(c), cat ? 'exploring' : 'sniffing around', '🐾', 3 + this.rnd() * 12, { fun: 60 }, this.rnd() < 0.5 ? 'sit' : 'stand')
  }

  private start(b: Being, steps: Step[]) { b.steps = steps.slice(1); this.go(b, steps[0]) }
  private go(b: Being, s: Step) {
    const sits = this.taken.get(s.spot.id)
    if (sits && sits !== b.id) { const p = this.plan(b, s.act); if (p?.length && p[0].spot.id !== s.spot.id) this.start(b, p); else { this.free(b); this.stand(b) } return } // planned a while ago, and somebody was quicker
    b.step = s; b.pose = 'stand'; b.hands = 'none'
    // a bathroom is used by one person at a time: the next one waits at its door
    const by = this.lock.get(s.spot.room), busy = by !== undefined && by !== b.id && this.closed(s)
    if (!busy) this.take(b, s.spot)
    let to: V = [s.spot.ax, s.spot.az]
    if (busy) { const d = this.w.doors.find((q) => q.rooms.includes(s.spot.room) && q.rooms.some((r) => r >= 0 && r !== s.spot.room)), o = d ? d.rooms.find((r) => r !== s.spot.room)! : -1, k = d && d.rooms[0] === s.spot.room ? -1 : 1, c = d ? nearest(this.w, d.x + d.n[0] * k * 0.7 + this.rnd() * 0.3, d.z + d.n[1] * k * 0.7 + this.rnd() * 0.3, o) : -1; if (c >= 0) to = cellPos(this.w, c) }
    const p = findPath(this.w, [b.x, b.z], to)
    if (!p) { this.free(b); this.stand(b); [b.x, b.z] = [s.spot.ax, s.spot.az]; return } // shut in: put on the other side instead of standing there for ever
    b.path = p.slice(1); b.phase = 'walk'; b.aside = ''; b.after = 0
  }

  // ───────── orders of the user
  /** What a resident can do with a piece of furniture. */
  options(b: Being, item: string): ActId[] {
    const uses = new Set(this.w.spots.filter((s) => s.item === item || s.chair?.id === item).map((s) => s.use)), out = (Object.keys(ACTS) as ActId[]).filter((id) => { const A = ACTS[id]; return A.name && (!A.who || A.who === b.r.kind) && !(A.host && b.guest) && A.use?.some((u) => uses.has(u)) })
    if (this.w.tvs.some((t) => t.id === item || this.w.spots.some((s) => s.item === item && (s.use === 'seat' || s.use === 'bed') && s.room === t.room && faces(s, t)))) out.unshift('tv')
    return out
  }
  order(id: string, act: ActId, item?: string): boolean {
    const b = this.beings.find((q) => q.id === id)
    if (!b || b.away || pet(b)) return false
    const p = this.plan(b, act, item)
    if (!p?.length) return false
    b.asked = true
    if (b.phase === 'idle') this.start(b, p); else { b.next = p; b.steps = [] }
    return true
  }

  // ───────── what the picture needs
  /** Rooms with somebody awake in them. */
  lit(): Set<string> { const out = new Set<string>(); for (const b of this.beings) { if (b.away || pet(b) || (b.phase === 'act' && (b.step?.act === 'sleep' || b.step?.act === 'nap'))) continue; const r = this.w.rooms[roomAt(this.w, b.x, b.z)]; if (r) out.add(r.id) } return out }
  /** Screens that are on. */
  screens(): Set<string> { return new Set(this.beings.flatMap((b) => (b.phase === 'act' && b.step?.on ? [b.step.on] : []))) }
  private say(b: Being | null, icon: string, text: string) { this.log = [{ id: ++this.n, t: this.t, who: b?.r.name ?? '', icon, text }, ...this.log].slice(0, 80) }
}
/** Half the width of somebody, with the arms. */
const girth = (b: Being) => (pet(b) ? 0.1 : b.r.kind === 'child' ? 0.18 : 0.24)
/** The points of a body: a person is as good as round, a cat or a dog is long. */
const body = (b: Being, x = b.x, z = b.z): V[] => (pet(b) ? [0.3, 0.15, 0, -0.12, -0.25].map((k) => { const l = k * (b.r.kind === 'dog' ? 1.45 : 1); return [x + Math.sin(b.rot) * l, z + Math.cos(b.rot) * l] }) : [[x, z]])
const away = (b: Being, f: (x: number, z: number) => number, x?: number, z?: number) => Math.min(...body(b, x, z).map((p) => f(...p)))
export const pet = (b: Being) => b.r.kind === 'cat' || b.r.kind === 'dog'
const mealOf = (h: number) => (h >= 4 && h < 11 ? 'breakfast' : h < 16 && h >= 11 ? 'lunch' : 'dinner')
/** A free cell in the room where a place of this kind is. */
function nearestIn(s: LifeSim, b: Being, use: Use) { const q = s.w.spots.find((x) => x.use === use) ?? { x: b.x, z: b.z, room: -1 }; return nearest(s.w, q.x, q.z, q.room) }

/** What a planner can learn from it: how the flat copes with these people. */
export function advice(s: LifeSim): { icon: string; text: string; bad?: boolean }[] {
  const out: { icon: string; text: string; bad?: boolean }[] = [], days = Math.max(0.2, (s.t - START) / 1440), has = (u: Use) => s.w.spots.some((q) => q.use === u), n = s.bedless().length, people = s.beings.filter((b) => !b.guest && !pet(b))
  if (n) out.push({ icon: '🛏️', bad: true, text: n === 1 ? '1 person has no bed' : n + ' people have no bed' })
  for (const [u, text] of [['wc', 'There is no toilet'], ['cook', 'There is nowhere to cook'], ['fridge', 'There is no fridge']] as [Use, string][]) if (!has(u)) out.push({ icon: '⚠️', bad: true, text })
  if (!has('shower') && !has('tub')) out.push({ icon: '⚠️', bad: true, text: 'There is no shower or bath' })
  const seats = s.w.spots.filter((q) => q.use === 'table').length
  if (seats < people.length) out.push({ icon: '🍽️', bad: true, text: seats ? `Only ${seats} can eat at the table together` : 'There is no table to eat at' })
  if (people.some((b) => b.r.job === 'remote') && !has('desk')) out.push({ icon: '💻', bad: true, text: 'Somebody works from home without a desk' })
  const far = s.w.blocked.map((id) => s.w.items.get(id)).filter((q) => q && CATALOG[q.type]).map((q) => CATALOG[q!.type].label)
  if (far.length) out.push({ icon: '🚧', bad: true, text: 'Nobody can get to: ' + [...new Set(far)].join(', ') })
  const wait = s.stats.waited / days
  if (wait > 4) out.push({ icon: '🚪', bad: wait > 15, text: `People wait for the bathroom about ${Math.round(wait)} min a day` })
  if (!out.some((q) => q.bad)) out.push({ icon: '✅', text: 'The flat has everything these people need' })
  return out
}
