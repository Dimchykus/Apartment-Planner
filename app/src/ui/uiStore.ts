import type { Band, Goal, Rated } from '../lib/wifi'
import { create } from 'zustand'
import type { EnvId } from '../Outside'
import type { WallsView } from '../lib/cutaway'
import { PLACES, sunPosition, type Place } from '../lib/sun'

export type Quality = 'low' | 'med' | 'high'
export type Theme = 'light' | 'dark'
export const isTouch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
/** The AI runs on Ollama on a computer: it is offered on computers and tablets, never on a phone (a touch screen with a short side under 600 px). */
export const aiAllowed = !(isTouch && typeof screen !== 'undefined' && Math.min(screen.width, screen.height) < 600)

const KEY = 'planner-ui-v1'
export type Popup = 'flats' | 'online' | 'layouts' | 'share' | 'settings'
type Saved = { rulesOnCriteria?: boolean; theme?: Theme; quality?: Quality; res?: number; fps?: number; mcp?: boolean; showFps?: boolean; cards?: Record<string, boolean>; helpSeen?: boolean; env?: EnvId; menuOpen?: boolean; floor?: number; totalFloors?: number; parking?: boolean; gfx?: number; look?: number; wallsView?: WallsView; sunPlace?: Place; sunRoof?: number }
function load(): Saved { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
const saved = load()
// handy for links and testing: ?theme=light|dark  ?quality=low|med|high  ?menu=0|1  ?help=0
const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams()
const prefersDark = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches

/** Phones and tablets get lighter graphics: no "Quality" mode, and "Balanced" without post-processing (see App.tsx).
 *  The desktop effects run a mobile GPU out of memory: the screen goes black, and stays black because the mode is saved. */
const GFX = 2                            // phones with older saved settings start again from the current default (Balanced)
const LOOK = 2                           // settings saved before the studio background existed start with it once
const PROBE = 'planner-gfx-probe'        // present while a heavier mode has not yet proved it survives
const store = typeof localStorage !== 'undefined' ? localStorage : null
const crashed = isTouch && !!store?.getItem(PROBE)
export const mobileQuality = (q: Quality): Quality => (isTouch && q === 'high' ? 'med' : q)
function startQuality(): Quality {
  const asked = qs.get('quality') as Quality | null
  if (asked) return mobileQuality(asked)
  if (!isTouch) return saved.quality || 'high'
  if (crashed) return 'low'
  return saved.gfx === GFX ? mobileQuality(saved.quality || 'med') : 'med'
}
let probeTimer: ReturnType<typeof setTimeout> | undefined
const endProbe = () => { clearTimeout(probeTimer); store?.removeItem(PROBE) }
/** A tab the system kills never reaches `pagehide` or the timer, so the mark is still there on the next start. */
function probe(q: Quality) {
  if (!isTouch || !store) return
  endProbe()
  if (q === 'low') return
  store.setItem(PROBE, '1')
  probeTimer = setTimeout(endProbe, 12000)
}
if (isTouch && typeof addEventListener === 'function') addEventListener('pagehide', endProbe)

/** What the Utilities mode (wires, panel, pipes) shows. Nothing of it is saved. */
export type NetView = {
  power: boolean; light: boolean; earth: boolean; feed: boolean; water: boolean; drain: boolean; vent: boolean; heat: boolean // layers
  cores: boolean                  // every cable as its L, N and PE wires
  line: string | null             // circuit or pipe that stands out
  point: string | null            // selected socket, switch, lamp …
  place: { what: 'socket' | 'move' | 'panel' | 'inverter' | 'riser'; id?: string } | null // the next click on the floor puts this at the nearest wall
  solid: number                   // how visible walls and furniture are (0..1)
  edit: HeatTool | null           // the floor heating is being edited, with this tool; null = wires and pipes
  zone: string | null             // selected area of floor heating
}
export type HeatTool = 'select' | 'rect' | 'shape' | 'room'
/** What the Wi-Fi mode shows. Nothing of it is saved. */
export type WifiView = {
  band: Band
  goal: Goal                      // what the best place is looked for
  play: boolean                   // the waves move
  waves: boolean
  solid: number                   // how visible walls and furniture are (0..1)
  place: boolean                  // the next click on the floor puts the router there
  drag: { x: number; z: number } | null // the router while it is being dragged
  busy: number | null             // share of the search that is done
  best: { list: Rated[]; goal: Goal; key: unknown[] /* what it was worked out from */ } | null
}
/** What the Climate mode shows. Nothing of it is saved. */
export type ClimateView = {
  play: boolean                   // time goes on
  speed: number                   // seconds of the flat in one second on the screen
  flow: boolean                   // the moving air is drawn
  numbers: boolean                // temperatures written on the floor
  y: number                       // height the temperature is shown for, m
  solid: number                   // how visible walls and furniture are (0..1)
  place: string | null            // the next click on the floor hangs this unit ('new' = one more) on the nearest wall
}
export type MoneyView = {
  sel: string | null              // key of the line being edited (lib/money.ts)
  tags: boolean                   // price tags in the 3D view
  hideDone: boolean               // list only what still has to be bought
}
type UI = {
  money: MoneyView
  setMoneyView: (p: Partial<MoneyView>) => void
  climate: ClimateView
  setClimateView: (p: Partial<ClimateView>) => void
  wifi: WifiView
  setWifiView: (p: Partial<WifiView>) => void
  net: NetView
  setNet: (p: Partial<NetView>) => void
  page: 'panel' | null            // full-screen page over the flat (?page=panel); the browser's Back closes it
  setPage: (p: UI['page']) => void
  menuOpen: boolean               // phones: the bottom sheet with the tools of the mode
  conflict: string | null         // id of the flat whose server copy changed meanwhile: the merge window is open
  setConflict: (id: string | null) => void
  popup: Popup | null             // the window opened from the left rail
  setPopup: (p: Popup | null) => void
  toolsOpen: boolean              // the right-hand panel with the tools of the current mode
  sheetTab: 'general' | 'tools'   // phones: which part the bottom sheet shows
  setToolsOpen: (v: boolean) => void
  setSheetTab: (t: 'general' | 'tools') => void
  sheetFull: boolean              // mobile bottom sheet: tall / compact
  theme: Theme
  quality: Quality
  mcp: boolean // the local MCP server may edit the furniture (menu switch)
  mcpOn: boolean // ... and is connected right now
  setMcp: (b: boolean) => void
  setMcpOn: (b: boolean) => void
  fps: number // frame-rate cap, 0 = as fast as the screen
  showFps: boolean
  res: number // render resolution as a share of the screen's pixels: 0 = automatic (from the graphics mode)
  env: EnvId
  floor: number                   // which floor this flat is on (1..25)
  totalFloors: number             // total floors of the building / neighbourhood scale (1..25)
  parking: boolean                // parking lot with cars around the building
  setFloor: (n: number) => void
  setTotalFloors: (n: number) => void
  setParking: (b: boolean) => void
  // ---- sun simulation
  sunOn: boolean                  // the light follows the clock below instead of the chosen background
  sunHeld: boolean                // switched off only while an editing mode is open: it comes back by itself
  sunHour: number                 // 0..24, clock time
  sunDay: string                  // "MM-DD"
  sunPlace: Place
  sunRoof: number                 // how visible the ceiling is (0..1); it always keeps the sun out
  sunPlay: boolean                // the day is running
  simLights: Record<string, boolean> // lamps switched by hand since the last dusk or dawn
  setSun: (p: Partial<Pick<UI, 'sunOn' | 'sunHeld' | 'sunHour' | 'sunDay' | 'sunPlace' | 'sunRoof' | 'sunPlay'>>) => void
  toggleSimLight: (key: string) => void
  wallsView: WallsView            // 3D view: all walls, the near ones cut away, or all down
  setWallsView: (v: WallsView) => void
  on2d: boolean
  overlay: boolean
  ceiling2d: boolean
  ortho: boolean                  // Orbit view with an orthographic camera (no perspective distortion)
  setOrtho: (v: boolean) => void
  wallView: { a: [number, number]; b: [number, number]; n: [number, number]; label: string } | null // elevation view of one wall (metres)
  setWallView: (w: UI['wallView']) => void
  viewReset: number               // bumped to put the camera of the current mode back where it starts
  resetView: () => void
  rulesOnCriteria: boolean
  setRulesOnCriteria: (v: boolean) => void
  setCeiling2d: (v: boolean) => void
  flatOpacity: number
  cards: Record<string, boolean>  // which side-menu cards are open
  helpOpen: boolean
  helpSeen: boolean
  tracer: { id: string | null } | null // plan tracer (null = closed; id = flat being edited, null = new flat)
  renderOpen: boolean             // the "Render in Blender" window
  setRenderOpen: (v: boolean) => void
  aiModal: boolean                // the local AI connection / models window (usable from any screen)
  setAiModal: (v: boolean) => void
  flatsVersion: number            // bumped whenever the flat list changes
  toast: string | null
  /** The browser refused to store the flats (full or blocked): StorageAlert says so until a save works again. */
  saveFailed: boolean
  setMenuOpen: (v: boolean) => void
  setSheetFull: (v: boolean) => void
  setTheme: (t: Theme) => void
  setQuality: (q: Quality) => void
  setRes: (r: number) => void
  setFps: (f: number) => void
  setShowFps: (b: boolean) => void
  setEnv: (e: EnvId) => void
  setOn2d: (v: boolean) => void
  setOverlay: (v: boolean) => void
  setFlatOpacity: (v: number) => void
  toggleCard: (id: string, dflt?: boolean) => void
  setHelp: (v: boolean) => void
  openTracer: (id: string | null) => void
  closeTracer: () => void
  bumpFlats: () => void
  showToast: (t: string | null) => void
}

const today = () => { const d = new Date(); return String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
/** Is it dark in the sun simulation? Lamps come on a little before the sun is gone, as they do at home. */
export const simDark = (s: Pick<UI, 'sunPlace' | 'sunDay' | 'sunHour'>) => sunPosition({ place: s.sunPlace, day: s.sunDay, hour: s.sunHour }).alt < 1.5

export const useUI = create<UI>((set, get) => ({
  money: { sel: null, tags: true, hideDone: false },
  setMoneyView: (p) => set((s) => ({ money: { ...s.money, ...p } })),
  net: { power: true, light: true, earth: true, feed: true, water: true, drain: true, vent: true, heat: true, cores: false, line: null, point: null, place: null, solid: 0.2, edit: null, zone: null },
  setNet: (p) => set((s) => ({ net: { ...s.net, ...p } })),
  wifi: { band: '5', goal: 'both', play: !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches), waves: true, solid: 0.15, place: false, drag: null, busy: null, best: null },
  climate: { play: true, speed: 60, flow: true, numbers: true, y: 1.1, solid: 0.15, place: null },
  setClimateView: (p) => set((s) => ({ climate: { ...s.climate, ...p } })),
  setWifiView: (p) => set((s) => ({ wifi: { ...s.wifi, ...p } })),
  page: qs.get('page') === 'panel' ? 'panel' : null,
  setPage: (page) => {
    if (page === get().page) return
    set({ page })
    const u = new URL(location.href)
    if (page) { u.searchParams.set('page', page); history.pushState(null, '', u) } else { u.searchParams.delete('page'); history.replaceState(null, '', u) }
  },
  popup: null,
  conflict: null,
  setConflict: (conflict) => set({ conflict }),
  setPopup: (popup) => set({ popup }),
  menuOpen: qs.has('menu') ? qs.get('menu') !== '0' : saved.menuOpen ?? true,
  sheetFull: false,
  toolsOpen: true,
  sheetTab: 'general',
  setToolsOpen: (toolsOpen) => set({ toolsOpen }),
  setSheetTab: (sheetTab) => set({ sheetTab }),
  theme: (qs.get('theme') as Theme) || saved.theme || (prefersDark ? 'dark' : 'light'),
  mcp: qs.has('mcp') || (saved.mcp ?? false),
  mcpOn: false,
  setMcp: (mcp) => set({ mcp }),
  setMcpOn: (mcpOn) => set({ mcpOn }),
  fps: qs.has('fps') ? Number(qs.get('fps')) : saved.fps ?? 60,
  showFps: saved.showFps ?? false,
  res: Number(qs.get('res')) || (isTouch && saved.gfx !== GFX ? 0 : saved.res) || 0,
  quality: startQuality(),
  env: (qs.get('env') as EnvId) || (saved.look === LOOK ? saved.env : undefined) || 'off',
  floor: saved.floor ?? 5,
  totalFloors: saved.totalFloors ?? 9,
  parking: saved.parking ?? true,
  setFloor: (n) => set((s) => { const floor = Math.max(1, Math.min(25, Math.round(n))); return { floor, totalFloors: Math.max(s.totalFloors, floor) } }),
  setTotalFloors: (n) => set((s) => { const totalFloors = Math.max(1, Math.min(25, Math.round(n))); return { totalFloors, floor: Math.min(s.floor, totalFloors) } }),
  setParking: (parking) => set({ parking }),
  sunOn: qs.has('sun'),
  sunHeld: false,
  sunHour: Number(qs.get('sun')) || 14,
  sunDay: qs.get('day') || today(),
  sunPlace: saved.sunPlace ?? PLACES[0],
  sunRoof: saved.sunRoof ?? 0.05,
  sunPlay: false,
  simLights: {},
  setSun: (p) => set((s) => {
    const n = { ...s, ...p }
    return simDark(n) !== simDark(s) || (p.sunOn !== undefined && p.sunHeld === undefined) ? { ...p, simLights: {} } : p // dusk, dawn and a fresh start put every lamp back on automatic
  }),
  toggleSimLight: (key) => set((s) => ({ simLights: { ...s.simLights, [key]: !(s.simLights[key] ?? simDark(s)) } })),
  wallsView: (qs.get('walls') as WallsView) || saved.wallsView || 'cut',
  setWallsView: (wallsView) => set({ wallsView }),
  on2d: false,
  overlay: false,
  ceiling2d: false,
  ortho: false,
  setOrtho: (ortho) => set({ ortho }),
  wallView: null,
  setWallView: (wallView) => set({ wallView }),
  viewReset: 0,
  resetView: () => set((s) => ({ viewReset: s.viewReset + 1 })),
  rulesOnCriteria: saved.rulesOnCriteria ?? false,
  setRulesOnCriteria: (rulesOnCriteria) => set({ rulesOnCriteria }),
  setCeiling2d: (ceiling2d) => set({ ceiling2d }),
  flatOpacity: 0.35,
  cards: { ...(saved.cards ?? {}), ...Object.fromEntries((qs.get('open') ?? '').split(',').filter(Boolean).map((k) => [k, true])), ...Object.fromEntries((qs.get('close') ?? '').split(',').filter(Boolean).map((k) => [k, false])) },
  helpOpen: qs.get('help') === '0' ? false : !saved.helpSeen,
  helpSeen: !!saved.helpSeen,
  tracer: qs.has('tracer') ? { id: null } : null,
  renderOpen: false,
  setRenderOpen: (renderOpen) => set({ renderOpen }),
  aiModal: false,
  setAiModal: (aiModal) => set({ aiModal }),
  flatsVersion: 0,
  toast: crashed ? 'Graphics were set back to Performance: the last mode was too heavy for this device.' : null,
  saveFailed: false,
  setMenuOpen: (menuOpen) => set({ menuOpen }),
  setSheetFull: (sheetFull) => set({ sheetFull }),
  setTheme: (theme) => set({ theme }),
  setQuality: (q) => { const quality = mobileQuality(q); probe(quality); set({ quality }) },
  setRes: (res) => set({ res }),
  setFps: (fps) => set({ fps }),
  setShowFps: (showFps) => set({ showFps }),
  setEnv: (env) => set({ env }),
  setOn2d: (on2d) => set({ on2d }),
  setOverlay: (overlay) => set({ overlay }),
  setFlatOpacity: (flatOpacity) => set({ flatOpacity }),
  toggleCard: (id, dflt = true) => set((s) => ({ cards: { ...s.cards, [id]: !(s.cards[id] ?? dflt) } })),
  setHelp: (helpOpen) => set({ helpOpen, helpSeen: true }),
  openTracer: (id) => set({ tracer: { id } }),
  closeTracer: () => set({ tracer: null }),
  bumpFlats: () => set((s) => ({ flatsVersion: s.flatsVersion + 1 })),
  showToast: (toast) => { set({ toast }); if (toast) setTimeout(() => get().toast === toast && set({ toast: null }), 3500) },
}))

useUI.subscribe((s) => {
  try { localStorage.setItem(KEY, JSON.stringify({ rulesOnCriteria: s.rulesOnCriteria, theme: s.theme, quality: s.quality, res: s.res, mcp: s.mcp, fps: s.fps, showFps: s.showFps, cards: s.cards, helpSeen: s.helpSeen, env: s.env, menuOpen: s.menuOpen, floor: s.floor, totalFloors: s.totalFloors, parking: s.parking, gfx: GFX, look: LOOK, wallsView: s.wallsView, sunPlace: s.sunPlace, sunRoof: s.sunRoof } satisfies Saved)) } catch { /* ignore */ }
})
probe(useUI.getState().quality)
if (crashed) setTimeout(() => useUI.setState({ toast: null }), 6000)
useUI.setState({}) // writes the settings once, so a rescued mode is saved even if nothing else changes
if (typeof addEventListener === 'function') addEventListener('popstate', () => useUI.setState({ page: new URLSearchParams(location.search).get('page') === 'panel' ? 'panel' : null }))
