import { LOOK, deskChair, modernizeFlatData, upgradeLook } from './lib/defaultLook'
import { useMemo } from 'react'
import { create } from 'zustand'
import { CEILING, rooms, walls as baseWalls, constrainNode, snapPoint, PX_PER_M, activateFlat, m, initialNodes, openingsOf, setOpeningOv, setDoorStateOv, type Pt, type Wall, type Opening } from './plan'
import { FLATS, BUILTIN_IDS, DEFAULT_FLAT_ID, DEFAULT_SAVES } from './flats'
import { autoFurnish, inRoom, fitFurn, misplaced, misplacedReason, allowedKinds, type RoomKind } from './autofurnish'
import { DEFAULT_CRITERIA, type Criteria } from './criteria'
import { CATALOG, isWallMounted, type FType, type Furn } from './catalog'
import type { FloorId, WallFinish } from './materials'
import { autoElectrics, lightKey, type Light, type Switch, type LightGroup } from './wiring'
import { OPENING_PRESETS, fitOpening, type PresetId } from './openingTools'
import { useUI, aiAllowed } from './ui/uiStore'
import type { Nets } from './lib/nets'
import { rateRouter, spots, wifiScene, withDefaults, type Wifi } from './lib/wifi'
import type { Climate } from './lib/climate'
import type { Money, Price } from './lib/money'

export { CATALOG }
export type { FType, Furn }

export type Mode = 'view' | 'sun' | 'walk' | 'fly' | 'walls' | 'furniture' | 'move' | 'dims' | 'rooms' | 'style' | 'openings' | 'utilities' | 'wifi' | 'climate' | 'money' | 'life' | 'ai'
export type DoorSt = { state: 0 | 1 | 2; hinge?: 'a' | 'b'; swing?: 1 | -1; slide?: boolean; roto?: boolean } // 0 closed, 1 half open, 2 open
export type RoomStyle = { wall?: string; floor?: FloorId; finish?: WallFinish }
export type Tool = 'move' | 'add'

const f = (id: string, type: FType, x: number, z: number, rot = 0): Furn => ({ id, type, x, z, rot })
/** Everything Ctrl+Z can bring back. */
export type Snap = { nodes: Record<string, Pt>; customWalls: Wall[]; furniture: Furn[]; roomKinds: Record<string, RoomKind>; hintOv: Partial<Record<FType, Pt>>; criteria: Criteria; openings: Record<string, Opening[]>; doorState: Record<string, DoorSt>; roomStyle: Record<string, RoomStyle>; nets: Nets; wifi: Wifi; climate: Climate; money: Money }

export type Ver = { id: string; name: string; furniture: Furn[]; created: number }
type State = {
  versions: Ver[]                       // furniture layouts of this flat; the setup (walls, windows, rooms) is shared by all of them
  activeVer: string
  stage: 'setup' | 'design'             // setup = walls / windows / rooms, design = furniture
  setStage: (s: 'setup' | 'design') => void
  addVersion: (name?: string, from?: 'empty' | 'copy') => void
  switchVersion: (id: string) => void
  renameVersion: (id: string, name: string) => void
  deleteVersion: (id: string) => void
  saveAsVersion: (furniture: Furn[], name: string) => void
  modernizeFlat: () => void
  openings: Record<string, Opening[]>            // openings the user changed, per wall id
  doorState: Record<string, DoorSt>              // key: wallId:index
  roomStyle: Record<string, RoomStyle>           // per room id; 'outside' = exterior walls
  nets: Nets                                    // wires, pipes and the electrical panel: only what the user changed (lib/nets.ts works out the rest)
  setNets: (p: Partial<Nets>) => void
  wifi: Wifi                                    // the router and the walls of the Wi-Fi simulation (lib/wifi.ts): only what the user set
  setWifi: (p: Partial<Wifi>) => void
  climate: Climate                              // the air conditioners' settings and the weather of the climate simulation (lib/climate.ts): only what the user set
  setClimate: (p: Partial<Climate>) => void
  money: Money                                  // prices, links and comments of Money mode (lib/money.ts): only what the user typed; kept in this browser, never in a share link or a published flat
  setMoney: (p: Partial<Money>) => void
  setPrice: (key: string, p: Partial<Price> | null) => void
  addExtra: (name: string, unit?: 'pc' | 'm' | 'm²') => string
  removeExtra: (id: string) => void
  lights: Light[]
  switches: Switch[]
  north: number | null                          // direction of north, degrees clockwise from "up" on the plan (null = not set yet)
  setNorth: (deg: number) => void
  lightOv: Record<string, boolean>               // roomId:group -> on / off (absent = automatic by time of day)
  selOpening: { wall: string; i: number } | null
  openingTool: 'select' | 'add'
  openingPreset: PresetId
  setDoor: (key: string, p: Partial<DoorSt>) => void
  setAllDoors: (state: 0 | 1 | 2) => void
  setRoomStyle: (room: string, p: Partial<RoomStyle>) => void
  styleAll: (p: Partial<RoomStyle>) => void
  selectOpening: (o: { wall: string; i: number } | null) => void
  setOpeningTool: (t: 'select' | 'add') => void
  setOpeningPreset: (p: PresetId) => void
  addOpening: (wall: string, atPx: number, preset?: PresetId) => boolean
  editOpening: (wall: string, i: number, p: { width?: number | 'wall'; sill?: number; top?: number; centre?: number; kind?: 'window' | 'door'; glass?: boolean }) => void
  setRail: (wall: string, on: boolean) => void   // open the whole wall side with a railing / put the glazing back
  removeOpening: (wall: string, i: number) => void
  toggleLight: (room: string, group: LightGroup) => void
  setLightsAll: (on: boolean | undefined) => void
  regenElectrics: () => void
  past: Snap[]
  future: Snap[]
  undo: () => void
  redo: () => void
  flatId: string
  switchFlat: (id: string) => void
  roomKinds: Record<string, RoomKind>
  criteria: Criteria
  setCriteria: (c: Criteria) => void
  hintOv: Partial<Record<FType, Pt>>
  selRoom: string | null
  notice: string | null
  setNotice: (n: string | null) => void
  placing: FType | null
  selectRoom: (id: string | null) => void
  setRoomKind: (id: string, k: RoomKind) => void
  furnishRoom: (id: string) => void
  startPlacing: (t: FType | null) => void
  setHint: (t: FType, p: Pt | null) => void
  clearHints: () => void
  nodes: Record<string, Pt>
  furniture: Furn[]
  mode: Mode
  selected: string | null
  customWalls: Wall[]
  tool: Tool
  drawStart: Pt | null
  cursor: Pt | null
  newThick: number // cm
  newDoor: boolean
  drag: { kind: 'node' | 'furn' | 'wall'; id: string; dx: number; dz: number; carry?: boolean; isNew?: boolean; sx?: number; sz?: number; sy?: number; cy?: number } | null
  axis: 'free' | 'x' | 'y' | 'z'        // move lock: x = left-right, y = forward-back (plan), z = height
  setAxis: (a: 'free' | 'x' | 'y' | 'z') => void
  guide: { x?: number; z?: number } | null
  setGuide: (g: { x?: number; z?: number } | null) => void
  duplicateFurn: (id: string) => void
  setMode: (m: Mode) => void
  select: (id: string | null) => void
  setDrag: (d: State['drag']) => void
  setTool: (t: Tool) => void
  setDrawStart: (p: Pt | null) => void
  setCursor: (p: Pt | null) => void
  setNew: (p: { newThick?: number; newDoor?: boolean }) => void
  addWall: (a: Pt, b: Pt) => void
  removeWall: (id: string) => void
  patchWall: (id: string, p: Partial<Wall>) => void
  moveWall: (id: string, mx: number, mz: number) => void
  moveNode: (id: string, x: number, z: number) => void
  moveFurn: (id: string, x: number, z: number) => void
  patchFurn: (id: string, p: Partial<Furn>) => void
  addFurn: (t: FType, style?: string) => void
  removeFurn: (id: string) => void
  resetWalls: () => void
  autoFurnish: () => void
  topView: number
  goTop: () => void
  clearFurniture: () => void
  fitOne: (id: string) => boolean
  fixAll: () => number
}

const KEY = 'planner-v2'
/** Flats of other people (Online mod) have this in front of their id: they are looked at only and never written to this browser. */
export const ONLINE_PREFIX = 'online-'
export const isOnlineFlat = (id: string) => id.startsWith(ONLINE_PREFIX)
/** The modes in which a flat of somebody else can be used: nothing here changes the flat itself. */
const LOOK_MODES: Mode[] = ['view', 'sun', 'walk', 'fly', 'climate', 'wifi', 'life', 'dims' /* only measures */]
/** Flats of other people that were unlocked with the password (or are the user's own): these can be edited, but only in memory until "Save to server". */
const editableOnline = new Set<string>()
export const setOnlineEditable = (id: string, on: boolean) => { if (on) editableOnline.add(id); else editableOnline.delete(id) }
type FlatSave = { nodes?: Record<string, Pt>; furniture?: Furn[]; customWalls?: Wall[]; roomKinds?: Record<string, RoomKind>; hintOv?: Partial<Record<FType, Pt>>; criteria?: Criteria; openings?: Record<string, Opening[]>; doorState?: Record<string, DoorSt>; roomStyle?: Record<string, RoomStyle>; lightOv?: Record<string, boolean>; nets?: Nets; wifi?: Wifi; climate?: Climate; money?: Money; north?: number | null; versions?: Ver[]; activeVer?: string; stage?: 'setup' | 'design'; look?: number /* which steps of lib/defaultLook.ts the default flat has had */ }
type Save = { current?: string; flats?: Record<string, FlatSave> }

/** Prices of Money mode for flats of other people: the flat itself is never written to this browser, but the user's own prices and comments for it are (kept apart, never sent anywhere). */
const ONLINE_MONEY_KEY = 'planner-online-money-v1'
function readOnlineMoney(): Record<string, Money> { try { return JSON.parse(localStorage.getItem(ONLINE_MONEY_KEY) ?? '{}') } catch { return {} } }

/** Write every saved flat except those that are only being looked at. */
function persist(current: string) {
  try {
    const om = readOnlineMoney(); let changed = false
    for (const [id, sv] of Object.entries(save.flats ?? {})) if (isOnlineFlat(id) && sv.money && JSON.stringify(om[id]) !== JSON.stringify(sv.money)) { om[id] = sv.money; changed = true }
    if (changed) localStorage.setItem(ONLINE_MONEY_KEY, JSON.stringify(om))
  } catch { /* ignore */ }
  const flats = Object.fromEntries(Object.entries(save.flats ?? {}).filter(([id]) => !isOnlineFlat(id)))
  lastSave = JSON.stringify({ current: isOnlineFlat(current) ? undefined : current, flats })
  let failed = false
  try { localStorage.setItem(KEY, lastSave) } catch { failed = true }
  if (useUI.getState().saveFailed !== failed) useUI.setState({ saveFailed: failed })
}
let lastSave: string | null = null
/** All layouts as they are now, also when the browser could not store them: what a backup has to contain. */
export function layoutsJson(): string {
  if (saveTimer) flushSave()
  return lastSave ?? localStorage.getItem(KEY) ?? '{}'
}

function loadSave(): Save {
  try {
    const raw = localStorage.getItem(KEY)
    const mine: Save = raw ? JSON.parse(raw) : {}
    if (location.hash.startsWith('#s=')) { // a link made by an older version: the other flats saved here stay
      const d = JSON.parse(decodeURIComponent(atob(location.hash.slice(3))))
      if (d.flatId) return { current: d.flatId, flats: { ...mine.flats, [d.flatId]: d } }
    }
    return { ...mine, current: new URLSearchParams(location.search).get('flat') ?? mine.current }
  } catch { return {} }
}
const save: Save = loadSave()
save.flats ??= {}

/** State of one flat: original shell + saved edits (outer walls are locked, so saved positions of locked nodes are ignored). */
function flatState(id: string) {
  const def = FLATS.find((q) => q.id === id) ?? FLATS[0]
  activateFlat(def)
  const sv: FlatSave = save.flats?.[def.id] ?? (DEFAULT_SAVES[def.id] ? structuredClone(DEFAULT_SAVES[def.id] as FlatSave) : {})
  if (def.id === DEFAULT_FLAT_ID) upgradeLook(sv, def)
  const nodes: Record<string, Pt> = structuredClone(def.nodes)
  const customWalls: Wall[] = sv.customWalls ?? []
  for (const k of Object.keys(def.editable)) if (sv.nodes?.[k]) nodes[k] = sv.nodes[k]
  for (const w of customWalls) for (const k of [w.a, w.b]) if (sv.nodes?.[k]) nodes[k] = sv.nodes[k]
  const roomKinds = sv.roomKinds ?? {}, hintOv = sv.hintOv ?? {}, criteria = { ...DEFAULT_CRITERIA, ...(sv.criteria ?? {}) }
  const openings = sv.openings ?? {}, doorState = sv.doorState ?? {}, roomStyle = sv.roomStyle ?? {}, lightOv = sv.lightOv ?? {}
  setOpeningOv(openings) // before furnishing: furniture keeps clear of the (edited) windows and doors
  setDoorStateOv(doorState)
  const furniture = sv.furniture ?? autoFurnish(nodes, customWalls, { kinds: roomKinds, hints: hintOv, criteria })
  const el = autoElectrics(nodes, customWalls, furniture, roomKinds, (k) => doorState[k] ?? {})
  const versions: Ver[] = sv.versions?.length ? sv.versions : [{ id: 'v1', name: 'Layout 1', furniture, created: Date.now() }]
  const activeVer = sv.activeVer && versions.some((v) => v.id === sv.activeVer) ? sv.activeVer : versions[0].id
  const stage = sv.stage ?? (BUILTIN_IDS.has(def.id) ? 'design' : 'setup')
  return { versions, activeVer, stage, flatId: def.id, nodes, customWalls, roomKinds, hintOv, criteria, furniture, openings, doorState, roomStyle, lightOv, nets: sv.nets ?? {}, wifi: sv.wifi ?? {}, climate: sv.climate ?? {}, money: (isOnlineFlat(def.id) ? readOnlineMoney()[def.id] : undefined) ?? sv.money ?? {}, north: sv.north ?? null, lights: el.lights, switches: el.switches, selOpening: null as { wall: string; i: number } | null }
}
const start = flatState(save.current ?? FLATS[0].id)

export const useStore = create<State>((set) => ({
  ...start,
  setStage: (stage) => set({ stage }),
  addVersion: (name, from = 'copy') => set((s) => { const id = 'v' + Math.random().toString(36).slice(2, 6); const v: Ver = { id, name: name ?? 'Layout ' + (s.versions.length + 1), furniture: from === 'copy' ? s.furniture.map((f) => ({ ...f })) : [], created: Date.now() }; return { versions: [...s.versions.map((q) => (q.id === s.activeVer ? { ...q, furniture: s.furniture } : q)), v], activeVer: id, furniture: v.furniture, selected: null } }),
  switchVersion: (id) => set((s) => { const t = s.versions.find((v) => v.id === id); if (!t || id === s.activeVer) return {}; return { versions: s.versions.map((q) => (q.id === s.activeVer ? { ...q, furniture: s.furniture } : q)), activeVer: id, furniture: t.furniture.map((f) => ({ ...f })), selected: null } }),
  renameVersion: (id, name) => set((s) => ({ versions: s.versions.map((v) => (v.id === id ? { ...v, name } : v)) })),
  deleteVersion: (id) => set((s) => { if (s.versions.length < 2) return {}; const rest = s.versions.filter((v) => v.id !== id); if (id !== s.activeVer) return { versions: rest }; return { versions: rest, activeVer: rest[0].id, furniture: rest[0].furniture.map((f) => ({ ...f })), selected: null } }),
  saveAsVersion: (furniture, name) => set((s) => { const id = 'v' + Math.random().toString(36).slice(2, 6); return { versions: [...s.versions.map((q) => (q.id === s.activeVer ? { ...q, furniture: s.furniture } : q)), { id, name, furniture: furniture.map((f) => ({ ...f })), created: Date.now() }], activeVer: id, furniture: furniture.map((f) => ({ ...f })), selected: null } }),
  modernizeFlat: () => {
    const s = useStore.getState()
    const def = FLATS.find((q) => q.id === s.flatId)
    if (!def) return
    const next = modernizeFlatData(def, s.nodes, s.customWalls, s.furniture, s.roomStyle, s.openings)
    setOpeningOv(next.openings)
    const base = 'Modernized'
    let name = base, n = 2
    while (s.versions.some((v) => v.name === name)) name = `${base} ${n++}`
    const id = 'v' + Math.random().toString(36).slice(2, 6)
    const versions = [...s.versions.map((q) => (q.id === s.activeVer ? { ...q, furniture: s.furniture } : q)), { id, name, furniture: next.furniture, created: Date.now() }]
    const nextNets = s.nets.heat?.length ? s.nets : { ...s.nets, heat: next.floorHeatZones }
    let nextWifi = s.wifi
    if (s.wifi.x === undefined) {
      const sc = wifiScene({ nodes: s.nodes, customWalls: s.customWalls, furniture: next.furniture, roomKinds: s.roomKinds, doorState: s.doorState, wifi: s.wifi })
      const cands = spots(sc)
      if (cands.length) {
        const baseR = withDefaults(s.wifi, cands[0])
        let best = cands[0], bestScore = -Infinity
        for (const c of cands.filter((_, i) => i % Math.max(1, Math.floor(cands.length / 18)) === 0)) {
          const score = rateRouter(sc, { ...baseR, x: c.x, z: c.z, y: c.y, rot: c.rot }, 'both').score
          if (score > bestScore) { bestScore = score; best = c }
        }
        nextWifi = { ...s.wifi, x: best.x, z: best.z, y: best.y, rot: best.rot }
      }
    }
    set({ versions, activeVer: id, furniture: next.furniture, roomStyle: next.roomStyle, openings: next.openings, nets: nextNets, wifi: nextWifi, selected: null })
    useStore.getState().regenElectrics()
    useUI.getState().showToast(`Saved "${name}" layout with all latest features (climate, boiler, towel dryer, floor heating, Wi-Fi).`)
  },
  openingTool: 'select',
  openingPreset: 'window',
  setDoor: (key, p) => set((s) => ({ doorState: { ...s.doorState, [key]: { ...(s.doorState[key] ?? { state: 1 as const }), ...p } } })),
  setAllDoors: (state) => set((s) => {
    const next = { ...s.doorState }
    for (const w of [...baseWalls, ...s.customWalls]) for (const o of openingsOf(w, s.nodes)) if (o.kind === 'door') { const k = w.id + ':' + (o.i ?? 0); next[k] = { ...next[k], state } }
    return { doorState: next }
  }),
  setRoomStyle: (room, p) => set((s) => ({ roomStyle: { ...s.roomStyle, [room]: { ...s.roomStyle[room], ...p } } })),
  styleAll: (p) => set((s) => { const next = { ...s.roomStyle }; for (const r of rooms) next[r.id] = { ...next[r.id], ...p }; return { roomStyle: next } }),
  selectOpening: (selOpening) => set({ selOpening }),
  setOpeningTool: (openingTool) => set({ openingTool }),
  setOpeningPreset: (openingPreset) => set({ openingPreset }),
  addOpening: (wall, atPx, preset) => {
    const s = useStore.getState(), w = [...baseWalls, ...s.customWalls].find((q) => q.id === wall)
    const pr = OPENING_PRESETS.find((q) => q.id === (preset ?? s.openingPreset))
    if (!w || !pr) return false
    const A = s.nodes[w.a], B = s.nodes[w.b], L = Math.hypot(B[0] - A[0], B[1] - A[1])
    const cur = openingsOf(w, s.nodes).map((o) => { const c = { ...o }; delete c.i; return c as Opening })
    const width = (pr.width === 'wall' ? (L - 0.3 * PX_PER_M) / PX_PER_M : pr.width) * PX_PER_M
    const fit = fitOpening(L, PX_PER_M, cur, { from: atPx - width / 2, to: atPx + width / 2 }, null)
    if (!fit) { useUI.getState().showToast('There is no room for that on this wall piece.'); return false }
    const o: Opening = { from: fit.from, to: fit.to, sill: pr.sill, top: pr.top, kind: pr.kind, ...(pr.glass ? { glass: true } : {}) }
    const nextOpenings = { ...s.openings, [wall]: [...cur, o] }
    setOpeningOv(nextOpenings)
    set({ openings: nextOpenings, selOpening: { wall, i: cur.length } })
    useStore.getState().regenElectrics()
    return true
  },
  editOpening: (wall, i, p) => {
    const s = useStore.getState(), w = [...baseWalls, ...s.customWalls].find((q) => q.id === wall)
    if (!w) return
    const A = s.nodes[w.a], B = s.nodes[w.b], L = Math.hypot(B[0] - A[0], B[1] - A[1])
    const cur = openingsOf(w, s.nodes).map((o) => { const c = { ...o }; delete c.i; return c as Opening })
    const o = cur[i]
    if (!o) return
    const wantW = p.width === 'wall' ? Math.max(o.to - o.from, L - 0.3 * PX_PER_M) : p.width !== undefined ? p.width * PX_PER_M : o.to - o.from
    const centre = p.centre !== undefined ? p.centre * PX_PER_M : (o.from + o.to) / 2
    let fit = fitOpening(L, PX_PER_M, cur, { from: centre - wantW / 2, to: centre + wantW / 2 }, i)
    // If widening doesn't fit next to another opening, still apply sill/top/kind changes at the current span
    if (!fit && (p.sill !== undefined || p.top !== undefined || p.kind !== undefined || p.glass !== undefined)) {
      fit = { from: o.from, to: o.to }
    }
    if (!fit) return
    let sill = p.sill ?? o.sill, top = p.top ?? o.top
    top = Math.min(2.65, Math.max(top, sill + 0.3)); sill = Math.max(0, Math.min(sill, top - 0.3))
    const next = [...cur]; next[i] = { ...o, ...fit, sill, top, ...(p.kind ? { kind: p.kind } : {}), ...(p.glass !== undefined ? { glass: p.glass } : {}) }
    const nextOpenings = { ...s.openings, [wall]: next }
    setOpeningOv(nextOpenings)
    set({ openings: nextOpenings })
    useStore.getState().regenElectrics()
  },
  setRail: (wall, on) => {
    const s = useStore.getState(), w = [...baseWalls, ...s.customWalls].find((q) => q.id === wall)
    if (!w) return
    const A = s.nodes[w.a], B = s.nodes[w.b], L = Math.hypot(B[0] - A[0], B[1] - A[1]), mg = 0.15 * PX_PER_M
    const o: Opening = on ? { kind: 'window', from: 0, to: L, sill: 0, top: CEILING, rail: true } : { kind: 'window', from: mg, to: L - mg, sill: 0, top: 2.55 }
    const openings = { ...s.openings, [wall]: [o] }
    setOpeningOv(openings)
    set({ openings, selOpening: { wall, i: 0 } })
    useStore.getState().regenElectrics()
  },
  removeOpening: (wall, i) => {
    const s = useStore.getState(), w = [...baseWalls, ...s.customWalls].find((q) => q.id === wall)
    if (!w) return
    const cur = openingsOf(w, s.nodes).map((o) => { const c = { ...o }; delete c.i; return c as Opening })
    cur.splice(i, 1)
    const nextOpenings = { ...s.openings, [wall]: cur }
    setOpeningOv(nextOpenings)
    set({ openings: nextOpenings, selOpening: null })
    useStore.getState().regenElectrics()
  },
  setNets: (p) => set((s) => ({ nets: { ...s.nets, ...p } })),
  setWifi: (p) => set((s) => ({ wifi: { ...s.wifi, ...p } })),
  setClimate: (p) => set((s) => ({ climate: { ...s.climate, ...p } })),
  setMoney: (p) => set((s) => ({ money: { ...s.money, ...p } })),
  setPrice: (key, p) => set((s) => {
    const prices = { ...(s.money.prices ?? {}) }
    if (!p) delete prices[key]
    else {
      const n = { ...prices[key], ...p } as Record<string, unknown>
      for (const k of Object.keys(n)) if (n[k] === undefined || n[k] === '') delete n[k] // an emptied field is forgotten
      if (Object.keys(n).length) prices[key] = n as Price
      else delete prices[key]
    }
    return { money: { ...s.money, prices } }
  }),
  addExtra: (name, unit) => {
    const id = Math.random().toString(36).slice(2, 8)
    set((s) => ({ money: { ...s.money, extras: [...(s.money.extras ?? []), { id, name: name.trim() || 'Item', unit }] } }))
    return id
  },
  removeExtra: (id) => set((s) => {
    const prices = { ...(s.money.prices ?? {}) }
    delete prices['extra:' + id]
    return { money: { ...s.money, extras: (s.money.extras ?? []).filter((e) => e.id !== id), prices } }
  }),
  setNorth: (deg) => set({ north: ((Math.round(deg) % 360) + 360) % 360 }),
  toggleLight: (room, group) => set((s) => {
    const ui = useUI.getState()
    if (ui.sunOn) { ui.toggleSimLight(lightKey(room, group)); return {} } // the sun simulation has its own switches: the saved ones stay as they are
    const env = useUI.getState().env, auto = env === 'night' || env === 'sunset'
    const k = lightKey(room, group)
    return { lightOv: { ...s.lightOv, [k]: !(s.lightOv[k] ?? auto) } }
  }),
  setLightsAll: (on) => set((s) => { if (on === undefined) return { lightOv: {} }; const next: Record<string, boolean> = {}; for (const l of s.lights) next[lightKey(l.room, l.group)] = on; return { lightOv: next } }),
  regenElectrics: () => set((s) => { const el = autoElectrics(s.nodes, s.customWalls, s.furniture, s.roomKinds, (k) => s.doorState[k] ?? {}); return { lights: el.lights, switches: el.switches } }),
  past: [],
  future: [],
  undo: () => {
    const st = useStore.getState(), p = st.past[st.past.length - 1]
    if (!p) return
    applying = true
    setOpeningOv(p.openings); setDoorStateOv(p.doorState)
    set({ ...p, past: st.past.slice(0, -1), future: [...st.future, snapOf(st)], selected: null, drag: null, guide: null, selOpening: null })
    useStore.getState().regenElectrics()
    applying = false; lastPush = 0; lastPushKey = ''
  },
  redo: () => {
    const st = useStore.getState(), n = st.future[st.future.length - 1]
    if (!n) return
    applying = true
    setOpeningOv(n.openings); setDoorStateOv(n.doorState)
    set({ ...n, future: st.future.slice(0, -1), past: [...st.past, snapOf(st)], selected: null, drag: null, guide: null, selOpening: null })
    useStore.getState().regenElectrics()
    applying = false; lastPush = 0; lastPushKey = ''
  },
  switchFlat: (id) => {
    const s0 = useStore.getState()
    if (s0.flatId !== id) save.flats![s0.flatId] = { nodes: s0.nodes, furniture: s0.furniture, customWalls: s0.customWalls, roomKinds: s0.roomKinds, hintOv: s0.hintOv, criteria: s0.criteria, openings: s0.openings, doorState: s0.doorState, roomStyle: s0.roomStyle, lightOv: s0.lightOv, nets: s0.nets, wifi: s0.wifi, climate: s0.climate, money: s0.money, north: s0.north, versions: s0.versions.map((v) => (v.id === s0.activeVer ? { ...v, furniture: s0.furniture } : v)), activeVer: s0.activeVer, stage: s0.stage, look: LOOK }
    applying = true
    set({ ...flatState(id), past: [], future: [], mode: 'view', selected: null, selOpening: null, selRoom: null, placing: null, tool: 'move', drawStart: null, drag: null, guide: null })
    applying = false; lastPush = 0; lastPushKey = ''; dragPending = false
  },
  selRoom: null,
  notice: null,
  setNotice: (notice) => set({ notice }),
  placing: null,
  selectRoom: (selRoom) => set({ selRoom, placing: null }),
  setCriteria: (criteria) => {
    set({ criteria })
    if (useUI.getState().rulesOnCriteria) useStore.getState().autoFurnish() // optional: instant offline re-furnish; by default the AI button applies the new wishes
  },
  setRoomKind: (id, k) => {
    const room = rooms.find((r) => r.id === id), allowed = room && allowedKinds(room, useStore.getState().nodes)
    if (allowed && !allowed.includes(k)) return // kitchen zone and bathroom are fixed by the building's plumbing
    set((s) => ({ roomKinds: { ...s.roomKinds, [id]: k } }))
    useStore.getState().furnishRoom(id) // switching a room's function re-furnishes it right away
  },
  furnishRoom: (id) => set((s) => {
    const items = autoFurnish(s.nodes, s.customWalls, { kinds: s.roomKinds, hints: s.hintOv, only: id, criteria: s.criteria })
    return { furniture: [...s.furniture.filter((f) => !inRoom(f, id, s.nodes)), ...items], selected: null }
  }),
  startPlacing: (placing) => set({ placing }),
  setHint: (t, p) => {
    set((s) => {
      const hintOv = { ...s.hintOv }
      if (p) hintOv[t] = p; else delete hintOv[t]
      return { hintOv, placing: null }
    })
    const before = useStore.getState().furniture
    useStore.getState().autoFurnish() // the layout follows the pin right away
    // tell the user what the pin cost the neighbours
    const after = useStore.getState().furniture
    const count = (l: Furn[]) => l.reduce<Record<string, number>>((m, f) => { m[f.type] = (m[f.type] ?? 0) + 1; return m }, {})
    const b = count(before), a = count(after), lost: string[] = [], gained: string[] = []
    for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
      if (k === t || k === 'chair') continue
      const d = (a[k] ?? 0) - (b[k] ?? 0)
      if (d < 0) lost.push(CATALOG[k as FType].label.toLowerCase() + (d < -1 ? ' ×' + -d : ''))
      else if (d > 0) gained.push(CATALOG[k as FType].label.toLowerCase() + (d > 1 ? ' ×' + d : ''))
    }
    const parts = [p ? CATALOG[t].label + ' pinned: the other items were re-arranged around it.' : CATALOG[t].label + ' pin removed.']
    if (lost.length) parts.push('No room left for: ' + lost.join(', ') + '.')
    if (gained.length) parts.push('Now also fits: ' + gained.join(', ') + '.')
    useStore.getState().setNotice(parts.join(' '))
  },
  clearHints: () => { set({ hintOv: {}, placing: null, notice: null }); useStore.getState().autoFurnish() },
  tool: 'move',
  drawStart: null,
  cursor: null,
  newThick: 10,
  newDoor: false,
  mode: 'view',
  selected: null,
  drag: null,
  setMode: (m) => set((s) => ((m === 'ai' && !aiAllowed) || (isOnlineFlat(s.flatId) && !editableOnline.has(s.flatId) && !LOOK_MODES.includes(m)) ? {} : { mode: m === 'walls' ? 'openings' : m, /* walls are edited only in the plan tracer, never in the finished flat */ selected: null, selOpening: null, selRoom: null, placing: null, tool: 'move', drawStart: null })),
  setTool: (tool) => set({ tool, drawStart: null, cursor: null, selected: null, selOpening: null }),
  setDrawStart: (drawStart) => set({ drawStart }),
  setCursor: (cursor) => set({ cursor }),
  setNew: (p) => set(p),
  addWall: (a, b) => {
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3 * PX_PER_M) return
    const id = 'c' + Math.random().toString(36).slice(2, 7)
    set((s) => ({
      nodes: { ...s.nodes, [id + 'a']: a, [id + 'b']: b },
      customWalls: [...s.customWalls, { id, a: id + 'a', b: id + 'b', thick: (s.newThick / 100) * PX_PER_M, door: s.newDoor, custom: true }],
      drawStart: null, selected: id + 'a',
    }))
  },
  removeWall: (id) => set((s) => {
    const w = s.customWalls.find((q) => q.id === id)
    if (!w) return {}
    const nodes = { ...s.nodes }; delete nodes[w.a]; delete nodes[w.b]
    return { nodes, customWalls: s.customWalls.filter((q) => q.id !== id), selected: null }
  }),
  patchWall: (id, p) => set((s) => ({ customWalls: s.customWalls.map((q) => (q.id === id ? { ...q, ...p } : q)) })),
  moveWall: (id, mx, mz) => set((s) => {
    const w = s.customWalls.find((q) => q.id === id)
    if (!w) return {}
    const [ax, ay] = s.nodes[w.a], [bx, by] = s.nodes[w.b]
    const dx = mx * PX_PER_M - (ax + bx) / 2, dy = mz * PX_PER_M - (ay + by) / 2
    if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return {}
    return { nodes: { ...s.nodes, [w.a]: [ax + dx, ay + dy], [w.b]: [bx + dx, by + dy] } }
  }),
  select: (selected) => set((s) => {
    if (s.selected === selected) return {}
    const f = selected ? s.furniture.find((q) => q.id === selected) : undefined
    const resetZ = s.axis === 'z' && f && !isWallMounted(f.type)
    return resetZ ? { selected, axis: 'free' as const } : { selected }
  }),
  axis: 'free',
  setAxis: (axis) => set((s) => (s.axis === axis ? {} : { axis })),
  guide: null,
  setGuide: (guide) => set((s) => (s.guide?.x === guide?.x && s.guide?.z === guide?.z ? {} : { guide })),
  duplicateFurn: (id) => set((s) => { const f = s.furniture.find((q) => q.id === id); if (!f) return {}; const c = { ...f, id: 'f' + Math.random().toString(36).slice(2, 7), x: f.x + 0.35, z: f.z + 0.35, group: undefined }; return { furniture: [...s.furniture, c], selected: c.id } }),
  setDrag: (drag) => set({ drag }),
  moveNode: (id, x, z) => set((s) => {
    const old = s.nodes[id]
    if (id[0] === 'c') {
      const all = [...baseWalls, ...s.customWalls]
      const p = snapPoint(x * PX_PER_M, z * PX_PER_M, s.nodes, all, [id, id.slice(0, -1)])
      if (old && Math.abs(p[0] - old[0]) < 1e-4 && Math.abs(p[1] - old[1]) < 1e-4) return {}
      return { nodes: { ...s.nodes, [id]: p } }
    }
    const p = constrainNode(id, x * PX_PER_M, z * PX_PER_M, s.nodes)
    if (!p || (old && Math.abs(p[0] - old[0]) < 1e-4 && Math.abs(p[1] - old[1]) < 1e-4)) return {}
    return { nodes: { ...s.nodes, [id]: p } }
  }),
  // items that belong to a leader (chairs -> table, nightstand -> bed ...) travel with it
  moveFurn: (id, x, z) => set((s) => {
    const f = s.furniture.find((q) => q.id === id)
    if (!f || (Math.abs(x - f.x) < 1e-5 && Math.abs(z - f.z) < 1e-5)) return {}
    const dx = x - f.x, dz = z - f.z
    return { furniture: s.furniture.map((q) => (q.id === id ? { ...q, x, z } : q.group === id ? { ...q, x: q.x + dx, z: q.z + dz } : q)) }
  }),
  patchFurn: (id, p) => set((s) => {
    const f = s.furniture.find((q) => q.id === id)
    if (!f) return {}
    // Floor-standing furniture is locked on the ground (Z/height = 0)
    const patch = isWallMounted(f.type) ? p : { ...p, y: undefined }
    const dr = patch.rot !== undefined ? patch.rot - f.rot : 0
    return {
      furniture: s.furniture.map((q) => {
        if (q.id === id) return { ...q, ...patch }
        if (q.group !== id || !dr) return q
        const ox = q.x - f.x, oz = q.z - f.z // followers turn around the leader
        return { ...q, x: f.x + ox * Math.cos(dr) + oz * Math.sin(dr), z: f.z - ox * Math.sin(dr) + oz * Math.cos(dr), rot: q.rot + dr }
      }),
    }
  }),
  addFurn: (type, style) => {
    const id = 'f' + Math.random().toString(36).slice(2, 7)
    set((s) => {
      const ps = Object.values(s.nodes)
      const cx = ps.reduce((a, p) => a + p[0], 0) / ps.length, cy = ps.reduce((a, p) => a + p[1], 0) / ps.length
      const item = f(id, type, m(cx), m(cy))
      if (style) item.style = style
      if (type === 'shelf') item.y = 1.5
      if (type === 'tv' || type === 'mirror') item.y = 0.9
      if (type === 'towelWarmer') item.y = 1.0
      if (type === 'painting') item.y = 1.3
      if (type === 'ac') item.y = 2.25
      if (item.y === undefined && CATALOG[type].mountAt !== undefined) item.y = CATALOG[type].mountAt
      const carryDrag = { kind: 'furn' as const, id, dx: 0, dz: 0, carry: true, isNew: true, sx: item.x, sz: item.z, sy: item.y ?? 0, cy: 0 }
      if (type === 'gamingDesk') { // its chair comes with it, pushed under the top, and moves with it
        const chair = deskChair(item)
        return { furniture: [...s.furniture, item, chair], selected: id, drag: carryDrag }
      }
      return { furniture: [...s.furniture, item], selected: id, drag: carryDrag }
    })
  },
  removeFurn: (id) => set((s) => ({ furniture: s.furniture.filter((q) => q.id !== id && q.group !== id), selected: null })),
  resetWalls: () => set({ nodes: structuredClone(initialNodes), customWalls: [], selected: null, drawStart: null }),
  autoFurnish: () => set((s) => ({ furniture: autoFurnish(s.nodes, s.customWalls, { kinds: s.roomKinds, hints: s.hintOv, criteria: s.criteria }), selected: null })),
  topView: 0,
  goTop: () => set((s) => ({ topView: s.topView + 1 })),
  clearFurniture: () => set({ furniture: [], selected: null }),
  fitOne: (id) => {
    const s = useStore.getState(), f = s.furniture.find((q) => q.id === id)
    const r = f && fitFurn(f, s.furniture, s.nodes, s.customWalls)
    if (!f || !r) return false
    const dr = r.rot - f.rot
    set({
      furniture: s.furniture.map((q) => {
        if (q.id === id) return r
        if (q.group !== id) return q
        const ox = q.x - f.x, oz = q.z - f.z // the group moves with its leader
        return { ...q, x: r.x + ox * Math.cos(dr) + oz * Math.sin(dr), z: r.z - ox * Math.sin(dr) + oz * Math.cos(dr), rot: q.rot + dr }
      }),
    })
    return true
  },
  fixAll: () => {
    let fixed = 0
    for (const f of useStore.getState().furniture) {
      const s = useStore.getState(), cur = s.furniture.find((q) => q.id === f.id)!
      if (!misplaced(cur, s.nodes, s.customWalls, s.furniture)) continue
      if (s.hintOv[cur.type]) continue // the user pinned this item on purpose: leave it where they put it
      if (useStore.getState().fitOne(f.id)) { fixed++; continue }
      // dependants that can't be placed next to their table / bed are pointless: remove them
      const why = misplacedReason(cur, s.nodes, s.customWalls, s.furniture)
      if (why && (why.startsWith('a chair') || why.startsWith('a nightstand'))) { useStore.getState().removeFurn(f.id); fixed++ }
    }
    return fixed
  },
}))

useStore.subscribe((s, prev) => {
  if (s.openings !== prev.openings) setOpeningOv(s.openings)
  if (s.doorState !== prev.doorState) setDoorStateOv(s.doorState)
})
// lights and switches follow the furniture (kitchen spots, bedside lamps, switches never behind a wardrobe)
let electricsTimer: ReturnType<typeof setTimeout> | undefined
useStore.subscribe((s, prev) => {
  const changed = s.furniture !== prev.furniture || s.nodes !== prev.nodes || s.customWalls !== prev.customWalls || s.roomKinds !== prev.roomKinds || s.flatId !== prev.flatId
  if (!changed && !(prev.drag && !s.drag)) return
  if (s.drag) return
  clearTimeout(electricsTimer)
  electricsTimer = setTimeout(() => useStore.getState().regenElectrics(), 150)
})

// Undo history: every change to walls / furniture / rooms / criteria is recorded automatically.
// A whole drag counts as one step, and a burst of slider changes on one item/opening is merged.
const SNAP_KEYS = ['nodes', 'customWalls', 'furniture', 'roomKinds', 'hintOv', 'criteria', 'openings', 'doorState', 'roomStyle', 'nets', 'wifi', 'climate', 'money'] as const
function snapOf(s: State): Snap { return { nodes: s.nodes, customWalls: s.customWalls, furniture: s.furniture, roomKinds: s.roomKinds, hintOv: s.hintOv, criteria: s.criteria, openings: s.openings, doorState: s.doorState, roomStyle: s.roomStyle, nets: s.nets, wifi: s.wifi, climate: s.climate, money: s.money } }
let applying = false, dragPending = false, lastPush = 0, lastPushKey = ''
useStore.subscribe((s, prev) => {
  if (applying) return
  if (!prev.drag && s.drag) dragPending = true
  if (prev.drag && !s.drag) { dragPending = false; lastPush = 0; lastPushKey = '' }
  if (!s.drag) dragPending = false
  const changed = SNAP_KEYS.filter((k) => s[k] !== prev[k])
  if (!changed.length) return
  const key = changed.length === 1 ? changed[0] : ''
  const mergeFurn = key === 'furniture' && s.furniture.length === prev.furniture.length
  const mergeNets = key === 'nets' && s.nets.panel?.rows.flat().length === prev.nets.panel?.rows.flat().length // typing a label, dragging a slider
  const mergeOpen = key === 'openings' && Object.values(s.openings).reduce((a, b) => a + b.length, 0) === Object.values(prev.openings).reduce((a, b) => a + b.length, 0)
  if (s.drag) {
    if (!dragPending) return
    dragPending = false
  } else {
    const now = Date.now()
    if ((mergeFurn || mergeOpen || mergeNets || key === 'wifi' || key === 'climate' || key === 'money') && lastPushKey === key && now - lastPush < 400) {
      lastPush = now
      return
    }
  }
  lastPush = Date.now()
  lastPushKey = !s.drag && (mergeFurn || mergeOpen || mergeNets || key === 'wifi' || key === 'climate' || key === 'money') ? key : ''
  applying = true
  useStore.setState((st) => ({ past: [...st.past.slice(-99), snapOf(prev)], future: [] }))
  applying = false
})

const SAVE_KEYS = ['flatId', 'nodes', 'furniture', 'customWalls', 'roomKinds', 'hintOv', 'criteria', 'openings', 'doorState', 'roomStyle', 'lightOv', 'nets', 'wifi', 'climate', 'money', 'north', 'versions', 'activeVer', 'stage'] as const
let saveTimer: ReturnType<typeof setTimeout> | undefined
function flushSave() {
  clearTimeout(saveTimer)
  saveTimer = undefined
  const s = useStore.getState()
  save.flats![s.flatId] = { nodes: s.nodes, furniture: s.furniture, customWalls: s.customWalls, roomKinds: s.roomKinds, hintOv: s.hintOv, criteria: s.criteria, openings: s.openings, doorState: s.doorState, roomStyle: s.roomStyle, lightOv: s.lightOv, nets: s.nets, wifi: s.wifi, climate: s.climate, money: s.money, north: s.north, versions: s.versions.map((v) => (v.id === s.activeVer ? { ...v, furniture: s.furniture } : v)), activeVer: s.activeVer, stage: s.stage, look: LOOK }
  persist(s.flatId)
}
useStore.subscribe((s, prev) => {
  if (!SAVE_KEYS.some((k) => s[k] !== prev[k])) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(flushSave, 400)
})
if (typeof addEventListener === 'function') addEventListener('pagehide', () => { if (saveTimer) flushSave() })
// Prevent Vite HMR from creating duplicate Zustand store instances (which breaks Ctrl+Z and splits UI state)
if (import.meta.hot) {
  import.meta.hot.dispose(() => { if (saveTimer) flushSave() })
  import.meta.hot.accept(() => { location.reload() })
}


export const getAllWalls = (): Wall[] => [...baseWalls, ...useStore.getState().customWalls]
export const useAllWalls = (): Wall[] => {
  const c = useStore((s) => s.customWalls)
  const flatId = useStore((s) => s.flatId)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => [...baseWalls, ...c], [c, flatId])
}

/** The saved state of a flat (furniture, layouts, edits, room kinds ...): a copy, or undefined if nothing is saved. */
export function getFlatSave(id: string): FlatSave | undefined {
  if (saveTimer) flushSave() // a change made a moment ago is not written yet
  const sv = save.flats?.[id]
  return sv ? structuredClone(sv) : undefined
}
export function putFlatSave(id: string, sv: FlatSave) {
  save.flats![id] = sv
  persist(useStore.getState().flatId)
}
export type { FlatSave }

/** Forget the saved layout of one flat (used when its geometry was rebuilt or the flat was deleted). */
export function forgetFlatSave(id: string) {
  if (save.flats) delete save.flats[id]
  persist(useStore.getState().flatId)
}
