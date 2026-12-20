import { useEffect, useMemo } from 'react'
import { create } from 'zustand'
import { useStore } from './store'
import { useUI } from './ui/uiStore'
import { useNets } from './useNets'
import type { HeatPlan } from './lib/nets'
import { AC_Y, ClimateSim, climateGrid, conditions, hangAc, type Conditions, type FloorInput, type Glass, type Grid, type RoomClimate } from './lib/climate'
import { CATALOG, sizeOf } from './catalog'

/** What the panel shows of the running simulation; renewed a few times a second. */
type Live = { time: number; kwh: number; rooms: RoomClimate[]; sun: { alt: number; az: number }; clock: number; units: { id: string; watts: number; room: { id: string; name: string } | null /* null = hangs outside */; reached?: number }[]; warmers: { id: string; watts: number; room: { id: string; name: string } }[]; air: number /* W that open windows bring in (+) or take away (-) */; history: { t: number; v: number[] }[] /* mean of every room */; busy: boolean }
export const useClimateLive = create<Live>(() => ({ time: 0, kwh: 0, rooms: [], sun: { alt: 0, az: 0 }, clock: 14, units: [], warmers: [], air: 0, history: [], busy: false }))

const END = 6 * 3600 // nothing much changes after that
let sim: ClimateSim | null = null, flat = '', stamp = 0, job = 0
/** Goes up with every step, so that the picture knows when to renew. */
export const simStamp = () => stamp
export const theSim = () => sim

function publish() {
  if (!sim) return
  const s = sim, live = useClimateLive.getState(), y = useUI.getState().climate.y, h = live.history, last = h.at(-1), v = s.g.rooms.map((_, i) => s.meanOf(i))
  const history = !last || s.time < last.t ? [{ t: s.time, v }] : s.time - last.t >= 60 ? [...h, { t: s.time, v }] : h
  useClimateLive.setState({ time: s.time, kwh: s.kwh, rooms: s.byRoom(y), sun: s.light.pos, clock: s.clock(), history, air: s.gusts.reduce((a, b) => a + b, 0), warmers: s.warmers.map((q) => ({ id: q.id, watts: q.watts, room: { id: s.g.rooms[q.room].id, name: s.g.rooms[q.room].name } })), units: s.c.units.map((u) => { const j = s.jets.find((q) => q.u.id === u.id); return { id: u.id, watts: j?.watts ?? 0, room: j ? { id: s.g.rooms[j.room].id, name: s.g.rooms[j.room].name } : null, reached: s.reached[u.id] } }) })
}
export function restart() { if (!sim) return; job++; sim = new ClimateSim(sim.g, sim.c, sim.glass); stamp++; useClimateLive.setState({ history: [], busy: false }); publish() }

let key: unknown[] = []
/** Brings the simulation in line with the flat: a changed door or wall keeps the temperatures, another flat or another start begins anew. */
function sync(grid: Grid, c: Conditions, id: string, glass: Glass) {
  const now = [grid, c, id, glass]
  if (sim && key.every((v, i) => v === now[i])) return
  key = now
  const old = sim
  if (!old || id !== flat || old.c.start !== c.start || old.c.mode !== c.mode) { job++; sim = new ClimateSim(grid, c, glass); useClimateLive.setState({ history: [], busy: false }) }
  else if (old.g !== grid) { sim = new ClimateSim(grid, c, glass); sim.adopt(old) }
  else old.set(c)
  flat = id; stamp++
  publish()
}

/** The drawn floor heating, one entry per room. */
const floorsOf = (heat: HeatPlan[]): FloorInput[] => {
  const by = new Map<string, FloorInput>()
  for (const h of heat) if (h.room && h.watts) { const f = by.get(h.room) ?? { room: h.room, name: h.name, watts: 0, warm: [] }; by.set(h.room, { ...f, watts: f.watts + h.watts, warm: [...f.warm, ...h.warm] }) }
  return [...by.values()]
}
let gridKey: unknown[] = [], grid: Grid | null = null, condKey: unknown[] = [], cond: Conditions | null = null
const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((v, i) => v === b[i])
/** Keeps the simulation in step with the flat; used by the picture and the panel. */
export function useClimate(): { grid: Grid; cond: Conditions } {
  const nodes = useStore((s) => s.nodes), customWalls = useStore((s) => s.customWalls), furniture = useStore((s) => s.furniture), doorState = useStore((s) => s.doorState), openings = useStore((s) => s.openings), flatId = useStore((s) => s.flatId), climate = useStore((s) => s.climate), y = useUI((s) => s.climate.y), place = useUI((s) => s.sunPlace), north = useStore((s) => s.north) ?? 0, glass = climate.glass ?? 'coated', { heat } = useNets()
  const g = useMemo(() => { const k = [nodes, customWalls, furniture, doorState, openings, flatId, glass]; if (!grid || !same(k, gridKey)) { gridKey = k; grid = climateGrid({ nodes, customWalls, furniture, doorState, glass }) } return grid }, [nodes, customWalls, furniture, doorState, openings, flatId, glass])
  const c = useMemo(() => { const k = [climate, furniture, place, north, heat]; if (!cond || !same(k, condKey)) { condKey = k; cond = conditions(climate, furniture, { place, north }, floorsOf(heat)) } return cond }, [climate, furniture, place, north, heat])
  useEffect(() => { sync(g, c, flatId, glass) }, [g, c, flatId, glass])
  useEffect(() => { publish() }, [y])
  return { grid: g, cond: c }
}

let owed = 0, shown = 0
/** Called on every frame with the real time that has passed. */
export function advance(dt: number) {
  const { play, speed } = useUI.getState().climate
  if (!sim || !play || useClimateLive.getState().busy || sim.time >= END) return
  owed += Math.min(dt, 0.1) * speed
  const step = speed > 100 ? 2.5 : 1, until = performance.now() + 9 // a slow computer falls behind the clock, it does not freeze
  while (owed >= step && performance.now() < until) { sim.step(step); owed -= step; stamp++ }
  if (owed > step * 4) owed = 0
  if (performance.now() - shown > 250) { shown = performance.now(); publish() }
}
/** Runs ahead by some minutes, in short pieces. */
export function jump(minutes: number) {
  if (!sim) return
  const id = ++job, end = Math.min(END, sim.time + minutes * 60)
  useClimateLive.setState({ busy: true })
  const go = () => {
    if (id !== job || !sim) return
    const t = performance.now()
    while (sim.time < end && performance.now() - t < 14) { sim.step(2.5); if (Math.round(sim.time) % 60 < 3) publish() }
    stamp++; publish()
    if (sim.time < end) setTimeout(go); else useClimateLive.setState({ busy: false })
  }
  go()
}

/** Hangs an air conditioner ('new') or a radiator ('radiator') on the wall nearest to a point of the floor, or moves the one with this id there. */
export function placeAc(x: number, z: number, id: string): boolean {
  const s = useStore.getState(), old = s.furniture.find((f) => f.id === id), type = old?.type ?? (id === 'radiator' ? 'radiator' as const : 'ac' as const), size = old ? sizeOf(old) : CATALOG[type], y = old?.y ?? (type === 'ac' ? AC_Y : CATALOG.radiator.mountAt ?? 0.15), at = hangAc(x, z, s.nodes, s.customWalls, size.w, size.d, y, size.h)
  if (!at) return false
  if (old) s.patchFurn(id, at)
  else useStore.setState({ furniture: [...s.furniture, { id: (type === 'ac' ? 'ac' : 'rad') + Math.random().toString(36).slice(2, 7), type, y, ...at }] })
  return true
}
