import { useStore } from '../store'
import { useUI, type NetView } from './uiStore'
import { useNets } from '../useNets'
import { Icon } from './Icon'
import { FLATS } from '../flats'
import { FloorHeatPanel } from './FloorHeatPanel'
import { allDevices, checkPanel, connectNeeds } from '../lib/panel'
import { COLORS, DEFAULT_INVERTER, SLOPE, metres, netsCsv, type NetPlan } from '../lib/nets'

const LAYERS: { id: keyof NetView; label: string; color: string }[] = [
  { id: 'power', label: 'Sockets', color: '#e8590c' }, { id: 'light', label: 'Lighting', color: '#f2b705' }, { id: 'earth', label: 'Earthing', color: COLORS.bond },
  { id: 'feed', label: 'Mains, inverter', color: COLORS.mains }, { id: 'water', label: 'Water', color: COLORS.cold }, { id: 'drain', label: 'Sewer', color: COLORS.drain }, { id: 'vent', label: 'Ventilation', color: COLORS.vent }, { id: 'heat', label: 'Floor heating', color: COLORS.heat },
]
export const issuesOf = (p: NetPlan) => checkPanel(p.panel, p.loads, p.inverter, [...new Set(p.unserved.map((q) => p.needs.find((n) => n.key === q.key)?.label ?? q.name))])

/** What hangs on no breaker. */
export const missing = (p: NetPlan) => p.needs.filter((n) => p.unserved.some((q) => q.key === n.key))

export function saveCsv(p: NetPlan) {
  const name = FLATS.find((f) => f.id === useStore.getState().flatId)?.name ?? 'flat', a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + netsCsv(p, name)], { type: 'text/csv' }))
  a.download = 'wires-and-pipes-' + name.replace(/[^\p{L}\p{N}]+/gu, '-') + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

/** The socket, switch or lamp that was clicked. */
function PointCard({ plan }: { plan: NetPlan }) {
  const id = useUI((s) => s.net.point), setNet = useUI((s) => s.setNet), nets = useStore((s) => s.nets), setNets = useStore((s) => s.setNets)
  const q = plan.points.find((p) => p.id === id)
  if (!q) return null
  const line = plan.lines.find((l) => l.points.includes(q)), way = plan.ways.get(q.id), from = way?.via ? plan.points.find((p) => p.id === way.via) : null, ceiling = q.kind === 'light', own = nets.add?.find((a) => a.id === q.id)
  const height = (cm: number) => { const y = Math.max(0.05, Math.min(2.6, cm / 100)); if (own) setNets({ add: nets.add!.map((a) => (a.id === q.id ? { ...a, y } : a)) }); else setNets({ move: { ...nets.move, [q.id]: { x: q.x, z: q.z, ...nets.move?.[q.id], y } } }) }
  const remove = () => { if (own) setNets({ add: nets.add!.filter((a) => a.id !== q.id) }); else setNets({ off: [...(nets.off ?? []), q.id] }); setNet({ point: null }) }
  return (
    <div className="sel net-point">
      <div className="lbl-row"><b>{q.name}</b><button className="ibtn" onClick={() => setNet({ point: null })} aria-label="Close"><Icon n="x" size={15} /></button></div>
      {own && <input value={own.name} aria-label="Name" onChange={(e) => setNets({ add: nets.add!.map((a) => (a.id === q.id ? { ...a, name: e.target.value } : a)) })} />}
      <small className="muted">{line ? `Line ${line.no}, ${line.size} mm²` : 'Not connected to a breaker'}{q.watts ? ` · about ${q.watts} W` : ''}</small>
      {way && <div className="net-way"><b>{way.len.toFixed(1)} m</b><span>of cable from here to the panel{from ? <small>through “{from.name}”</small> : <small>straight from the panel</small>}</span></div>}
      {q.kind === 'socket' && <>
        <div className="lbl-row"><span>Sockets side by side</span></div>
        <div className="seg" role="group" aria-label="Sockets side by side">{[1, 2, 3, 4, 5, 6].map((n) => <button key={n} className={(q.n ?? 1) === n ? 'on' : ''} aria-pressed={(q.n ?? 1) === n} onClick={() => setNets({ count: { ...nets.count, [q.id]: n } })}>{n}</button>)}</div>
      </>}
      {(q.kind === 'socket' || q.kind === 'outlet') && <label className="row">Circuit
        <select value={q.key} onChange={(e) => setNets(own ? { add: nets.add!.map((a) => (a.id === q.id ? { ...a, key: e.target.value } : a)) } : { assign: { ...nets.assign, [q.id]: e.target.value } })}>
          {plan.needs.filter((n) => !n.key.startsWith('light:')).map((n) => <option key={n.key} value={n.key}>{n.key.startsWith('sockets:') ? 'Sockets: ' : ''}{n.label}</option>)}
        </select>
      </label>}
      {!ceiling && <label className="row">Height, cm<input key={q.id + q.y} type="number" min={5} max={260} step={5} defaultValue={Math.round(q.y * 100)} onBlur={(e) => +e.target.value && Math.round(q.y * 100) !== +e.target.value && height(+e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></label>}
      <div className="row2">
        {!ceiling && <button className="btn" onClick={() => setNet({ place: { what: 'move', id: q.id } })}><Icon n="move" size={15} /> Move</button>}
        {(q.kind === 'socket' || q.kind === 'switch' || q.kind === 'fan') && <button className="btn" onClick={remove}><Icon n="trash" size={15} /> Remove</button>}
      </div>
    </div>
  )
}

/** Utilities has two sides: everything that is in the walls, and the editor of the floor heating. */
export function UtilitiesPanel() {
  const edit = useUI((s) => !!s.net.edit), setNet = useUI((s) => s.setNet), any = useStore((s) => !!s.nets.heat?.length)
  const heat = () => { if (!edit) setNet({ edit: any ? 'select' : 'rect', zone: null, point: null, line: null, place: null, heat: true }); if (!edit) useUI.getState().setOn2d(true) } // areas are easiest to draw on the plan
  return (<>
    <div className="seg" role="group" aria-label="Utilities"><button className={!edit ? 'on' : ''} aria-pressed={!edit} onClick={() => setNet({ edit: null, zone: null, place: null })}>Wires and pipes</button><button className={edit ? 'on' : ''} aria-pressed={edit} onClick={heat}>Floor heating</button></div>
    {edit ? <FloorHeatPanel /> : <NetsPanel />}
  </>)
}

function NetsPanel() {
  const plan = useNets(), view = useUI((s) => s.net), setNet = useUI((s) => s.setNet), setPage = useUI((s) => s.setPage)
  const nets = useStore((s) => s.nets), setNets = useStore((s) => s.setNets)
  const issues = issuesOf(plan), bad = issues.filter((i) => i.level === 'bad').length, changed = !!(nets.off?.length || nets.move || nets.add?.length || nets.assign || nets.count || nets.at || nets.risers)
  const toggle = (line: string) => setNet({ line: view.line === line ? null : line, point: null })
  const row = (id: string, color: string, name: string, sub: string, len: number, no?: number) => (
    <button key={id} className={'net-line' + (view.line === id ? ' on' : '')} onClick={() => toggle(id)} aria-pressed={view.line === id}>
      <i style={{ background: color }}>{no ?? ''}</i><span><b>{name}</b><small>{sub}</small></span><em>{metres(len)}</em>
    </button>
  )
  const sum = (line: string) => plan.runs.filter((r) => r.line === line).reduce((s, r) => s + r.len, 0)
  const where = { socket: 'the new socket', panel: 'the panel', inverter: 'the inverter', riser: 'the riser', move: 'it' }
  return (<>
    {view.place && <div className="sel net-place"><b>Click the floor next to a wall to put {where[view.place.what]} there</b><button className="btn" onClick={() => setNet({ place: null })}>Cancel (Esc)</button></div>}
    <div className="sel">
      <b>Electrical panel</b>
      <small className="muted">{allDevices(plan.panel).filter((d) => d.kind !== 'blank').length} devices in {plan.panel.rows.length} rows · {plan.lines.length} cables go out{plan.inverter ? ' · inverter ' + plan.inverter.kw + ' kW' : ''}</small>
      {bad > 0 && <small className="net-bad">{bad === 1 ? '1 thing to fix' : bad + ' things to fix'}</small>}
      {plan.unserved.length > 0 && <button className="btn wide" onClick={() => setNets({ panel: connectNeeds(plan.panel, missing(plan)) })}><Icon n="bolt" size={15} /> Connect: {[...new Set(plan.unserved.map((q) => plan.needs.find((n) => n.key === q.key)?.label ?? q.name))].join(', ')}</button>}
      <button className="btn primary wide" onClick={() => setPage('panel')}><Icon n="sliders" size={15} /> Open the panel</button>
      {plan.inverter
        ? <button className="btn wide" onClick={() => setNet({ place: { what: 'inverter' } })}><Icon n="battery" size={15} /> Move the inverter</button>
        : <button className="btn wide" onClick={() => setPage('panel')} title={`For example ${DEFAULT_INVERTER.kw} kW with a ${DEFAULT_INVERTER.kwh} kWh battery`}><Icon n="battery" size={15} /> Add an inverter…</button>}
      {plan.notes.filter((n) => n.about === 'panel').map((n) => <small key={n.text} className="net-note">{n.text}</small>)}
    </div>
    <PointCard plan={plan} />
    <div className="sel">
      <b>Show</b>
      <div className="chips">{LAYERS.map((l) => <button key={l.id} className={view[l.id] ? 'on' : ''} aria-pressed={!!view[l.id]} onClick={() => setNet({ [l.id]: !view[l.id] })}><i className="net-dot" style={{ background: l.color }} />{l.label}</button>)}</div>
      <label className="check"><input type="checkbox" checked={view.cores} onChange={(e) => setNet({ cores: e.target.checked })} /> Wires inside each cable: L brown, N blue, PE green</label>
      <label className="slider">Walls and furniture {Math.round(view.solid * 100)}%
        <input type="range" min={0} max={100} step={10} value={Math.round(view.solid * 100)} onChange={(e) => setNet({ solid: +e.target.value / 100 })} />
      </label>
    </div>
    <div className="sel">
      <div className="lbl-row"><b>Circuits</b>{view.line && <button className="btn sm" onClick={() => setNet({ line: null })}>Show all</button>}</div>
      <div className="net-lines">
        {plan.lines.map((l) => row(l.dev.id, l.color, l.dev.label, `${l.size} mm² · ${l.dev.curve ?? ''}${l.dev.amps} A${l.backup ? ' · on the inverter' : ''}`, l.len, l.no))}
        {row('mains', COLORS.mains, plan.panel.feeds[0]?.label ?? 'Mains', plan.panel.feeds[0] ? `${plan.panel.feeds[0].cores}×${plan.panel.feeds[0].mm2} mm²` : '', sum('mains'))}
        {plan.inverter && row('inv-out', COLORS.backup, 'Back from the inverter', plan.runs.find((r) => r.line === 'inv-out')?.size + ' mm²', sum('inv-out'))}
        {sum('bond') > 0 && row('bond', COLORS.bond, 'Earthing of metal parts', '1×6 mm², yellow-green', sum('bond'))}
      </div>
    </div>
    {plan.wet.length > 0 && <div className="sel">
      <b>Pipes</b>
      <div className="net-lines">
        {row('cold', COLORS.cold, 'Cold water', plan.wet.filter((q) => q.kind === 'cold').length + ' taps', sum('cold'))}
        {row('hot', COLORS.hot, 'Hot water', plan.wet.filter((q) => q.kind === 'hot').length + ' taps', sum('hot'))}
        {row('drain', COLORS.drain, 'Sewer', `Ø50, toilet Ø110 · falls ${SLOPE * 100} cm per metre to the riser`, sum('drain'))}
      </div>
      <div className="seg"><button className={nets.pipes !== 'tee' ? 'on' : ''} onClick={() => setNets({ pipes: 'manifold' })} title="Every tap has a pipe of its own from the riser: no joints in the walls">Manifold</button><button className={nets.pipes === 'tee' ? 'on' : ''} onClick={() => setNets({ pipes: 'tee' })} title="One pipe with branches: less pipe">With tees</button></div>
      <div className="row2">{plan.risers.map((r, i) => <button key={r.id} className="btn" onClick={() => setNet({ place: { what: 'riser', id: r.id } })}>Move riser{plan.risers.length > 1 ? ' ' + (i + 1) : ''}</button>)}<button className="btn" onClick={() => setNet({ place: { what: 'riser' } })}><Icon n="plus" size={14} /> Riser</button></div>
      <small className="muted">Risers are guessed next to the toilet and the kitchen. Put them where they really are.</small>
      {plan.notes.filter((n) => n.about === 'pipes').map((n) => <small key={n.text} className="net-note">{n.text}</small>)}
    </div>}
    <div className="sel">
      <b>To buy</b>
      <table className="tr-table net-buy"><tbody>
        {plan.cables.map((b) => <tr key={b.size + b.what}><td><i className="net-dot" style={{ background: b.what.startsWith('Copper') ? 'var(--muted)' : b.color }} /><b>{b.size}</b> {b.what}</td><td>{Math.ceil(b.len)} m</td></tr>)}
        {plan.pipes.map((b) => <tr key={b.size + b.what}><td><i className="net-dot" style={{ background: b.color }} /><b>{b.size}</b> {b.what}</td><td>{Math.ceil(b.len)} m</td></tr>)}
        {plan.heat.filter((h) => h.watts).map((h) => <tr key={h.zone.id}><td><i className="net-dot" style={{ background: COLORS.heat }} /><b>{h.watts} W</b> Heating mat, {h.name}, {h.area.toFixed(1)} m²</td><td>{h.starts.length}</td></tr>)}
        {plan.points.some((q) => q.kind === 'thermo') && <tr><td>Thermostats with a floor sensor</td><td>{plan.points.filter((q) => q.kind === 'thermo').length}</td></tr>}
        <tr><td>Sockets</td><td>{plan.points.reduce((s, q) => s + (q.kind === 'socket' ? q.n ?? 1 : 0), 0)}</td></tr>
        <tr><td>Switches</td><td>{plan.points.filter((q) => q.kind === 'switch').length}</td></tr>
        <tr><td>Boxes in the wall</td><td>{plan.points.reduce((s, q) => s + (q.kind === 'socket' ? q.n ?? 1 : q.kind === 'switch' || q.kind === 'thermo' ? 1 : 0), 0)}</td></tr>
      </tbody></table>
      <label className="slider">Reserve {nets.reserve ?? 10}%<input type="range" min={0} max={30} step={5} value={nets.reserve ?? 10} onChange={(e) => setNets({ reserve: +e.target.value })} /></label>
      <button className="btn wide" onClick={() => saveCsv(plan)}><Icon n="download" size={15} /> Save as a table (CSV)</button>
    </div>
    <div className="sel">
      <b>Change</b>
      <div className="lbl-row"><span>Cables to sockets go</span></div>
      <div className="seg"><button className={nets.run !== 'floor' ? 'on' : ''} onClick={() => setNets({ run: 'ceiling' })}>Along the ceiling</button><button className={nets.run === 'floor' ? 'on' : ''} onClick={() => setNets({ run: 'floor' })}>In the floor</button></div>
      <div className="row2">
        <button className="btn" onClick={() => setNet({ place: { what: 'socket' }, power: true })}><Icon n="plus" size={14} /> Socket</button>
        <button className="btn" onClick={() => setNet({ place: { what: 'panel' } })}><Icon n="move" size={15} /> Move panel</button>
      </div>
      {changed && <button className="btn wide" onClick={() => { setNets({ off: undefined, move: undefined, add: undefined, assign: undefined, count: undefined, at: undefined, risers: undefined }); setNet({ point: null }) }}>Automatic places again</button>}
      <small className="muted">A plan to discuss with an electrician and a plumber, not a certified project.</small>
    </div>
  </>)
}
