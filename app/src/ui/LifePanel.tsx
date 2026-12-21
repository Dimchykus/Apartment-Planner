import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { useUI } from './uiStore'
import { Icon } from './Icon'
import { EDIT_MODES } from './Sidebar'
import { advice, dayName, JOBS, moodIcon, NEEDS, newResident, TRAITS, type Job, type Resident, type Trait } from '../lib/life'
import { begin, finish, home, order, restartLife, setHome, SPEEDS, theLife, useLife, visit, type LiveBeing } from '../lifeRun'
import { CATALOG } from '../catalog'

const at = (t: number) => String(Math.floor(t / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0')
const hours = (min: number) => (min < 60 ? Math.round(min) + ' min' : (min / 60).toFixed(1) + ' h')
const isPet = (r: Resident) => r.kind === 'cat' || r.kind === 'dog'

/** Clock and speed over the mode bar; it stays while people are at home, also in Orbit, 2D, Walk and Fly. It also starts and ends the simulation. */
export function LifeBar() {
  const on = useLife((s) => s.on), play = useLife((s) => s.play), speed = useLife((s) => s.speed), t = useLife((s) => Math.floor(s.t)), fast = useLife((s) => s.fast), out = useLife((s) => s.list.filter((b) => b.away).length), inside = useLife((s) => s.list.filter((b) => !b.away && !isPet(b.r)).length)
  const mode = useStore((s) => s.mode), toolsOpen = useUI((s) => s.toolsOpen)
  useEffect(() => {
    const l = useLife.getState()
    if (mode === 'life') begin()
    else if (mode === 'sun') { if (l.on || l.held) finish() } // the sun has a clock of its own
    else if (EDIT_MODES.includes(mode)) { if (l.on) finish(true) } // people step aside while something is edited
    else if (l.held) begin()
  }, [mode])
  if (!on) return null
  return (
    <div className={'sunbar life-bar' + (toolsOpen ? ' shiftR' : '')} role="group" aria-label="Life in the flat">
      <button className="ibtn" onClick={() => useLife.setState({ play: !play })} title={play ? 'Pause' : 'Go on'} aria-label={play ? 'Pause' : 'Go on'}><Icon n={play ? 'pause' : 'play'} size={18} /></button>
      <div className="sun-t"><b>{at(t)}</b><small>{dayName(t)} · {inside} at home{out ? `, ${out} out` : ''}</small></div>
      <div className="life-day" aria-hidden="true"><i style={{ left: ((t % 1440) / 1440) * 100 + '%' }} /></div>
      <div className="seg" role="group" aria-label="Speed">{SPEEDS.map((s) => <button key={s.v} className={speed === s.v ? 'on' : ''} aria-pressed={speed === s.v} title={s.title} onClick={() => useLife.setState({ speed: s.v, play: true })}>{s.label}</button>)}</div>
      {fast && <span className="life-fast" title="Everybody sleeps or is out">»</span>}
      <button className="ibtn" onClick={() => { finish(); if (mode === 'life') useStore.getState().setMode('view') }} title="Close the life simulation" aria-label="Close the life simulation"><Icon n="x" size={18} /></button>
    </div>
  )
}

function Person({ b }: { b: LiveBeing }) {
  const on = useLife((s) => s.sel === b.id), follow = useLife((s) => s.follow), r = b.r, animal = isPet(r)
  const patch = (p: Partial<Resident>) => setHome(home().map((q) => (q.id === r.id ? { ...q, ...p } : q)))
  return (
    <div className={'life-p' + (on ? ' on' : '') + (b.away ? ' away' : '')}>
      <button className="life-h" aria-expanded={on} onClick={() => useLife.setState({ sel: on ? null : b.id, menu: null })}>
        <i style={{ background: r.top }}>{r.kind === 'cat' ? '🐱' : r.kind === 'dog' ? '🐶' : r.name[0]}</i>
        <span><b>{r.name}{b.guest && <em>guest</em>}</b><small>{b.icon} {b.text}</small></span>
        {!animal && <strong title={'Mood ' + Math.round(b.mood) + '%'}>{moodIcon(b.mood)}</strong>}
      </button>
      {on && <div className="life-b">
        {!animal && <div className="life-needs">{NEEDS.map((n) => <div key={n.id} title={n.label}><span>{n.icon} {n.label}</span><i role="meter" aria-label={n.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(b.needs[n.id])}><u style={{ width: b.needs[n.id] + '%', background: b.needs[n.id] > 50 ? 'var(--ok)' : b.needs[n.id] > 25 ? '#e0a02a' : 'var(--danger)' }} /></i></div>)}</div>}
        <div className="wifi-row">
          <button className={'btn' + (follow ? ' on' : '')} aria-pressed={follow} onClick={() => useLife.setState({ follow: !follow })}><Icon n="target" size={15} /> Follow</button>
          {!animal && !b.away && <button className="btn" onClick={() => order('talk')}>💬 Chat</button>}
          {!animal && !b.away && r.kind === 'adult' && !b.guest && <button className="btn" onClick={() => order('clean')}>🧹 Clean</button>}
        </div>
        {!b.guest && <>
          <label className="row">Name<input key={r.id} type="text" maxLength={20} defaultValue={r.name} onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== r.name) patch({ name }) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
          {r.kind === 'adult' && <label className="row">Day<select value={r.job} onChange={(e) => patch({ job: e.target.value as Job })}>{(['office', 'remote', 'none'] as Job[]).map((j) => <option key={j} value={j}>{JOBS[j]}</option>)}</select></label>}
          {!animal && <label className="row">Character<select value={r.trait} onChange={(e) => patch({ trait: e.target.value as Trait })}>{(Object.keys(TRAITS) as Trait[]).map((k) => <option key={k} value={k}>{TRAITS[k]}</option>)}</select></label>}
          <label className="row">{animal ? 'Fur' : 'Clothes'}<input type="color" value={r.top} onChange={(e) => patch({ top: e.target.value })} /></label>
          <button className="btn" onClick={() => { useLife.setState({ sel: null }); setHome(home().filter((q) => q.id !== r.id)) }}><Icon n="trash" size={15} /> Moves out</button>
        </>}
      </div>}
    </div>
  )
}

/** How the flat copes with its residents. */
function Report() {
  useLife((s) => Math.floor(s.t / 10)) // a new look every ten minutes of their time
  const s = theLife(), furniture = useStore((q) => q.furniture)
  if (!s) return null
  const list = s.w.rooms.map((r) => ({ r, v: s.stats.rooms[r.id] ?? 0 })).sort((a, b) => b.v - a.v), max = Math.max(1, ...list.map((q) => q.v)), days = (s.t - 400) / 1440
  const idle = days < 1 ? [] : [...new Set(s.w.spots.map((q) => q.item).filter((id): id is string => !!id && !s.stats.used[id]))].map((id) => furniture.find((f) => f.id === id)).filter((f) => f && !['petBed', 'catTree', 'rug'].includes(f.type)).map((f) => CATALOG[f!.type].label)
  return (<>
    <ul className="life-advice">{advice(s).map((q) => <li key={q.text} className={q.bad ? 'bad' : ''}><i>{q.icon}</i>{q.text}</li>)}
      {idle.length > 0 && <li><i>🕸️</i>Not used so far: {[...new Set(idle)].join(', ')}</li>}</ul>
    <div className="life-rooms">{list.map(({ r, v }) => <div key={r.id}><span>{r.name}</span><i><u style={{ width: (v / max) * 100 + '%' }} /></i><small>{hours(v)}</small></div>)}</div>
    <small className="muted">Time that people spent awake in each room.</small>
  </>)
}

export function LifePanel() {
  const list = useLife((s) => s.list), log = useLife((s) => s.log), skip = useLife((s) => s.skip), labels = useLife((s) => s.labels), trail = useLife((s) => s.trail), on2d = useUI((s) => s.on2d), setOn2d = useUI((s) => s.setOn2d), [all, setAll] = useState(false)
  const add = (kind: Resident['kind']) => setHome([...home(), newResident(kind, home())]), people = list.filter((b) => !b.guest && !isPet(b.r)).length, pets = list.filter((b) => isPet(b.r)).length
  return (<>
    <div className="sel">
      <b>Residents</b>
      {list.map((b) => <Person key={b.id} b={b} />)}
      <div className="chips">
        <button disabled={people >= 6} onClick={() => add('adult')}>+ Adult</button><button disabled={people >= 6} onClick={() => add('child')}>+ Child</button>
        <button disabled={pets >= 3} onClick={() => add('cat')}>+ Cat</button><button disabled={pets >= 3} onClick={() => add('dog')}>+ Dog</button>
      </div>
      <small className="muted">They decide for themselves. To tell somebody what to do, choose them and click a piece of furniture.</small>
    </div>
    <div className="sel">
      <b>Something happens</b>
      <div className="wifi-row"><button className="btn" onClick={() => visit(1)}>🔔 A guest comes</button><button className="btn" onClick={() => visit(3, true)}>🎉 Party</button></div>
    </div>
    <div className="sel"><b>How the flat works for them</b><Report /></div>
    <div className="sel">
      <b>Diary</b>
      <ol className="life-log">{log.slice(0, all ? 80 : 8).map((l) => <li key={l.id}><time>{dayName(l.t)} {at(l.t)}</time><span>{l.icon} <b>{l.who}</b> {l.text}</span></li>)}</ol>
      {log.length > 8 && <button className="btn" onClick={() => setAll(!all)}>{all ? 'Show less' : 'Show more'}</button>}
    </div>
    <div className="sel">
      <b>View</b>
      <div className="seg" role="group" aria-label="View"><button className={!on2d ? 'on' : ''} onClick={() => setOn2d(false)}>3D</button><button className={on2d ? 'on' : ''} onClick={() => setOn2d(true)}>2D</button></div>
      <label className="check"><input type="checkbox" checked={labels} onChange={(e) => useLife.setState({ labels: e.target.checked })} /> What they are doing, over their heads</label>
      <label className="check"><input type="checkbox" checked={trail} onChange={(e) => useLife.setState({ trail: e.target.checked })} /> Ways they walk, on the floor</label>
      <label className="check"><input type="checkbox" checked={skip} onChange={(e) => useLife.setState({ skip: e.target.checked })} /> Run faster while everybody sleeps or is out</label>
      <button className="btn" onClick={restartLife}>Start again from Monday</button>
      <small className="muted">Date, place and north come from the Sun mode. The residents are kept in this browser and are never part of a published flat.</small>
    </div>
  </>)
}
