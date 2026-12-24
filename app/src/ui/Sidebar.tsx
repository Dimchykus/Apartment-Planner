import { FEEDBACK_URL } from '../lib/feedback'
import { onlineLink } from '../lib/links'
import { memo, useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { useUI, isTouch } from './uiStore'
import { Icon } from './Icon'
import { useStore, isOnlineFlat, type FType } from '../store'
import { FurniturePicker } from './FurniturePicker'
import { publishedAs, renameOnline, useOnline } from '../lib/online'
import { isWallMounted } from '../catalog'
import { FLATS, BUILTIN_IDS } from '../flats'
import { ENVS } from '../Outside'
import { SunPanel } from './SunPanel'
import { roomAreas, totalArea, STATED_TOTAL, insetRoom, rooms as planRooms } from '../plan'
import { roomSize } from '../Dims'
import { kindInfo } from '../roomkinds'
import { misplaced } from '../autofurnish'
import { CriteriaPanel, SpaceSummary, RoomsPanel, FurnPanel } from './Panels'
import { StylePanel, OpeningsPanel, DoorLightControls } from './StylePanels'
import { AiPanel } from './AiPanel'
import { DimsPanel } from './DimsPanel'
import { UtilitiesPanel } from './UtilitiesPanel'
import { WifiPanel } from './WifiPanel'
import { MoneyPanel } from './MoneyPanel'
import { ClimatePanel } from './ClimatePanel'
import { LifePanel } from './LifePanel'
import { MODS } from './mods'
import { startCarry } from '../Editor'
import { describeRooms } from '../autofurnish'
import { duplicateFlat, deleteUserFlat, exportFlat, importFlatFile, exportProject, importProject, renameUserFlat, isUserFlat } from '../lib/libraryActions'

/** Collapsible section of the side menu. */
export function Card({ id, title, icon, dflt = true, badge, children }: { id: string; title: string; icon: string; dflt?: boolean; badge?: ReactNode; children: ReactNode }) {
  const open = useUI((s) => s.cards[id] ?? dflt)
  const toggle = useUI((s) => s.toggleCard)
  return (
    <section className={'card' + (open ? ' open' : '')}>
      <button className="card-h" onClick={() => toggle(id, dflt)} aria-expanded={open}>
        <Icon n={icon} size={16} /><span>{title}</span>{badge}<Icon n="down" size={16} />
      </button>
      {open && <div className="card-b">{children}</div>}
    </section>
  )
}

const MODE_TITLES: Record<string, [string, string]> = {
  view: ['Look around', 'orbit'], walk: ['Walk through', 'walk'], fly: ['Free flight', 'fly'], walls: ['Doors & windows', 'door'], furniture: ['Furniture', 'box'],
  move: ['Move items', 'move'], rooms: ['Rooms & zones', 'rooms'], dims: ['Dimensions', 'ruler'], style: ['Walls & floors', 'palette'], openings: ['Doors & windows', 'door'], ai: ['AI', 'sparkles'],
  ...Object.fromEntries(MODS.map((q) => [q.id, [q.title, q.icon]])),
}

/** Perspective / orthographic camera for the Orbit view. */
function ProjectionSwitch() {
  const u = useUI()
  return (
    <div className="seg" role="group" aria-label="Camera">
      <button className={!u.ortho ? 'on' : ''} onClick={() => u.setOrtho(false)} title="Natural 3D view with perspective">Perspective</button>
      <button className={u.ortho ? 'on' : ''} onClick={() => u.setOrtho(true)} title="Parallel lines stay parallel: good for measuring and aligning">Orthographic</button>
    </div>
  )
}

/** Top-down plan view, or an elevation view of one wall: handy for lining things up. */
const ViewTools = memo(function ViewTools() {
  const nodes = useStore((s) => s.nodes)
  const customWalls = useStore((s) => s.customWalls)
  const roomKinds = useStore((s) => s.roomKinds)
  const flatId = useStore((s) => s.flatId)
  const on2d = useUI((u) => u.on2d)
  const wallView = useUI((u) => u.wallView)
  const setWallView = useUI((u) => u.setWallView)
  const setOn2d = useUI((u) => u.setOn2d)
  const edges = useMemo(
    () => describeRooms(nodes, customWalls, roomKinds).flatMap((r) => r.edges.filter((e) => e.len >= 0.8).map((e) => ({ r, e }))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nodes, customWalls, roomKinds, flatId],
  )
  const cur = wallView ? edges.findIndex(({ e }) => wallView.label === e.i + '|' + e.from.join()) : -1
  return (
    <div className="sel">
      <b>Align</b>
      <div className="seg">
        <button className={!on2d && !wallView ? 'on' : ''} onClick={() => { setWallView(null); setOn2d(false) }}>3D</button>
        <button className={on2d && !wallView ? 'on' : ''} onClick={() => { setWallView(null); setOn2d(true) }}>2D plan</button>
        <button className={wallView ? 'on' : ''} onClick={() => { const f = edges[0]; if (f) setWallView({ a: f.e.from, b: f.e.to, n: f.e.normal, label: f.e.i + '|' + f.e.from.join() }) }}>Wall</button>
      </div>
      {wallView && (
        <select value={cur} onChange={(e) => { const f = edges[+e.target.value]; if (f) setWallView({ a: f.e.from, b: f.e.to, n: f.e.normal, label: f.e.i + '|' + f.e.from.join() }) }}>
          {edges.map(({ r, e }, k) => <option key={k} value={k}>{r.name.replace(/ \(.*\)/, '')} · wall {e.i + 1} · {e.len} m</option>)}
        </select>
      )}
    </div>
  )
})

/** Everything the current mode needs: its tools and settings. */
function ModePanel() {
  const s = useStore()
  const on2d = useUI((u) => u.on2d)
  const sel = s.furniture.find((f) => f.id === s.selected)
  const mode = s.mode
  const touch = isTouch
  const tip = (t: React.ReactNode) => <p className="hint">{t}</p>
  if (mode === 'view') return (<>{!on2d && <ProjectionSwitch />}{tip(<>{on2d ? 'Top-down plan. ' : ''}{touch ? 'One finger turns, two zoom.' : 'Drag = turn · right-drag = move · wheel = zoom.'}</>)}</>)
  if (mode === 'walk') return tip(touch ? 'Stick = walk, drag = look.' : <>Click to look · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk · <kbd>Shift</kbd> run · <kbd>Space</kbd> jump · <kbd>C</kbd> crouch · <kbd>E</kbd> use · <kbd>Esc</kbd> release.</>)
  if (mode === 'fly') return tip(touch ? 'Stick = fly, ▲▼ = up / down.' : <>Click to look · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly · <kbd>Space</kbd>/<kbd>C</kbd> up / down · wheel = speed.</>)
  if (mode === 'dims') return <DimsPanel />
  if (mode === 'rooms') return <RoomsPanel />
  if (mode === 'style') return <StylePanel />
  if (mode === 'sun') return <SunPanel />
  if (mode === 'utilities') return <UtilitiesPanel />
  if (mode === 'wifi') return <WifiPanel />
  if (mode === 'money') return <MoneyPanel />
  if (mode === 'climate') return <ClimatePanel />
  if (mode === 'life') return <LifePanel />
  if (mode === 'ai') return <AiPanel />
  if (mode === 'openings') return (<><OpeningsPanel /><ViewTools /></>)
  if (mode === 'move') return (<>
    <div className="sel">
      <b>Move</b>
      <div className="seg four">
        {([['free', 'Free'], ['x', 'X'], ['y', 'Y'], ['z', 'Z height']] as const).map(([k, l]) => {
          const zLocked = k === 'z' && !!sel && !isWallMounted(sel.type)
          return <button key={k} disabled={zLocked} className={!zLocked && s.axis === k ? 'on' : ''} onClick={() => s.setAxis(s.axis === k && k !== 'free' ? 'free' : k)} title={zLocked ? 'Floor items are locked to the ground' : k === 'free' ? 'Any direction' : 'Key ' + k.toUpperCase()}>{l}</button>
        })}
      </div>
      <button className="btn" disabled={!sel} onClick={() => sel && startCarry(sel.id)} title="Click or Enter drops it, Esc cancels">Pick up (Enter)</button>
    </div>
    <ViewTools />
    {tip(<>Drag an item · <kbd>R</kbd> turn · <kbd>X</kbd><kbd>Y</kbd><kbd>Z</kbd> lock axis · <kbd>Ctrl</kbd>+<kbd>D</kbd> copy</>)}
    {sel && <FurnPanel sel={sel} />}
  </>)
  // furniture
  const bad = s.furniture.filter((f) => misplaced(f, s.nodes, s.customWalls, s.furniture)).length
  return (<>
    <AddFurniture />
    {sel ? <FurnPanel sel={sel} /> : tip('Click an item to edit it. Use Move to drag.')}
    {bad > 0 && <div className="warn">⚠ {bad} item(s) don't fit <button className="btn sm" onClick={() => s.fixAll()}>Fix all</button></div>}
    <button className="btn primary wide" onClick={s.autoFurnish} title="Instant, always the same result">Auto-furnish</button>
    <button className="btn wide" onClick={s.clearFurniture}>Clear all</button>
    <CriteriaPanel />
    <SpaceSummary />
  </>)
}

function AddFurniture() {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const pick = useCallback((t: FType, style?: string) => { setOpen(false); useStore.getState().addFurn(t, style) }, [])
  return (<>
    <button className="btn primary wide" onClick={() => setOpen(true)}><Icon n="plus" size={15} /> Add furniture…</button>
    <FurniturePicker open={open} onClose={close} onPick={pick} />
  </>)
}

export function Overview() {
  const nodes = useStore((s) => s.nodes)
  const customWalls = useStore((s) => s.customWalls)
  const roomKinds = useStore((s) => s.roomKinds)
  const flatId = useStore((s) => s.flatId)
  const { areas, tot, sizes } = useMemo(() => ({
    areas: roomAreas(nodes, customWalls),
    tot: totalArea(nodes, customWalls),
    sizes: Object.fromEntries(planRooms.map((r) => [r.id, roomSize(insetRoom(r, nodes))])),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [nodes, customWalls, flatId])
  const diff = STATED_TOTAL ? tot.living - STATED_TOTAL : 0
  return (<>
    <div className="big">
      <span>{tot.living.toFixed(2)}<small> m²</small></span>
      <em>total area, loggia ×0.5{STATED_TOTAL ? <> · plan says {STATED_TOTAL} <b className={Math.abs(diff) > 1.5 ? 'bad' : 'ok'}>({diff >= 0 ? '+' : ''}{diff.toFixed(1)})</b></> : null}</em>
    </div>
    <table className="areas">
      <tbody>
        {areas.map(({ room, area }) => {
          const sz = sizes[room.id]
          return (
            <tr key={room.id}>
              <td>{roomKinds[room.id] ? kindInfo(roomKinds[room.id]).label : room.name} <small className="muted">{sz.w.toFixed(2)}×{sz.d.toFixed(2)} m</small></td>
              <td>{area.toFixed(1)}{room.stated ? <i> / {room.stated.toFixed(1)}</i> : null}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
    <small className="muted">Net area without walls · full loggia {tot.gross.toFixed(1)} m²</small>
    <button className="btn wide" onClick={() => useStore.getState().modernizeFlat()} title="Creates a new layout with the latest finishes, open brick loggia & upgraded furniture without deleting existing layouts">
      <Icon n="palette" size={15} /> Modernize to latest look
    </button>
  </>)
}

export function Scene() {
  const u = useUI()
  return (<>
    <label className="row">Background
      <select value={u.env} onChange={(e) => u.setEnv(e.target.value as typeof u.env)}>{ENVS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select>
    </label>
    <div className="lbl-row"><span>Walls in the 3D view</span></div>
    <div className="seg">
      {([['cut', 'Cutaway', 'Walls between you and the rooms go down'], ['full', 'Full', 'Every wall stays up'], ['down', 'Down', 'All walls down to a low kerb']] as const).map(([id, label, title]) => (
        <button key={id} className={'btn' + (u.wallsView === id ? ' on' : '')} onClick={() => u.setWallsView(id)} title={title}>{label}</button>
      ))}
    </div>
    <div className="lbl-row"><span>Graphics</span></div>
    <div className="seg">
      {([['low', 'Performance'], ['med', 'Balanced'], ['high', 'Quality']] as const).filter(([id]) => !isTouch || id !== 'high').map(([id, label]) => (
        <button key={id} className={'btn' + (u.quality === id ? ' on' : '')} onClick={() => u.setQuality(id)} title={id === 'low' ? 'Simple shadows, no ambient occlusion: for phones and old PCs' : id === 'med' ? 'Shadows and ambient occlusion at moderate cost' : 'Soft shadows, ambient occlusion, bloom: heaviest'}>{label}</button>
      ))}
    </div>
    <button className={'btn wide' + (u.overlay ? ' on' : '')} onClick={() => { u.setOverlay(!u.overlay); if (!u.overlay) u.setOn2d(true) }}><Icon n="image" size={15} /> Plan overlay</button>
    {u.overlay && (
      <label className="slider">3D flat opacity {Math.round(u.flatOpacity * 100)}%
        <input type="range" min={0} max={100} value={Math.round(u.flatOpacity * 100)} onChange={(e) => u.setFlatOpacity(+e.target.value / 100)} />
      </label>
    )}
    <details className="more">
      <summary>Building &amp; surroundings</summary>
      <label className="slider">Flat floor: {u.floor} / {u.totalFloors}
        <input type="range" min={1} max={25} step={1} value={u.floor} onChange={(e) => u.setFloor(+e.target.value)} />
      </label>
      <label className="slider">Building floors: {u.totalFloors}
        <input type="range" min={1} max={25} step={1} value={u.totalFloors} onChange={(e) => u.setTotalFloors(+e.target.value)} />
      </label>
      <label className="check"><input type="checkbox" checked={u.parking} onChange={(e) => u.setParking(e.target.checked)} /> Parking &amp; cars around building</label>
    </details>
    <a className="btn wide" href={FEEDBACK_URL} target="_blank" rel="noopener"><Icon n="chat" size={15} /> Send feedback</a>
    <details className="more">
      <summary>Performance &amp; advanced</summary>
      <label className="row">Resolution
        <select value={u.res} onChange={(e) => u.setRes(+e.target.value)}>
          <option value={0}>Automatic</option>{!isTouch && <option value={1}>Full (100%)</option>}<option value={0.75}>75%</option><option value={0.5}>50%</option><option value={0.35}>35% (lowest GPU load)</option>
        </select>
      </label>
      <label className="row">Frame rate
        <select value={u.fps} onChange={(e) => u.setFps(+e.target.value)}>
          <option value={0}>Unlimited (screen speed)</option><option value={60}>60 FPS</option><option value={45}>45 FPS</option><option value={30}>30 FPS (saves GPU)</option><option value={20}>20 FPS</option>
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={u.showFps} onChange={(e) => u.setShowFps(e.target.checked)} /> Show FPS counter</label>
      {u.on2d && <label className="check"><input type="checkbox" checked={u.ceiling2d} onChange={(e) => u.setCeiling2d(e.target.checked)} /> Show the ceiling in the 2D view</label>}
      <DoorLightControls />
      <label className="check" title="Lets Claude (Claude Code with the flat-planner MCP server, see app/mcp) read this flat and edit its furniture from the chat. Local only.">
        <input type="checkbox" checked={u.mcp} onChange={(e) => u.setMcp(e.target.checked)} /> Claude connection (MCP)
        {u.mcp && <em className="pill" style={{ marginLeft: 6, color: u.mcpOn ? '#3a9d5d' : '#e08a1e' }}>{u.mcpOn ? 'connected' : 'waiting for server…'}</em>}
      </label>
    </details>
  </>)
}

/** Rename a flat of "My flats"; a published one gets the same name online (only its author, signed in, can do that). */
async function rename(id: string, name: string) {
  const row = publishedAs(id)
  if (!row || !useOnline.getState().user) return renameUserFlat(id, name)
  const e = await renameOnline(row, name)
  if (e) useUI.getState().showToast(e)
}

export function Library() {
  const u = useUI()
  const s = useStore()
  useUI((x) => x.flatsVersion)
  const file = useRef<HTMLInputElement>(null)
  return (<>
    <div className="flats">
      {FLATS.map((f) => {
        const mine = isUserFlat(f.id), online = isOnlineFlat(f.id)
        return (
          <div key={f.id} className={'flat' + (f.id === s.flatId ? ' on' : '')}>
            <button className="flat-main" onClick={() => f.id !== s.flatId && s.switchFlat(f.id)} title="Open this flat">
              <b>{f.name.replace(/ · .*$/, '')}</b>
              <small>{online ? 'from Online · ' : BUILTIN_IDS.has(f.id) ? 'example · ' : ''}{f.statedTotal || f.netTotal ? (f.statedTotal || f.netTotal) + ' m² · ' : ''}{f.rooms.filter((r) => !r.skip).length} rooms</small>
            </button>
            <div className="flat-act">
              {mine && <button className="ibtn" title="Edit the plan" onClick={() => u.openTracer(f.id)}><Icon n="edit" size={15} /></button>}
              {mine && <button className="ibtn" title="Rename" onClick={() => { const n = prompt('Flat name', f.name); if (n) rename(f.id, n) }}><Icon n="menu" size={15} /></button>}
              {!online && <button className="ibtn" title="Make an editable copy in My flats" onClick={() => { const id = duplicateFlat(f.id); if (id) u.showToast('Copy created. Use the pencil to edit its walls and rooms.') }}><Icon n="copy" size={15} /></button>}
              {mine && <button className="ibtn" title="Export to a file" onClick={() => exportFlat(f.id)}><Icon n="download" size={15} /></button>}
              {mine && <button className="ibtn danger" title="Delete" onClick={() => { if (confirm('Delete "' + f.name + '"? This cannot be undone.' + (FLATS.length < 2 ? ' It is your only flat, so the example flat takes its place.' : ''))) deleteUserFlat(f.id) }}><Icon n="trash" size={15} /></button>}
            </div>
          </div>
        )
      })}
    </div>
    <button className="btn primary wide" onClick={() => u.openTracer(null)}><Icon n="plus" size={16} /> New flat from a plan image</button>
    <button className="btn wide" onClick={() => file.current?.click()}><Icon n="upload" size={15} /> Import a flat file</button>
    <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFlatFile(f); e.target.value = '' }} />
  </>)
}

export function Share() {
  const u = useUI()
  useStore((s) => s.flatId)
  const link = onlineLink()
  const f = useRef<HTMLInputElement>(null)
  return (<>
    <button className="btn wide" disabled={!link} onClick={() => { const l = onlineLink(); if (!l) return; navigator.clipboard?.writeText(l); u.showToast('Link copied. Others can open it if the flat is public.') }}><Icon n="copy" size={15} /> Copy link</button>
    {!link && <p className="hint">Only flats that are online have a link. Publish this one in Online to send it.</p>}
    <div className="row2">
      <button className="btn" onClick={exportProject}><Icon n="download" size={15} /> Export project</button>
      <button className="btn" onClick={() => f.current?.click()}><Icon n="upload" size={15} /> Import project</button>
    </div>
    <input ref={f} type="file" accept=".json,application/json" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) importProject(x); e.target.value = '' }} />
    <button className="btn wide" onClick={() => u.setRenderOpen(true)}><Icon n="camera" size={15} /> Render in Blender</button>
  </>)
}

export const EDIT_MODES: string[] = ['walls', 'furniture', 'move', 'rooms', 'style', 'openings', 'dims', 'ai', ...MODS.map((q) => q.id)]
export const narrow = () => typeof window !== 'undefined' && window.innerWidth < 760

/** Phones only: the settings of the current mode in a bottom sheet (on a computer they are in the right-hand panel). */
export function Sidebar() {
  const menuOpen = useUI((s) => s.menuOpen)
  const setMenuOpen = useUI((s) => s.setMenuOpen)
  const sheetFull = useUI((s) => s.sheetFull)
  const setSheetFull = useUI((s) => s.setSheetFull)
  const mode = useStore((s) => s.mode)
  if (!narrow()) return null
  const [title, icon] = MODE_TITLES[mode] ?? ['Tools', 'sliders']
  return (
    <aside className={'side' + (menuOpen ? '' : ' closed') + (sheetFull ? ' full' : '')} aria-label={title}>
      <header className="side-h">
        <div className="logo tool"><Icon n={icon} size={18} /></div>
        <div className="side-t"><b>{title}</b></div>
        <button className="ibtn" onClick={() => setMenuOpen(false)} title="Hide"><Icon n="left" /></button>
      </header>
      <button className="grab-handle" aria-label="Expand or collapse" onClick={() => setSheetFull(!sheetFull)}><i /></button>
      <div className="side-body"><ModePanel /></div>
    </aside>
  )
}

/** Right-hand panel: the settings of the current mode. */
export function ToolPanel() {
  const toolsOpen = useUI((s) => s.toolsOpen)
  const setToolsOpen = useUI((s) => s.setToolsOpen)
  const mode = useStore((s) => s.mode)
  const [title, icon] = MODE_TITLES[mode] ?? ['Tools', 'sliders']
  if (narrow()) return null
  return (
    <aside className={'side tools' + (toolsOpen ? '' : ' closed')} aria-label={title}>
      <header className="side-h">
        <div className="logo tool"><Icon n={icon} size={18} /></div>
        <div className="side-t"><b>{title}</b></div>
        <button className="ibtn" onClick={() => setToolsOpen(false)} title="Hide (H)"><Icon n="right" /></button>
      </header>
      <div className="side-body"><ModePanel /></div>
    </aside>
  )
}

/** Small button that brings the right-hand panel back after it was hidden. */
export function ToolsTab() {
  const u = useUI()
  const mode = useStore((s) => s.mode)
  if (u.toolsOpen || narrow()) return null
  const [title, icon] = MODE_TITLES[mode] ?? ['Tools', 'sliders']
  return <button className="fab-tools" onClick={() => u.setToolsOpen(true)} title="Show settings (H)"><Icon n={icon} size={18} /><span>{title}</span></button>
}
