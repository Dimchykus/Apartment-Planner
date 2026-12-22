// Runs the Life mode (lib/life.ts) outside React: one simulation, its clock, the light of the day and the doors.
import { useMemo, useEffect } from 'react'
import { create } from 'zustand'
import { useStore } from './store'
import { simDark, useUI } from './ui/uiStore'
import { rooms } from './plan'
import { defaultKind } from './autofurnish'
import { buildWorld, type LifeDoor, type World } from './lib/lifeWorld'
import { defaultHousehold, LifeSim, mood, type ActId, type Being, type LogLine, type Need, type Resident } from './lib/life'
import { lightKey } from './wiring'

/** What the panel and the labels show of one resident. */
export type LiveBeing = { id: string; r: Resident; guest: boolean; away: boolean; icon: string; text: string; mood: number; needs: Record<Need, number>; walked: number }
type LifeState = {
  on: boolean                     // people are at home: stays on in Orbit / 2D / Walk / Fly until it is closed
  held: boolean                   // off only while something is edited
  play: boolean
  speed: number                   // minutes of the flat in one second on the screen
  skip: boolean                   // the nights run faster
  labels: boolean
  trail: boolean                  // the ways people walk are drawn on the floor
  follow: boolean                 // the camera goes with the chosen resident
  sel: string | null
  menu: string | null             // the piece of furniture whose menu is open
  homes: Record<string, Resident[]> // who lives in each flat; kept in this browser only
  // renewed a few times a second
  t: number; fast: boolean; list: LiveBeing[]; log: LogLine[]; screens: string; version: number
}
const KEY = 'planner-life-v1'
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Resident[]> } catch { return {} } })()
export const useLife = create<LifeState>(() => ({ on: false, held: false, play: true, speed: 5, skip: true, labels: true, trail: false, follow: false, sel: null, menu: null, homes: saved, t: 0, fast: false, list: [], log: [], screens: '', version: 0 }))
export const SPEEDS: { v: number; label: string; title: string; pace: number }[] = [{ v: 1, label: '1×', title: 'A day in 24 minutes', pace: 1 }, { v: 5, label: '5×', title: 'A day in 5 minutes', pace: 1.6 }, { v: 15, label: '15×', title: 'A day in a minute and a half', pace: 3 }]
const NIGHT = 60

/** The same flat gets the same family after a reload. */
const seeded = (id: string) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 2147483647; return () => (h = (h * 48271) % 2147483647) / 2147483647 }
const restOf = (d: LifeDoor) => { const st = useStore.getState().doorState[d.key]?.state; return st === undefined ? d.rest : d.glazed ? (st === 2 ? 1 : 0) : st ? 1 : 0 } // a door that is ajar stands wide open while people are at home: nobody has to squeeze past it
let sim: LifeSim | null = null, flat = '', doors = new Map<string, number>()
export const theLife = () => sim
/** How far a door stands open because of the residents: 0 = shut … 1 = wide open, undefined = as it was left. Read on every frame by the doors. */
export const lifeDoor = (key: string) => (useLife.getState().on ? doors.get(key) : undefined)

function publish() {
  if (!sim) return
  const s = sim
  useLife.setState({
    t: s.t, log: s.log, screens: [...s.screens()].sort().join(),
    list: s.beings.map((b) => ({ id: b.id, r: b.r, guest: b.guest, away: b.away, icon: iconOf(b), text: textOf(b), mood: mood(b), needs: { ...b.needs }, walked: b.walked })),
  })
}
const iconOf = (b: Being) => (b.phase === 'queue' ? '⏳' : b.phase === 'walk' || !b.step ? '👣' : b.step.icon)
const textOf = (b: Being) => (!b.step ? 'thinking' : b.phase === 'queue' ? 'waiting for the bathroom' : b.away && b.step.act === 'commute' ? (b.r.job === 'school' ? 'at school' : 'at work') : b.step.act === 'home' ? (b.phase === 'out' ? 'coming in' : 'going home') : b.phase === 'walk' ? 'going: ' + (b.step.act === 'commute' ? 'to ' + (b.r.job === 'school' ? 'school' : 'work') : b.step.label) : b.step.label)

/** Keeps the simulation in step with the flat. A change of walls or furniture keeps the people; another flat has its own. */
export function useLifeWorld(): World {
  const nodes = useStore((s) => s.nodes), customWalls = useStore((s) => s.customWalls), furniture = useStore((s) => s.furniture), openings = useStore((s) => s.openings), kinds = useStore((s) => s.roomKinds), flatId = useStore((s) => s.flatId), home = useLife((s) => s.homes[flatId])
  const leaves = useStore((s) => Object.entries(s.doorState).map(([k, d]) => k + (d.hinge ?? '') + (d.swing ?? '') + (d.slide ? 's' : '') + (d.roto ? 'r' : '')).join()) // not whether they are open
  const w = useMemo(() => { void openings; void flatId; void leaves; return buildWorld({ nodes, customWalls, furniture, kind: (id) => { const r = rooms.find((q) => q.id === id); return kinds[id] ?? (r ? defaultKind(r) : 'none') } }) }, [nodes, customWalls, furniture, openings, kinds, flatId, leaves])
  useEffect(() => {
    const list = home ?? defaultHousehold(w, seeded(flatId))
    if (!sim || flat !== flatId) { sim = new LifeSim(w, list); flat = flatId; lightsKey = ''; useLife.setState((s) => ({ sel: null, menu: null, version: s.version + 1 })) }
    else { if (sim.w !== w) sim.setWorld(w); sim.setPeople(list) }
    if (!home) useLife.setState((s) => ({ homes: { ...s.homes, [flatId]: list } })) // not saved until the user changes something
    sim.rest = restOf; light(true); publish()
  }, [w, home, flatId])
  return w
}
export function setHome(list: Resident[]) {
  const id = useStore.getState().flatId, homes = { ...useLife.getState().homes, [id]: list }
  useLife.setState({ homes })
  try { localStorage.setItem(KEY, JSON.stringify({ ...saved, [id]: list })); saved[id] = list } catch { /* ignore */ }
}
export const home = () => useLife.getState().homes[useStore.getState().flatId] ?? []
export function restartLife() { if (!sim) return; sim = new LifeSim(sim.w, home()); sim.rest = restOf; lightsKey = ''; useLife.setState((s) => ({ version: s.version + 1 })); light(true); publish() }
export function visit(n: number, party = false) { if (sim && !sim.invite(n, party)) useUI.getState().showToast('This flat has no entrance door for guests to come in'); publish() }
export function order(act: ActId, item?: string) {
  const who = useLife.getState().sel ?? sim?.beings[0]?.id
  if (!sim || !who) return
  const b = sim.beings.find((q) => q.id === who)
  if (!sim.order(who, act, item)) useUI.getState().showToast(b?.away ? `${b.r.name} is not at home` : 'There is no free place for that right now')
  useLife.setState({ menu: null }); publish()
}

// ───────── light: the sun simulation gives the sky, the lamps are on where somebody is awake
let before: { sunOn: boolean; sunHour: number } | null = null, lightsKey = '', sunAt = 0
export function begin() {
  if (useLife.getState().on) return
  const u = useUI.getState()
  before = { sunOn: u.sunOn || u.sunHeld, sunHour: u.sunHour }
  useLife.setState({ on: true, held: false })
  u.setSun({ sunOn: true, sunHeld: false, sunPlay: false, sunHour: sim && flat === useStore.getState().flatId ? sim.hour() : 6.7 })
}
export function finish(held = false) {
  if (useLife.getState().on && before) useUI.getState().setSun({ ...before, sunHeld: false })
  before = null; doors = new Map(); lightsKey = ''
  useLife.setState({ on: false, held, menu: null })
}
function light(now = false) {
  if (!sim || !useLife.getState().on) return
  const u = useUI.getState(), h = sim.hour(), t = performance.now(), d = Math.abs(h - u.sunHour)
  if (now ? d > 0.001 : t - sunAt > 330 && d > 0.05) { sunAt = t; u.setSun({ sunHour: h }) } // the sky and its shadows a few times a second: they cost more than all the people
  const dark = simDark(useUI.getState()), lit = sim.lit(), cook = dark ? sim.beings.filter((b) => b.phase === 'act' && b.step?.spot.use === 'cook').map((b) => sim!.w.rooms[b.step!.spot.room]?.id) : [], bed = dark ? sim.beings.filter((b) => b.phase === 'act' && b.step?.act === 'read' && b.step.spot.use === 'bed').map((b) => sim!.w.rooms[b.step!.spot.room]?.id) : []
  const key = dark + [...lit].sort().join() + '|' + cook.join() + '|' + bed.join()
  if (key === lightsKey) return
  lightsKey = key
  const simLights: Record<string, boolean> = {}
  for (const r of sim.w.rooms) { simLights[lightKey(r.id, 'main')] = dark && lit.has(r.id); simLights[lightKey(r.id, 'counter')] = cook.includes(r.id); simLights[lightKey(r.id, 'kitchen')] = false; simLights[lightKey(r.id, 'bed')] = bed.includes(r.id) }
  useUI.setState({ simLights })
}

let shown = 0
/** Called on every frame with the real time that has passed. */
export function advance(dt: number) {
  const { play, speed, skip, fast } = useLife.getState()
  if (!sim || !play) return
  const d = Math.min(dt, 0.1), run = skip && sim.quiet(), v = run ? Math.max(speed, NIGHT) : speed, n = Math.ceil((d * v) / 0.5)
  for (let i = 0; i < n; i++) sim.step(d / n, (d * v) / n, run ? 5 : SPEEDS.find((q) => q.v === speed)?.pace ?? 1)
  doors = sim.doors()
  light()
  if (performance.now() - shown > 250) { shown = performance.now(); if (run !== fast) useLife.setState({ fast: run }); publish() }
}
