import { useStore } from '../store'
import { useUI } from './uiStore'
import { Icon } from './Icon'
import { jump, restart, useClimate, useClimateLive } from '../climateRun'
import { FLOWS, GLASS, SIZES, type Flow, type RoomClimate, TARGET, type AcUnit, type Glass, type Sky, type Blow, type Climate, type Fan, type Unit, type Warmer } from '../lib/climate'
import { HEAT_SPAN, heatAt, heatCss, heatFrom, heatPos } from '../lib/climateRamp'
import { clock as hhmm, compass, LONG } from '../lib/sun'

const clock = (s: number) => { const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min' }
const deg = (t: number) => t.toFixed(1) + '°'

/** How the temperature went in the room of the unit (strong line) and in the others (thin). */
function Course({ room, target }: { room: string | null; target: number }) {
  const { history, rooms, time } = useClimateLive()
  if (history.length < 2) return null
  const W = 280, H = 86, L = 26, B = 14, shown = rooms.map((r, i) => ({ ...r, i })).filter((r) => !r.open), all = history.flatMap((h) => shown.map((r) => h.v[r.i])).concat(target), lo = Math.floor(Math.min(...all)), hi = Math.ceil(Math.max(...all)), end = Math.max(600, time)
  const x = (t: number) => L + (t / end) * (W - L - 4), y = (v: number) => 4 + ((hi - v) / (hi - lo || 1)) * (H - B - 8), path = (i: number) => history.map((h, k) => (k ? 'L' : 'M') + x(h.t).toFixed(1) + ' ' + y(h.v[i]).toFixed(1)).join('')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="clim-course" role="img" aria-label={`Temperature over ${clock(time)}; target ${target} degrees`}>
      <line x1={L} x2={W - 4} y1={y(target)} y2={y(target)} className="goal" />
      {shown.filter((r) => r.id !== room).map((r) => <path key={r.id} d={path(r.i)} className="other"><title>{r.name}</title></path>)}
      {shown.filter((r) => r.id === room).map((r) => <path key={r.id} d={path(r.i)} className="main"><title>{r.name}</title></path>)}
      <text x={L - 4} y={y(hi) + 4} textAnchor="end">{hi}°</text><text x={L - 4} y={y(lo) + 2} textAnchor="end">{lo}°</text><text x={L} y={H - 2}>start</text><text x={W - 4} y={H - 2} textAnchor="end">{clock(end)}</text>
    </svg>
  )
}

function UnitCard({ u, n }: { u: Unit; n: number | null }) {
  const climate = useStore((s) => s.climate), setClimate = useStore((s) => s.setClimate), setView = useUI((s) => s.setClimateView), live = useClimateLive((s) => s.units.find((q) => q.id === u.id)), rooms = useClimateLive((s) => s.rooms), mode = climate.mode ?? 'cool'
  const set = (p: AcUnit) => setClimate({ units: { ...climate.units, [u.id]: { ...climate.units?.[u.id], ...p } } }), warm = (d: number) => set({ target: Math.max(TARGET.min, Math.min(TARGET.max, u.target + d)) })
  const now = rooms.find((r) => r.id === live?.room?.id)?.mean, power = live && live.watts > 120 ? (live.watts / 1000).toFixed(1) + ' kW' : 'resting'
  return (
    <div className="sel">
      <div className="lbl-row"><b>Air conditioner{n ? ' ' + n : ''}{live?.room ? ', ' + live.room.name : ''}</b><label className="check"><input type="checkbox" checked={!u.off} onChange={(e) => set({ off: e.target.checked ? undefined : true })} /> On</label></div>
      {live?.room === null && <small className="net-note">It hangs outside the rooms. Move it to a wall indoors.</small>}
      <div className={'clim-target' + (u.off ? ' off' : '')}>
        <button className="ibtn" aria-label="Cooler" disabled={u.off || u.target <= TARGET.min} onClick={() => warm(-1)}>−</button>
        <label><output>{u.target}°</output><small>wanted temperature</small><input type="range" min={TARGET.min} max={TARGET.max} step={0.5} value={u.target} disabled={u.off} aria-label="Wanted temperature" onChange={(e) => set({ target: +e.target.value })} /></label>
        <button className="ibtn" aria-label="Warmer" disabled={u.off || u.target >= TARGET.max} onClick={() => warm(1)}>+</button>
      </div>
      {now !== undefined && <p className="clim-now"><span>Now in the room <b>{deg(now)}</b></span><span>{u.off ? 'off' : (mode === 'cool' ? 'cooling ' : 'heating ') + power}</span></p>}
      {!u.off && now !== undefined && <small className="muted">{live?.reached !== undefined ? `Reached the wanted temperature at ${clock(live.reached)}.` : 'Has not reached the wanted temperature yet.'}</small>}
      <Course room={live?.room?.id ?? null} target={u.target} />
      {!u.off && <>
      <div className="lbl-row"><span>Fan</span></div>
      <div className="seg three" role="group" aria-label="Fan">{([['low', 'Quiet'], ['mid', 'Medium'], ['high', 'Strong']] as [Fan, string][]).map(([id, l]) => <button key={id} className={u.fan === id ? 'on' : ''} aria-pressed={u.fan === id} onClick={() => set({ fan: id })}>{l}</button>)}</div>
      <div className="lbl-row"><span>Blows (when you look at it)</span></div>
      <div className="seg four" role="group" aria-label="Direction">{([['left', 'Left'], ['straight', 'Straight'], ['right', 'Right'], ['swing', 'Swing']] as [Blow, string][]).map(([id, l]) => <button key={id} className={u.blow === id ? 'on' : ''} aria-pressed={u.blow === id} onClick={() => set({ blow: id })}>{l}</button>)}</div>
      <label className="row">Power<select value={u.kw} onChange={(e) => set({ kw: +e.target.value })}>{SIZES.map((s) => <option key={s.kw} value={s.kw}>{s.label}</option>)}</select></label>
      </>}
      <div className="row2"><button className="btn" onClick={() => setView({ place: u.id })}><Icon n="move" size={15} /> Move</button><button className="btn" onClick={() => useStore.setState((s) => ({ furniture: s.furniture.filter((f) => f.id !== u.id) }))}><Icon n="trash" size={15} /> Remove</button></div>
    </div>
  )
}

/** Radiators and warm floors follow the season again; their thermostats stay. */
const auto = (c: Climate): Climate => { const l = (q?: Record<string, Warmer>) => q && Object.fromEntries(Object.entries(q).map(([id, v]) => [id, { ...v, on: undefined }])); return { rads: l(c.rads), floors: l(c.floors) } }
/** The weather goes back to what is usual for the season. */
const USUAL = { out: undefined, start: undefined, sun: undefined, day: undefined, hour: undefined }
const watts = (w: number) => (w > 0 ? '+' : w < 0 ? '−' : '') + (Math.abs(w) < 950 ? Math.round(Math.abs(w) / 10) * 10 + ' W' : (Math.abs(w) / 1000).toFixed(1) + ' kW')

/** The weather: how warm it is outside and where the sun stands. The sun is the one of the Sun mode, with its town and its north. */
function Outside() {
  const { cond } = useClimate(), climate = useStore((s) => s.climate), setClimate = useStore((s) => s.setClimate), north = useStore((s) => s.north), live = useClimateLive(), place = useUI((s) => s.sunPlace), up = live.sun.alt > 0
  /** The slider shows the clock of the running flat, so moving it moves the start. */
  const turn = (h: number) => setClimate({ hour: Math.round((((h - live.time / 3600) % 24) + 24) % 24 * 1000) / 1000 })
  return (
    <div className="sel">
      <b>Outside</b>
      <label className="slider clim-out"><span>Street <output>{cond.out} °C</output></span><input type="range" min={-25} max={45} value={cond.out} aria-label="Street temperature" aria-valuetext={cond.out + ' °C'} onChange={(e) => setClimate({ out: +e.target.value })} /></label>
      <label className="slider clim-out"><span>Time of day <output>{hhmm(live.clock)}</output></span><input type="range" min={0} max={24} step={0.25} value={live.clock} aria-label="Time of day" aria-valuetext={hhmm(live.clock)} onChange={(e) => turn(+e.target.value)} /></label>
      <small className="muted">{!up ? 'The sun is down.' : `Sun in the ${LONG[compass(live.sun.az)]}, ${Math.round(live.sun.alt)}° high${cond.sun === 0 ? ', behind clouds' : ''}.`} {place.label}.</small>
      <div className="seg three" role="group" aria-label="Sky">{(['Overcast', 'Partly', 'Clear sky'] as const).map((l, i) => <button key={l} className={cond.sun === i ? 'on' : ''} aria-pressed={cond.sun === i} onClick={() => setClimate({ sun: i as Sky })}>{l}</button>)}</div>
      {north === null && <><small className="net-note">North is not set, so the sun may shine into the wrong windows.</small><button className="btn primary wide" onClick={() => useStore.getState().setMode('sun')}><Icon n="sun" size={15} /> Set north</button></>}
      <details className="wifi-each"><summary>Date, windows, town</summary><div className="clim-more">
      <label className="row">Date<input type="date" value={new Date().getFullYear() + '-' + cond.day} onChange={(e) => e.target.value && setClimate({ day: e.target.value.slice(5) })} /></label>
      <label className="row">Windows<select value={climate.glass ?? 'coated'} onChange={(e) => setClimate({ glass: e.target.value === 'coated' ? undefined : (e.target.value as Glass) })}>{(Object.keys(GLASS) as Glass[]).map((k) => <option key={k} value={k}>{GLASS[k].label}</option>)}</select></label>
      <div className="row2">
        <button className="btn" onClick={() => useStore.getState().setMode('sun')}><Icon n="sun" size={15} /> North, town</button>
        <button className="btn" onClick={() => { const u = useUI.getState(); setClimate({ day: u.sunDay, hour: u.sunHour }) }} title="Takes the day and the hour of the Sun mode">As in Sun mode</button>
      </div>
      {Object.keys(USUAL).some((k) => climate[k as 'out'] !== undefined) && <button className="btn wide" onClick={() => setClimate(USUAL)}>Usual weather for {cond.mode === 'cool' ? 'summer' : 'winter'}</button>}
      </div></details>
    </div>
  )
}

const FROM: Record<Flow, { label: string; cool: string; warm: string }> = {
  street: { label: 'Street, through glass, walls and gaps', cool: 'to the street', warm: 'from the street' }, window: { label: 'Open windows', cool: 'out of the window', warm: 'through the open window' },
  sun: { label: 'Sun', cool: '', warm: 'from the sun' }, people: { label: 'People and devices', cool: '', warm: 'from people and devices' }, ac: { label: 'Air conditioner', cool: 'taken by the air conditioner', warm: 'from the air conditioner' },
  radiator: { label: 'Radiators', cool: '', warm: 'from the radiator' }, walls: { label: 'Walls, floor, furniture', cool: 'into the colder walls and floor', warm: 'from the warmer walls and floor' }, rooms: { label: 'Rooms next to it', cool: 'to the rooms next to it', warm: 'from the rooms next to it' },
}
/** Is the room getting warmer, and why: the biggest flow says it in words, the rest is in the list. */
function HeatOf({ r }: { r: RoomClimate }) {
  const t = r.trend, up = t > 0, list = FLOWS.map((f) => [f, r.flows[f]] as const).filter(([, w]) => Math.abs(w) >= 8).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])), most = Math.max(1, ...list.map(([, w]) => Math.abs(w))), why = list.find(([, w]) => w > 0 === up)
  const pace = Math.abs(t) >= 6 ? (Math.abs(t) / 60).toFixed(1) + '° a minute' : Math.abs(t).toFixed(1) + '° an hour'
  if (!list.length) return null
  return (
    <details className="clim-heat-of">
      <summary>{Math.abs(t) < 0.15 ? 'Steady' : <>{up ? '↑ Warms' : '↓ Cools'} by {pace}{why && `, mostly ${up ? FROM[why[0]].warm : FROM[why[0]].cool}`}</>}</summary>
      <ul>{list.map(([f, w]) => <li key={f}><span>{FROM[f].label}</span><i><u className={w > 0 ? 'in' : 'out'} style={{ width: (Math.abs(w) / most) * 50 + '%' }} /></i><em>{watts(w)}</em></li>)}</ul>
      <small>{r.glass > 0.1 ? `Windows ${r.glass.toFixed(1)} m². ` : ''}Heat of the air in the room: plus warms it, minus cools it.</small>
    </details>
  )
}

/** Windows that open. */
function Windows() {
  const { grid, cond } = useClimate(), setDoor = useStore((s) => s.setDoor), doorState = useStore((s) => s.doorState), live = useClimateLive()
  const STATES = ['Closed', 'Tilted', 'Open'] as const, open = grid.panes.some((p) => p.state)
  const all = (state: 0 | 2) => useStore.setState({ doorState: { ...doorState, ...Object.fromEntries(grid.panes.map((p) => [p.key, { ...doorState[p.key], state }])) } })
  return (
    <div className="sel">
      <div className="lbl-row"><b>Windows</b>{Math.abs(live.air) > 20 && <small className="muted">air {watts(live.air)}</small>}</div>
      {grid.panes.map((p, i) => <div key={p.key + i}>
        <div className="lbl-row"><span>{grid.rooms[p.room].name}{grid.panes.filter((q) => q.room === p.room).length > 1 ? ' ' + (grid.panes.filter((q, k) => q.room === p.room && k <= i).length) : ''}, {(p.w * (p.y1 - p.y0)).toFixed(1)} m²{p.loggia ? ', to the loggia' : ''}</span></div>
        <div className="seg three" role="group" aria-label={'Window: ' + grid.rooms[p.room].name}>{STATES.map((l, k) => <button key={l} className={p.state === k ? 'on' : ''} aria-pressed={p.state === k} onClick={() => setDoor(p.key, { state: k as 0 | 1 | 2 })}>{l}</button>)}</div>
      </div>)}
      {!grid.panes.length && <small className="muted">This flat has no windows to the street.</small>}
      {grid.panes.length > 1 && <div className="row2"><button className="btn" disabled={!open} onClick={() => all(0)}>Close all</button><button className="btn" onClick={() => all(2)}>Open all</button></div>}
      <small className="muted">Click a window in the picture to open it.</small>
      {open && cond.units.some((u) => !u.off) && <small className="net-note">A window is open while the air conditioner works: it spends a lot and may not reach the wanted temperature.</small>}
    </div>
  )
}

/** Radiators and floor heating: on or off, and the temperature they keep. */
function Warmth() {
  const { cond } = useClimate(), climate = useStore((s) => s.climate), setClimate = useStore((s) => s.setClimate), set = useUI((s) => s.setClimateView), live = useClimateLive((s) => s.warmers)
  const row = (id: string, name: string, on: boolean, target: number, w: number, put: (p: Warmer) => void, more?: React.ReactNode) => (
    <div key={id} className="clim-warm">
      <div className="lbl-row"><label className="check"><input type="checkbox" checked={on} onChange={(e) => put({ on: e.target.checked })} /> {name}</label><small className="muted">{on ? (w < 20 ? 'resting' : watts(w).slice(1)) : 'off'}</small></div>
      <label className="slider">Keeps {target}°<input type="range" min={12} max={28} step={0.5} value={target} disabled={!on} aria-label={name + ': temperature'} onChange={(e) => put({ target: +e.target.value })} /></label>
      {more}
    </div>
  )
  return (<>
    <div className="sel">
      <b>Electric radiators</b>
      {cond.rads.map((r, i) => { const l = live.find((q) => q.id === r.id), put = (p: Warmer) => setClimate({ rads: { ...climate.rads, [r.id]: { ...climate.rads?.[r.id], ...p } } }), room = l?.room.name
        return row(r.id, (room ?? 'Outside the rooms') + (cond.rads.filter((q) => live.find((x) => x.id === q.id)?.room.id === l?.room.id).length > 1 ? ' ' + (i + 1) : ''), r.on, r.target, l?.watts ?? 0, put, <><small className="muted">{r.kw.toFixed(2)} kW at most.</small><div className="row2"><button className="btn sm" onClick={() => set({ place: r.id })}>Move</button><button className="btn sm" onClick={() => useStore.setState((s) => ({ furniture: s.furniture.filter((f) => f.id !== r.id) }))}>Remove</button></div></>) })}
      <button className="btn wide" onClick={() => set({ place: 'radiator' })}><Icon n="plus" size={15} /> Add a radiator</button>
    </div>
    <div className="sel">
      <b>Floor heating</b>
      {cond.floors.map((f) => row('floor:' + f.room, f.name, f.on, f.target, live.find((q) => q.id === 'floor:' + f.room)?.watts ?? 0, (p) => setClimate({ floors: { ...climate.floors, [f.room]: { ...climate.floors?.[f.room], ...p } } }), <small className="muted">{(f.watts / 1000).toFixed(2)} kW at most. Slow: it warms the floor first.</small>))}
      <button className="btn wide" onClick={() => { useStore.getState().setMode('utilities'); useUI.getState().setNet({ edit: cond.floors.length ? 'select' : 'rect', zone: null, point: null, line: null, place: null, heat: true }); useUI.getState().setOn2d(true) }}><Icon n="edit" size={15} /> {cond.floors.length ? 'Change the areas' : 'Draw where it is'}</button>
      <small className="muted">The areas are the ones of Utilities. Look at the height "Feet" to see the warm floor.</small>
    </div>
  </>)
}

export function ClimatePanel() {
  const { cond } = useClimate(), climate = useStore((s) => s.climate), setClimate = useStore((s) => s.setClimate), v = useUI((s) => s.climate), set = useUI((s) => s.setClimateView), on2d = useUI((s) => s.on2d), setOn2d = useUI((s) => s.setOn2d), live = useClimateLive()
  const add = <button className={'btn wide' + (cond.units.length ? '' : ' primary')} onClick={() => set({ place: 'new' })}><Icon n="plus" size={15} /> Add an air conditioner</button>
  return (<>
    {v.place && <div className="sel net-place"><b>Click the floor next to the wall it should hang on</b><button className="btn" onClick={() => set({ place: null })}>Cancel (Esc)</button></div>}
    <div className="sel">
      <div className="seg" role="group" aria-label="Mode"><button className={cond.mode === 'cool' ? 'on' : ''} aria-pressed={cond.mode === 'cool'} onClick={() => setClimate({ mode: undefined, ...USUAL, ...auto(climate) })}><Icon n="snow" size={15} /> Cooling</button><button className={cond.mode === 'heat' ? 'on' : ''} aria-pressed={cond.mode === 'heat'} onClick={() => setClimate({ mode: 'heat', ...USUAL, ...auto(climate) })}><Icon n="flame" size={15} /> Heating</button></div>
      <div className="clim-time">
        <button className="ibtn" onClick={() => set({ play: !v.play })} aria-label={v.play ? 'Stop the time' : 'Let the time run'} title={v.play ? 'Stop the time' : 'Let the time run'}><Icon n={v.play ? 'pause' : 'play'} size={17} /></button>
        <span><b>{clock(live.time)}</b><small>after switching on · {live.kwh.toFixed(2)} kWh</small></span>
        <button className="btn sm" onClick={restart}>Start again</button>
      </div>
      <div className="wifi-row">
        <div className="seg" role="group" aria-label="Speed of time">{[[60, '1 min/s'], [300, '5 min/s']].map(([s, l]) => <button key={s} className={v.speed === s ? 'on' : ''} aria-pressed={v.speed === s} onClick={() => set({ speed: s as number })}>{l}</button>)}</div>
        <button className="btn" disabled={live.busy} onClick={() => jump(30)}>{live.busy ? 'Working…' : '+30 min'}</button>
      </div>
    </div>
    <Outside />
    {cond.units.map((u, i) => <UnitCard key={u.id} u={u} n={cond.units.length > 1 ? i + 1 : null} />)}
    {!cond.units.length && <div className="sel"><b>No air conditioner yet</b><small className="muted">Put one on a wall and see how it cools or warms the flat.</small>{add}</div>}
    <Windows />
    <Warmth />

    <div className="sel">
      <b>Temperature in the rooms</b>
      <div className="wifi-rooms">{live.rooms.map((r) => (
        <div key={r.id}><span><b>{r.name}</b><em>{deg(r.mean)}</em></span>
          {r.open ? <small>open to the street</small> : <><i><u style={{ left: Math.min(96, heatPos(r.min, cond.mode) * 100) + '%', right: Math.min(96, 100 - heatPos(r.max, cond.mode) * 100) + '%', background: `linear-gradient(90deg, ${heatAt(r.min, cond.mode)}, ${heatAt(r.max, cond.mode)})` }} /></i><small>from {deg(r.min)} to {deg(r.max)}, walls {deg(r.walls)}</small><HeatOf r={r} /></>}
        </div>
      ))}</div>
      <div className="wifi-legend" aria-label="Colours of the temperature map"><i style={{ background: heatCss }} /><div>{[1, 5, 9, 13, 17].map((d) => d + heatFrom(cond.mode)).map((t) => <span key={t} style={{ left: ((t - heatFrom(cond.mode)) / HEAT_SPAN) * 100 + '%' }}>{t}°</span>)}</div></div>
      <small className="muted">The bigger the windows, the faster the weather and the sun change a room. Yellow stripes on the floor are sunlight. Point at the floor to read the temperature at that point. Doors open and close with a click.</small>
    </div>

    <div className="sel">
      <b>In the flat</b>
      <label className="slider">Flat at the start {cond.start} °C<input type="range" min={8} max={36} value={cond.start} onChange={(e) => setClimate({ start: +e.target.value })} /></label>
      <label className="slider">People at home: {cond.people}<input type="range" min={0} max={8} value={cond.people} onChange={(e) => setClimate({ people: +e.target.value })} /></label>
    </div>

    <div className="sel">
      <b>View</b>
      <div className="seg" role="group" aria-label="View"><button className={!on2d ? 'on' : ''} onClick={() => setOn2d(false)}>3D</button><button className={on2d ? 'on' : ''} onClick={() => setOn2d(true)}>2D</button></div>
      <div className="lbl-row"><span>Temperature at the height of</span></div>
      <div className="seg four" role="group" aria-label="Height">{([[0.1, 'Feet'], [1.1, 'Sitting'], [1.7, 'Head'], [2.5, 'Ceiling']] as const).map(([y, l]) => <button key={y} className={v.y === y ? 'on' : ''} aria-pressed={v.y === y} title={Math.round(y * 100) + ' cm'} onClick={() => set({ y })}>{l}</button>)}</div>
      <label className="check"><input type="checkbox" checked={v.flow} onChange={(e) => set({ flow: e.target.checked })} /> Moving air</label>
      <label className="check"><input type="checkbox" checked={v.numbers} onChange={(e) => set({ numbers: e.target.checked })} /> Temperatures on the floor</label>
      <label className="slider">Walls and furniture visible {Math.round(v.solid * 100)}%<input type="range" min={0} max={100} step={5} value={Math.round(v.solid * 100)} onChange={(e) => set({ solid: +e.target.value / 100 })} /></label>
      {cond.units.length > 0 && add}
      <small className="muted">An estimate: windows, the sun at its real place, street walls, fresh air, people, radiators, warm floors and the heat stored in the walls are counted; curtains and neighbouring houses are not. Walls without a window, the floor and the ceiling have neighbours behind them, who keep a usual {cond.next}°.</small>
    </div>
  </>)
}
