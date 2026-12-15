import { useStore } from '../store'
import { useUI, type HeatTool } from './uiStore'
import { useNets } from '../useNets'
import { Icon } from './Icon'
import { patchZone, removeZone, softFloor } from '../heatActions'
import { connectNeeds, isHeatKey, wiringOf } from '../lib/panel'
import { DENSITIES, DENSITY } from '../lib/floorHeat'
import { metres } from '../lib/nets'

const TOOLS: { id: HeatTool; label: string; hint: string }[] = [
  { id: 'select', label: 'Change', hint: 'Click an area, then drag it, its corners or its sides. Delete removes it.' },
  { id: 'rect', label: 'Rectangle', hint: 'Press on the floor and drag: that part of the room will be warm.' },
  { id: 'shape', label: 'Shape', hint: 'Click corner after corner. Click the first one again (or press Enter) to finish.' },
  { id: 'room', label: 'Room', hint: 'Click a room: all of its free floor will be warm.' },
]

/** Editor of the electric floor heating: the areas, their thermostats and the breakers they hang on. */
export function FloorHeatPanel() {
  const plan = useNets(), view = useUI((s) => s.net), setNet = useUI((s) => s.setNet), on2d = useUI((s) => s.on2d), setOn2d = useUI((s) => s.setOn2d), setPage = useUI((s) => s.setPage)
  const nets = useStore((s) => s.nets), setNets = useStore((s) => s.setNets)
  useStore((s) => s.roomStyle) // the advice below depends on the flooring
  const sel = plan.heat.find((h) => h.zone.id === view.zone), thermos = plan.points.filter((q) => q.kind === 'thermo'), total = plan.heat.reduce((s, h) => s + h.watts, 0), wiring = wiringOf(plan.panel)
  const loose = plan.needs.filter((n) => isHeatKey(n.key) && plan.unserved.some((q) => q.key === n.key)), hint = TOOLS.find((t) => t.id === view.edit)!.hint
  const height = (id: string, cm: number) => { const q = thermos.find((t) => t.id === id)!; setNets({ move: { ...nets.move, [id]: { x: q.x, z: q.z, ...nets.move?.[id], y: Math.max(0.3, Math.min(2, cm / 100)) } } }) }
  return (<>
    {view.place && <div className="sel net-place"><b>Click the floor next to a wall to put the thermostat there</b><button className="btn" onClick={() => setNet({ place: null })}>Cancel (Esc)</button></div>}
    <div className="sel">
      <div className="lbl-row"><b>Where the floor is warm</b><div className="seg heat-view"><button className={!on2d ? 'on' : ''} onClick={() => setOn2d(false)}>3D</button><button className={on2d ? 'on' : ''} onClick={() => setOn2d(true)}>2D</button></div></div>
      <div className="seg heat-tools" role="group" aria-label="Tool">{TOOLS.map((t) => <button key={t.id} className={view.edit === t.id ? 'on' : ''} aria-pressed={view.edit === t.id} onClick={() => setNet({ edit: t.id, place: null, ...(t.id === 'select' ? {} : { zone: null }) })}>{t.label}</button>)}</div>
      <small className="muted">{hint}</small>
      {plan.heat.length > 0 && <div className="net-lines">{plan.heat.map((h, i) => (
        <button key={h.zone.id} className={'net-line' + (sel === h ? ' on' : '')} aria-pressed={sel === h} onClick={() => setNet({ zone: sel === h ? null : h.zone.id, edit: 'select' })}>
          <i style={{ background: h.watts ? '#d9480f' : 'var(--muted)' }}>{i + 1}</i><span><b>{h.name}</b><small>{h.watts ? `${h.area.toFixed(1)} m² · ${h.zone.w ?? DENSITY} W/m²` : 'no free floor in it'}</small></span><em>{h.watts} W</em>
        </button>
      ))}</div>}
    </div>
    {sel && <div className="sel">
      <div className="lbl-row"><b>{sel.name}</b><button className="ibtn" onClick={() => setNet({ zone: null })} aria-label="Close"><Icon n="x" size={15} /></button></div>
      <div className="lbl-row"><span>Power, W per m²</span></div>
      <div className="seg heat-tools" role="group" aria-label="Power">{DENSITIES.map((w) => <button key={w} className={(sel.zone.w ?? DENSITY) === w ? 'on' : ''} aria-pressed={(sel.zone.w ?? DENSITY) === w} onClick={() => patchZone(sel.zone.id, { w })}>{w}</button>)}</div>
      <small className="muted">80 to 100 under wood and laminate, 130 to 150 under tiles, 180 to 200 on a loggia or as the only heating.</small>
      {softFloor(sel.room) && <small className="net-note">This floor is wood, laminate or carpet: set the thermostat to 27 °C at most{(sel.zone.w ?? DENSITY) > 100 ? ', and take 100 W/m² or less' : ''}. Check that the flooring allows heating.</small>}
      <label className="check"><input type="checkbox" checked={!sel.zone.under} onChange={(e) => patchZone(sel.zone.id, { under: e.target.checked ? undefined : true })} /> Go round furniture that stands flat on the floor</label>
      {sel.zone.under && <small className="net-note">Under a wardrobe or a bed without legs the heat cannot get out: the cable may burn through.</small>}
      {sel.watts > 0 && <small className="muted">{Math.round(sel.cable)} m of heating cable, loops {Math.round(sel.step * 100)} cm apart{sel.starts.length > 1 ? ` · ${sel.starts.length} separate mats` : ''} · blue dot = floor sensor</small>}
      <button className="btn wide" onClick={() => removeZone(sel.zone.id)}><Icon n="trash" size={15} /> Remove this area</button>
    </div>}
    {thermos.map((q) => {
      const line = plan.lines.find((l) => l.points.includes(q)), rcd = line && (line.dev.kind === 'rcbo' ? line.dev : wiring.get(line.dev.id)?.rcd)
      return (
        <div key={q.id} className="sel net-point">
          <div className="lbl-row"><b>Thermostat: {q.name.replace('Floor heating: ', '')}</b><small className="muted">{(q.watts / 1000).toFixed(2)} kW · {(q.watts / 230).toFixed(1)} A</small></div>
          <small className="muted">{line ? <>Switches this heating on and off. Breaker {line.no} in the panel, {line.dev.curve}{line.dev.amps} A, {rcd ? `RCD ${rcd.ma} mA` : 'no RCD'} · cable {line.size} mm², {metres(line.len)}</> : 'Not connected to the panel yet'}</small>
          <label className="row">Height, cm<input key={q.y} type="number" min={30} max={200} step={5} defaultValue={Math.round(q.y * 100)} onBlur={(e) => +e.target.value && Math.round(q.y * 100) !== +e.target.value && height(q.id, +e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></label>
          <div className="row2"><button className="btn" onClick={() => setNet({ place: { what: 'move', id: q.id }, edit: 'select' })}><Icon n="move" size={15} /> Move</button><button className="btn" onClick={() => setPage('panel')}><Icon n="sliders" size={15} /> Panel</button></div>
        </div>
      )
    })}
    {loose.length > 0 && <button className="btn primary wide" onClick={() => setNets({ panel: connectNeeds(plan.panel, loose) })}><Icon n="bolt" size={15} /> Connect to the panel</button>}
    {plan.notes.filter((n) => n.about === 'heat').map((n) => <small key={n.text} className="net-note">{n.text}</small>)}
    <div className="sel">
      {total > 0 && <div className="lbl-row"><b>All together</b><b>{(total / 1000).toFixed(2)} kW</b></div>}
      <small className="muted">Electric mats under the floor covering, 10 cm off the walls. Each room has one thermostat and a breaker of its own behind a 30 mA RCD. A plan to discuss with an electrician.</small>
    </div>
  </>)
}
