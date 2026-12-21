import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore, useAllWalls } from '../store'
import { useUI } from './uiStore'
import { Icon } from './Icon'
import { rooms, insetRoom, m, PX_PER_M } from '../plan'
import { kindInfo } from '../roomkinds'
import { wallSides } from '../lib/wallGeom'
import { clock, compass, facing, LONG, PLACES, sunDay, sunnyHours, sunPosition, type Place } from '../lib/sun'
import { ENVS } from '../Outside'
import { EDIT_MODES } from './Sidebar'
import { useLife } from '../lifeRun'

const R = 100 // radius of the dial in its own units

/** Plan of the flat inside a compass: turn the ring until N points the way it does in reality. */
function NorthDial() {
  const north = useStore((s) => s.north), setNorth = useStore((s) => s.setNorth), nodes = useStore((s) => s.nodes), flatId = useStore((s) => s.flatId)
  const place = useUI((s) => s.sunPlace), day = useUI((s) => s.sunDay), hour = useUI((s) => s.sunHour)
  const svg = useRef<SVGSVGElement>(null), drag = useRef(0)
  const plan = useMemo(() => {
    const polys = rooms.map((r) => ({ id: r.id, loggia: r.floor === 'loggia', pts: insetRoom(r, nodes).map(([x, y]) => [m(x), m(y)]) })), all = polys.flatMap((p) => p.pts)
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2
    const k = 58 / Math.max(...all.map(([x, y]) => Math.hypot(x - cx, y - cy)), 1)
    return polys.map((p) => ({ ...p, d: 'M' + p.pts.map(([x, y]) => ((x - cx) * k).toFixed(1) + ' ' + ((y - cy) * k).toFixed(1)).join('L') + 'Z' }))
  }, [nodes, flatId]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = north ?? 0, sun = sunPosition({ place, day, hour }), sa = ((sun.az + n) * Math.PI) / 180
  const angle = (e: React.PointerEvent) => { const b = svg.current!.getBoundingClientRect(); return (Math.atan2(e.clientX - b.left - b.width / 2, -(e.clientY - b.top - b.height / 2)) * 180) / Math.PI }
  const arrow = Math.abs((((n % 360) + 540) % 360) - 180) < 1 // at the top already
  return (<>
    <svg ref={svg} className="sun-dial" viewBox="-124 -124 248 248" role="slider" aria-label="Direction of north on the plan" aria-valuemin={0} aria-valuemax={359} aria-valuenow={n} tabIndex={0}
      onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); setNorth(n + d * (e.shiftKey ? 15 : 1)) } }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        const a = angle(e), off = ((a - n + 540) % 360) - 180
        drag.current = Math.abs(off) < 25 ? off : 0 // grabbed by the N: it follows the finger; anywhere else: N jumps there
        setNorth(a - drag.current)
      }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) { let a = angle(e) - drag.current; const q = Math.round(a / 45) * 45; if (Math.abs(a - q) < 3) a = q; setNorth(a) } }}>
      <circle r={R} className="ring" />
      {plan.map((p) => <path key={p.id} d={p.d} className={p.loggia ? 'room loggia' : 'room'} />)}
      <g transform={`rotate(${n})`}>
        {Array.from({ length: 24 }, (_, i) => <line key={i} x1={0} x2={0} y1={-R} y2={i % 6 ? -R + 5 : -R + 11} transform={`rotate(${i * 15})`} className="tick" />)}
        {['E', 'S', 'W'].map((t, i) => { const a = ((i + 1) * Math.PI) / 2, x = Math.sin(a) * 82, y = -Math.cos(a) * 82; return <text key={t} transform={`translate(${x} ${y}) rotate(${-n})`} className="dir">{t}</text> })}
        <path d={`M0 ${-R - 19}L-13 ${-R + 8}L0 ${-R + 1}L13 ${-R + 8}Z`} className="n" />
        <text transform={`translate(0 -80) rotate(${-n})`} className="dir big">N</text>
      </g>
      {sun.alt > -0.8 && <g><line x1={0} y1={0} x2={Math.sin(sa) * R} y2={-Math.cos(sa) * R} className="ray" /><circle cx={Math.sin(sa) * R} cy={-Math.cos(sa) * R} r={8} className="sun" /></g>}
    </svg>
    <div className="seg four" role="group" aria-label="North is at">
      {[['↑', 0, 'the top'], ['→', 90, 'the right'], ['↓', 180, 'the bottom'], ['←', 270, 'the left']].map(([t, d, w]) => <button key={d} className={north === d ? 'on' : ''} onClick={() => setNorth(d as number)} title={'North is at ' + w + ' of the plan'}>N {t}</button>)}
    </div>
    <small className="muted">{arrow ? 'North is up on the plan' : `North is ${Math.round(n)}° clockwise from the top of the plan`}</small>
  </>)
}

/** Custom place: coordinates and time zone. */
function PlacePicker() {
  const place = useUI((s) => s.sunPlace), setSun = useUI((s) => s.setSun), own = !PLACES.some((p) => p.id === place.id)
  const put = (p: Partial<Place>) => setSun({ sunPlace: { ...place, id: 'own', label: 'My place', utc: place.utc ?? 2, ...p } })
  const num = (v: string, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number(v) || 0))
  return (<>
    <label className="row">Place
      <select value={own ? 'own' : place.id} onChange={(e) => (e.target.value === 'own' ? put({}) : setSun({ sunPlace: PLACES.find((p) => p.id === e.target.value)! }))}>
        {PLACES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}<option value="own">Other place…</option>
      </select>
    </label>
    {own && <div className="sun-own">
      <label>Latitude<input type="number" step="0.1" value={place.lat} onChange={(e) => put({ lat: num(e.target.value, -89, 89) })} /></label>
      <label>Longitude<input type="number" step="0.1" value={place.lon} onChange={(e) => put({ lon: num(e.target.value, -180, 180) })} /></label>
      <label>UTC +<input type="number" step="0.5" value={place.utc ?? 2} onChange={(e) => put({ utc: num(e.target.value, -12, 14) })} /></label>
    </div>}
  </>)
}

const nice = (day: string) => { const [mo, d] = day.split('-').map(Number); return new Date(2000, mo - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) }
const hm = (h: number) => (h < 0.1 ? '' : (Math.floor(h) ? Math.floor(h) + ' h ' : '') + (Math.round((h % 1) * 60) ? Math.round((h % 1) * 60) + ' min' : ''))
const today = () => { const d = new Date(); return String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

/** When direct sun reaches each room on the chosen day. */
function RoomHours() {
  const place = useUI((s) => s.sunPlace), day = useUI((s) => s.sunDay), hour = useUI((s) => s.sunHour), setSun = useUI((s) => s.setSun)
  const north = useStore((s) => s.north) ?? 0, nodes = useStore((s) => s.nodes), doorState = useStore((s) => s.doorState), openings = useStore((s) => s.openings), kinds = useStore((s) => s.roomKinds), flatId = useStore((s) => s.flatId)
  const walls = useAllWalls()
  const list = useMemo(() => {
    const sides = wallSides(walls, nodes), closed = (w: string, i: number) => (doorState[w + ':' + i]?.state ?? ((walls.find((q) => q.id === w)?.thick ?? 0) / PX_PER_M >= 0.21 ? 0 : 1)) === 0
    return sunnyHours({ rooms, walls, nodes, sides, closed }, place, day, north).map((r) => ({ ...r, look: facing(rooms.find((q) => q.id === r.id)!, walls, nodes, sides, north) }))
  }, [walls, nodes, doorState, openings, place, day, north, flatId]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="sun-rooms">
      {list.map((r) => {
        const lit = r.spans.some(([a, b]) => hour >= a && hour < b)
        return (
          <button key={r.id} className={'sun-room' + (lit ? ' lit' : '')} disabled={!r.spans.length} title={r.spans.length ? 'Show the sunniest moment' : ''}
            onClick={() => { const [a, b] = r.spans.reduce((x, y) => (y[1] - y[0] > x[1] - x[0] ? y : x)); setSun({ sunHour: (a + b) / 2, sunPlay: false }) }}>
            <span><b>{kinds[r.id] ? kindInfo(kinds[r.id]).label : r.name}</b>{r.look !== null && <em>windows {compass(r.look)}</em>}</span>
            <i>{r.spans.map(([a, b]) => <u key={a} style={{ left: (a / 24) * 100 + '%', width: ((b - a) / 24) * 100 + '%' }} />)}<s style={{ left: (hour / 24) * 100 + '%' }} /></i>
            <small>{r.spans.length ? r.spans.map(([a, b]) => clock(a) + '–' + clock(b)).join(', ') + ' · ' + hm(r.total) : 'no direct sun'}</small>
          </button>
        )
      })}
    </div>
  )
}

export function SunPanel() {
  const u = useUI(), north = useStore((s) => s.north), setNorth = useStore((s) => s.setNorth)
  const [open, setOpen] = useState(north === null)
  const info = useMemo(() => sunDay(u.sunPlace, u.sunDay), [u.sunPlace, u.sunDay])
  const days: [string, string][] = [[today(), 'Today'], ['03-20', '20 Mar'], ['06-21', '21 Jun'], ['09-22', '22 Sep'], ['12-21', '21 Dec']]
  return (<>
    <div className={'sel' + (north === null ? ' sun-first' : '')}>
      <button className="sun-step" onClick={() => setOpen(!open)} aria-expanded={open}><b>1 · Where is north?</b><span>{north === null ? 'not set' : compassHint(north)}</span><Icon n="down" size={15} /></button>
      {open && (<>
        <p className="hint">Turn the compass around your flat. North is usually marked on the building plan; or stand at a window and check the compass on your phone.</p>
        <NorthDial />
        <button className="btn primary" onClick={() => { if (north === null) setNorth(0); setOpen(false) }}>Done</button>
      </>)}
    </div>
    <div className="sel">
      <b>2 · Day and place</b>
      <div className="chips">{days.map(([d, l], i) => <button key={l} className={u.sunDay === d && days.findIndex((x) => x[0] === d) === i ? 'on' : ''} onClick={() => u.setSun({ sunDay: d })}>{l}</button>)}</div>
      <label className="row">Date
        <input type="date" value={new Date().getFullYear() + '-' + u.sunDay} onChange={(e) => e.target.value && u.setSun({ sunDay: e.target.value.slice(5) })} />
      </label>
      <PlacePicker />
      <small className="muted">{info.rise !== null && info.set !== null ? `Sunrise ${clock(info.rise)} · sunset ${clock(info.set)} · highest ${Math.round(info.top)}° at ${clock(info.noon)}` : info.top > 0 ? 'The sun does not set on this day' : 'The sun does not rise on this day'}</small>
    </div>
    <div className="sel">
      <b>Direct sun on {nice(u.sunDay)}</b>
      <RoomHours />
      <small className="muted">Without neighbouring houses, trees and curtains. Open inner doors let the sun through.</small>
    </div>
    <div className="sel">
      <b>View</b>
      <label className="slider">Ceiling visibility {Math.round(u.sunRoof * 100)}%
        <input type="range" min={0} max={60} step={5} value={Math.round(u.sunRoof * 100)} onChange={(e) => u.setSun({ sunRoof: +e.target.value / 100 })} />
      </label>
      <label className="check"><input type="checkbox" checked={u.env !== 'off'} onChange={(e) => u.setEnv(e.target.checked ? ENVS[1].id : 'off')} /> Street and sky around the flat</label>
      <small className="muted">The ceiling and lowered walls always keep the sun out. Lamps come on by themselves when it gets dark.</small>
    </div>
  </>)
}
const compassHint = (n: number) => (n === 0 ? 'up on the plan' : Math.round(n) + '°')

/** Time of day: a bar over the mode bar that stays while the sun simulation is on, also in Walk and 2D. */
export function SunBar() {
  const on = useUI((s) => s.sunOn), hour = useUI((s) => s.sunHour), day = useUI((s) => s.sunDay), place = useUI((s) => s.sunPlace), play = useUI((s) => s.sunPlay), setSun = useUI((s) => s.setSun)
  const toolsOpen = useUI((s) => s.toolsOpen), mode = useStore((s) => s.mode), north = useStore((s) => s.north), living = useLife((s) => s.on)
  const info = useMemo(() => sunDay(place, day), [place, day])
  useEffect(() => { // the whole day in half a minute
    if (!on || !play) return
    let raf = 0, last = performance.now()
    const tick = (t: number) => { const dt = Math.min(100, t - last); if (dt > 25) { last = t; const u = useUI.getState(); u.setSun({ sunHour: (u.sunHour + (dt / 30000) * 24) % 24 }) } raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [on, play])
  useEffect(() => { // Sun mode starts the simulation. It stays on in the view modes (Orbit, 2D, Walk, Fly) until it is closed, and pauses while something is edited
    const u = useUI.getState(), life = useLife.getState()
    if (mode === 'life' || life.on || life.held) return // the clock belongs to the Life mode
    if (mode !== 'sun' && EDIT_MODES.includes(mode)) { if (u.sunOn) u.setSun({ sunOn: false, sunPlay: false, sunHeld: true }) }
    else if (u.sunHeld) u.setSun({ sunOn: true, sunHeld: false })
    else if (mode === 'sun' && !u.sunOn) { u.setSun({ sunOn: true }); u.resetView() } // a fresh start steps back to show the sun and its path
  }, [mode])
  if (!on || living) return null
  const pos = sunPosition({ place, day, hour }), a = ((info.rise ?? 0) / 24) * 100, b = ((info.set ?? 24) / 24) * 100
  const track = info.rise === null && info.top < 0 ? '#26304a' : `linear-gradient(90deg,#26304a ${a - 5}%,#e08a5a ${a}%,#ffd98a ${a + 5}%,#fff0c4 ${(a + b) / 2}%,#ffd98a ${b - 5}%,#e08a5a ${b}%,#26304a ${b + 5}%)`
  return (
    <div className={'sunbar' + (toolsOpen ? ' shiftR' : '')} role="group" aria-label="Sun simulation">
      <button className="ibtn" onClick={() => setSun({ sunPlay: !play })} title={play ? 'Stop' : 'Play the day'} aria-label={play ? 'Stop' : 'Play the day'}><Icon n={play ? 'pause' : 'play'} size={18} /></button>
      <div className="sun-t"><b>{clock(hour)}</b><small>{pos.alt > 0 ? `${Math.round(pos.alt)}° high, ${LONG[compass(pos.az)]}` : 'sun is down'}</small></div>
      <div className="sun-track">
        <input type="range" min={0} max={24} step={1 / 12} value={hour} style={{ background: track }} aria-label="Time of day" aria-valuetext={clock(hour)} onChange={(e) => setSun({ sunHour: +e.target.value, sunPlay: false })} />
        <div className="sun-marks">{[0, 6, 12, 18, 24].map((h) => <span key={h}>{String(h).padStart(2, '0')}</span>)}</div>
      </div>
      {north === null && mode !== 'sun' && <button className="btn sm" onClick={() => useStore.getState().setMode('sun')}>Set north</button>}
      <button className="ibtn" onClick={() => { setSun({ sunOn: false, sunPlay: false }); if (mode === 'sun') useStore.getState().setMode('view') }} title="Close the sun simulation" aria-label="Close the sun simulation"><Icon n="x" size={18} /></button>
    </div>
  )
}
