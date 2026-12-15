import { useRef, useState, type CSSProperties } from 'react'
import { useStore } from '../store'
import { useUI } from './uiStore'
import { useNets } from '../useNets'
import { Icon } from './Icon'
import { FLATS } from '../flats'
import { issuesOf, missing, saveCsv } from './UtilitiesPanel'
import { COLORS, DEFAULT_INVERTER, metres } from '../lib/nets'
import {
  DEVICES, SECTIONS, addDevice, allDevices, autonomy, batteryUnit, connectNeeds, inverterUnit, coresOf, devId, dropOf, inverterLine, isBreaker, modules, newDevice, patchDevice, placeDevice, removeDevice, rowUse, setBackup, setKeys, stepDevice,
  wiringOf, withInverter, withoutInverter, type DevKind, type Device, type Inverter, type Panel,
} from '../lib/panel'

const TONES = ['#7c5cff', '#0c8599', '#d6336c', '#e8590c', '#2b8a3e', '#364fc7'] // one per RCD: the strip over the breakers it protects
const ADD: DevKind[] = ['mcb', 'rcbo', 'rcd', 'switch', 'relay', 'spd', 'contactor', 'changeover', 'meter', 'blank']

/** The electrical panel on a page of its own: rows of devices, what comes in, what goes out, the inverter, and what is wrong. */
export function PanelPage() {
  const plan = useNets(), setPage = useUI((s) => s.setPage), setNet = useUI((s) => s.setNet)
  const nets = useStore((s) => s.nets), setNets = useStore((s) => s.setNets), flatId = useStore((s) => s.flatId)
  const undo = useStore((s) => s.undo), redo = useStore((s) => s.redo), canUndo = useStore((s) => s.past.length > 0), canRedo = useStore((s) => s.future.length > 0)
  const [sel, setSel] = useState<string | null>(null), [drop, setDrop] = useState<{ row: number; i: number } | null>(null), [adding, setAdding] = useState<number | null>(null)
  const drag = useRef<string | null>(null)
  const p = plan.panel, w = wiringOf(p), all = allDevices(p), dev = all.find((d) => d.id === sel) ?? null, inv = plan.inverter
  const put = (panel: Panel) => setNets({ panel })
  const issues = issuesOf(plan), rcds = all.filter((d) => d.kind === 'rcd'), tone = (d: Device | null) => (d ? TONES[rcds.indexOf(d) % TONES.length] : 'transparent')
  const lineOf = new Map(plan.lines.map((l) => [l.dev.id, l])), spare = all.filter((d) => isBreaker(d) && !d.keys?.length)
  const invOut = plan.runs.find((r) => r.line === 'inv-out'), feedsIn = p.feeds.reduce((s, f) => s + f.cores, 0) + (inv ? 2 : 0), wiresOut = plan.lines.reduce((s, l) => s + coresOf(l.dev), 0)
  const bond = plan.runs.filter((r) => r.line === 'bond').length > 0
  const setFeed = (id: string, q: Partial<Panel['feeds'][number]>) => put({ ...p, feeds: p.feeds.map((f) => (f.id === id ? { ...f, ...q } : f)) })
  const add = (kind: DevKind, row: number) => { const d = newDevice(kind); put(addDevice(p, d, row)); setSel(d.id); setAdding(null) }
  const setInverter = (q: Partial<Inverter>) => {
    const next = { ...DEFAULT_INVERTER, ...inv, ...q }, fed = nets.panel && allDevices(nets.panel).find((d) => d.keys?.includes('inverter'))
    setNets({ inverter: next, ...(nets.panel ? { panel: !inv ? withInverter(nets.panel, next) : fed && q.kw ? patchDevice(nets.panel, fed.id, inverterLine(next.kw)) : nets.panel } : {}) })
  }
  const dropAt = (row: number, i: number) => { const d = all.find((q) => q.id === drag.current); if (d) put(placeDevice(p, d, row, i)); drag.current = null; setDrop(null) }

  return (
    <div className="panel-page" role="dialog" aria-label="Electrical panel">
      <header className="pp-h">
        <button className="btn" onClick={() => setPage(null)}><Icon n="left" size={16} /> Back to the flat</button>
        <div className="pp-t"><h1>Electrical panel</h1><small>Flat {FLATS.find((f) => f.id === flatId)?.name} · {nets.panel ? 'your own panel' : 'made automatically from the rooms and furniture'}</small></div>
        <button className="ibtn" disabled={!canUndo} onClick={undo} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon n="undo" /></button>
        <button className="ibtn" disabled={!canRedo} onClick={redo} title="Redo (Ctrl+Y)" aria-label="Redo"><Icon n="redo" /></button>
        {nets.panel && <button className="btn" onClick={() => { setNets({ panel: undefined }); setSel(null) }} title="Forget the changes and build the panel from the flat again">Automatic again</button>}
        <button className="btn" onClick={() => saveCsv(plan)}><Icon n="download" size={15} /> Table</button>
      </header>
      <div className="pp-body">
        <main className="pp-main">
          <div className="pp-stats">
            <div><b>{p.feeds.length + (inv ? 1 : 0)}</b> {p.feeds.length + (inv ? 1 : 0) === 1 ? 'cable' : 'cables'} in<small>{feedsIn} wires</small></div>
            <div><b>{plan.lines.length}</b> cables out<small>{wiresOut} wires{bond ? ' + earthing' : ''}</small></div>
            <div><b>{p.rows.reduce((s, r) => s + rowUse(r), 0)}</b> of {p.rows.length * p.slots} modules used<small>{p.rows.length} rows</small></div>
            <div className="seg pp-split" role="group" aria-label="Breakers">
              {([['use', 'By purpose', 'Lighting, sockets and every big appliance on their own breakers'], ['room', 'One per room', 'One breaker switches a whole room off; only the hob, the oven and the water heater stay separate']] as const).map(([id, t, hint]) => (
                <button key={id} title={hint} className={(nets.split ?? 'use') === id ? 'on' : ''} onClick={() => { if (!nets.panel || confirm('Build the panel again from the flat? Your own changes to it will be replaced (Undo brings them back).')) { setNets({ split: id, panel: undefined }); setSel(null) } }}>{t}</button>
              ))}
            </div>
            <label>Places in a row<select value={p.slots} onChange={(e) => put({ ...p, slots: +e.target.value })}>{[8, 12, 14, 18, 24].map((n) => <option key={n}>{n}</option>)}</select></label>
          </div>

          <div className="pp-scroll"><div className="pp-box" style={{ '--slots': p.slots } as CSSProperties}>
            <div className="pp-in">
              {p.feeds.map((f, i) => <span key={f.id} style={{ '--c': i ? '#64748b' : COLORS.mains } as CSSProperties}>{f.label} <b>{f.cores}×{f.mm2}</b></span>)}
              {inv && <span style={{ '--c': COLORS.backup } as CSSProperties}>From the inverter <b>{invOut?.size}</b></span>}
            </div>
            {p.rows.map((r, row) => (
              <section key={row} className={'pp-row' + (rowUse(r) > p.slots ? ' over' : '')}
                onDragOver={(e) => { if (drag.current) { e.preventDefault(); if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('pp-rail')) setDrop({ row, i: r.length }) } }} onDrop={(e) => { e.preventDefault(); dropAt(row, drop?.row === row ? drop.i : r.length) }}>
                <div className="pp-rowh"><b>Row {row + 1}</b><small>{rowUse(r)} / {p.slots}</small>
                  <button className="btn sm" onClick={() => setAdding(adding === row ? null : row)} aria-expanded={adding === row}><Icon n="plus" size={13} /> Device</button>
                  {!r.length && p.rows.length > 1 && <button className="btn sm" onClick={() => put({ ...p, rows: p.rows.filter((_, k) => k !== row) })}>Remove row</button>}
                </div>
                {adding === row && <div className="pp-add">{ADD.map((k) => <button key={k} onClick={() => add(k, row)}><b>{DEVICES[k].label}</b><small>{DEVICES[k].hint}</small></button>)}</div>}
                <div className="pp-rail">
                  {r.map((d, i) => {
                    const q = w.get(d.id)!, l = lineOf.get(d.id), br = isBreaker(d), issue = issues.find((x) => x.dev === d.id && x.level === 'bad'), c = l?.color
                    return (
                      <button key={d.id} draggable className={`pp-dev k-${d.kind}${sel === d.id ? ' on' : ''}${q.backup ? ' inv' : ''}${issue ? ' bad' : ''}${drop?.row === row && drop.i === i ? ' before' : ''}${drop?.row === row && drop.i === i + 1 && i === r.length - 1 ? ' after' : ''}`}
                        style={{ '--m': modules(d), '--c': c ?? 'var(--line)', '--rcd': d.kind === 'rcd' ? tone(d) : tone(q.rcd) } as CSSProperties}
                        title={issue?.text ?? d.label} aria-pressed={sel === d.id} onClick={() => setSel(sel === d.id ? null : d.id)}
                        onDragStart={(e) => { drag.current = d.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', d.id) }} onDragEnd={() => { drag.current = null; setDrop(null) }}
                        onDragOver={(e) => { if (!drag.current) return; e.preventDefault(); e.stopPropagation(); const b = e.currentTarget.getBoundingClientRect(), to = i + (e.clientX > b.left + b.width / 2 ? 1 : 0); if (drop?.row !== row || drop.i !== to) setDrop({ row, i: to }) }}>
                        <span className="pp-body1">
                          {d.kind !== 'blank' && <><em>{q.no}</em><strong>{br ? `${d.curve}${d.amps}` : d.amps + ' A'}</strong><i className="pp-lever" /><small>{br ? (d.kind === 'rcbo' ? `${d.ma} mA` : d.poles + 'P') : DEVICES[d.kind].short + (d.kind === 'rcd' ? ` ${d.ma} mA` : '')}</small></>}
                        </span>
                        <span className="pp-name">{d.label}</span>
                        {d.kind === 'changeover' && inv && <span className="pp-tail" style={{ '--c': COLORS.backup } as CSSProperties}>from the<br />inverter {invOut?.size}</span>}
                        {br && <span className="pp-tail">{l ? <>{l.size}<br />{metres(l.len)}</> : 'spare'}</span>}
                      </button>
                    )
                  })}
                  {!r.length && <p className="hint">Empty row. Drag a device here or press “Device”.</p>}
                </div>
              </section>
            ))}
            <button className="btn pp-newrow" onClick={() => put({ ...p, rows: [...p.rows, []] })}><Icon n="plus" size={14} /> Add a row</button>
            <div className="pp-bars">
              <div className="n"><b>N</b><span>neutral · {plan.lines.length + p.feeds.length} wires{rcds.length > 1 ? `, a separate bar for each of the ${rcds.length} RCDs` : ''}</span></div>
              <div className="pe"><b>PE</b><span>earth · {plan.lines.length + p.feeds.length + (bond ? 1 : 0)} wires{bond ? ', one of them to the metal parts of the bathroom and kitchen' : ''}</span></div>
            </div>
          </div></div>
          <p className="hint">Drag devices to change their order. An RCD protects the breakers that stand after it (the coloured strip), up to the next RCD. Everything after the grid / inverter switch lives on the inverter.</p>

          <section className="pp-card">
            <h2>Cables in</h2>
            <table className="pp-table"><thead><tr><th>From</th><th>Wires</th><th>mm²</th><th /></tr></thead><tbody>
              {p.feeds.map((f, i) => <tr key={f.id}>
                <td><input value={f.label} aria-label="Name" onChange={(e) => setFeed(f.id, { label: e.target.value })} /></td>
                <td><select value={f.cores} aria-label="Wires" onChange={(e) => setFeed(f.id, { cores: +e.target.value })}>{[2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></td>
                <td><select value={f.mm2} aria-label="Cross-section" onChange={(e) => setFeed(f.id, { mm2: +e.target.value })}>{SECTIONS.map((n) => <option key={n}>{n}</option>)}</select></td>
                <td>{i > 0 && <button className="ibtn" onClick={() => put({ ...p, feeds: p.feeds.filter((q) => q !== f) })} aria-label="Remove this cable"><Icon n="trash" size={15} /></button>}</td>
              </tr>)}
              {inv && <tr><td>Back from the inverter (L, N)</td><td>2</td><td>{inverterLine(inv.kw).mm2}</td><td /></tr>}
            </tbody></table>
            <button className="btn" onClick={() => put({ ...p, feeds: [...p.feeds, { id: devId(), label: 'Another cable', cores: 3, mm2: 6 }] })}><Icon n="plus" size={14} /> Cable in</button>
          </section>

          <section className="pp-card">
            <h2>Cables out</h2>
            <div className="pp-scroll"><table className="pp-table"><thead><tr><th>No</th><th>Goes to</th><th>Breaker</th><th>Cable, mm²</th><th>Length</th><th>Points</th><th>Load</th><th title="Voltage lost on the way to the farthest point">Loss</th>{inv && <th>Source</th>}</tr></thead><tbody>
              {plan.lines.map((l) => <tr key={l.dev.id} className={sel === l.dev.id ? 'on' : ''} onClick={() => setSel(l.dev.id)}>
                <td><i className="net-no" style={{ background: l.color }}>{l.no}</i></td><td>{l.dev.label}</td><td>{l.dev.curve}{l.dev.amps} A</td><td>{l.size}</td><td>{metres(l.len)}</td><td>{l.load.points}</td><td>{(l.load.watts / 1000).toFixed(1)} kW</td><td>{dropOf(l.load, l.dev.mm2 ?? 2.5).toFixed(1)}%</td>{inv && <td>{l.backup ? 'inverter' : 'grid'}</td>}
              </tr>)}
            </tbody></table></div>
            {spare.length > 0 && <small className="muted">{spare.length} spare {spare.length === 1 ? 'breaker' : 'breakers'} without a cable.</small>}
          </section>
        </main>

        <aside className="pp-side">
          {dev ? <DeviceCard key={dev.id} d={dev} put={put} close={() => setSel(null)} show={() => { setNet({ line: dev.id, point: null }); useStore.getState().setMode('utilities'); setPage(null) }} /> : <section className="pp-card"><h2>Device</h2><p className="hint">Click a device in the panel to change it.</p></section>}
          <section className="pp-card">
            <h2>Checks</h2>
            {issues.length ? <ul className="pp-issues">{issues.map((x) => <li key={x.text} className={x.level}>{x.dev ? <button onClick={() => setSel(x.dev!)}>{x.text}</button> : x.text}</li>)}</ul> : <p className="pp-ok"><Icon n="check" size={16} /> Breakers match their cables and every circuit that needs an RCD has one.</p>}
            {plan.unserved.length > 0 && <button className="btn primary" onClick={() => put(connectNeeds(p, missing(plan)))}><Icon n="bolt" size={15} /> Connect what is missing</button>}
            <small className="muted">Rules of thumb for copper cables in walls, one phase. Have an electrician confirm the panel before buying it.</small>
          </section>
          <section className="pp-card">
            <h2><Icon n="battery" size={17} /> Inverter with a battery</h2>
            {!inv ? <>
              <p className="hint">Keeps lights, fridge, internet and room sockets alive when the power is out. A row for it is added to the panel.</p>
              <button className="btn primary wide" onClick={() => setInverter({})}><Icon n="plus" size={15} /> Add an inverter</button>
            </> : <>
              <label className="row">Inverter power<select value={inv.kw} onChange={(e) => setInverter({ kw: +e.target.value })}>{[2, 3, 3.6, 5, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n} kW</option>)}</select></label>
              <label className="row">One battery<select value={inv.kwh} onChange={(e) => setInverter({ kwh: +e.target.value })}>{[1.2, 2.4, 5.1, 10.2, 14.3, 16].map((n) => <option key={n} value={n}>{n} kWh</option>)}</select></label>
              <label className="row">Batteries<select value={inv.batteries} onChange={(e) => setInverter({ batteries: +e.target.value })}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select></label>
              <label className="slider">Average load in a blackout: {inv.avgW} W<input type="range" min={50} max={3000} step={50} value={inv.avgW} onChange={(e) => setInverter({ avgW: +e.target.value })} /></label>
              <p className="pp-hours"><b>{autonomy(inv) < 10 ? autonomy(inv).toFixed(1) : Math.round(autonomy(inv))} h</b> without the grid from {(inv.batteries * inv.kwh).toFixed(1)} kWh</p>
              <small className="muted">{[['Inverter', inverterUnit(inv)] as const, ['Battery', batteryUnit(inv)] as const].map(([t, u]) => `${t} ${[u.w, u.h, u.d].map((v) => Math.round(v * 1000)).join('×')} mm${u.model ? ` (${u.model})` : ', roughly'}`).join('. ')}. Width × height × depth.</small>
              <b className="pp-sub">On the inverter</b>
              {plan.lines.filter((l) => !l.dev.keys?.includes('inverter')).map((l) => <label key={l.dev.id} className="check"><input type="checkbox" checked={l.backup} disabled={!all.some((d) => d.kind === 'changeover')} onChange={(e) => put(setBackup(p, l.dev.id, e.target.checked))} /> {l.dev.label}</label>)}
              <button className="btn wide" onClick={() => setNets({ inverter: undefined, ...(nets.panel ? { panel: withoutInverter(nets.panel) } : {}) })}><Icon n="trash" size={15} /> Remove the inverter</button>
            </>}
          </section>
        </aside>
      </div>
    </div>
  )
}

/** Everything about one device. */
function DeviceCard({ d, put, close, show }: { d: Device; put: (p: Panel) => void; close: () => void; show: () => void }) {
  const plan = useNets(), p = plan.panel, w = wiringOf(p).get(d.id)!, def = DEVICES[d.kind], br = isBreaker(d), line = plan.lines.find((l) => l.dev.id === d.id)
  const set = (q: Partial<Device>) => put(patchDevice(p, d.id, q)), rcd = d.kind === 'rcbo' ? d : w.rcd
  const owner = (k: string) => allDevices(p).find((q) => q.id !== d.id && q.keys?.includes(k))
  return (
    <section className="pp-card pp-devcard">
      <div className="lbl-row"><h2>{def.label}{w.no ? ' ' + w.no : ''}</h2><button className="ibtn" onClick={close} aria-label="Close"><Icon n="x" size={16} /></button></div>
      <label className="row">Name<input value={d.label} onChange={(e) => set({ label: e.target.value })} /></label>
      {d.kind !== 'blank' && <label className="row">Rating<select value={d.amps} onChange={(e) => set({ amps: +e.target.value })}>{[...new Set([...def.amps, d.amps])].sort((a, b) => a - b).map((a) => <option key={a} value={a}>{a} A</option>)}</select></label>}
      {def.poles.length > 1 && <label className="row">{d.kind === 'blank' ? 'Modules' : 'Poles'}<select value={d.poles} onChange={(e) => set({ poles: +e.target.value as Device['poles'] })}>{def.poles.map((n) => <option key={n}>{n}</option>)}</select></label>}
      {br && <label className="row">Type<select value={d.curve} onChange={(e) => set({ curve: e.target.value as Device['curve'] })}><option value="B">B: lights, long lines</option><option value="C">C: sockets, appliances</option><option value="D">D: motors</option></select></label>}
      {d.ma !== undefined && <label className="row">Trips at<select value={d.ma} onChange={(e) => set({ ma: +e.target.value })}>{[10, 30, 100, 300].map((n) => <option key={n} value={n}>{n} mA</option>)}</select></label>}
      {br && <>
        <label className="row">Cable<select value={d.mm2} onChange={(e) => set({ mm2: +e.target.value })}>{SECTIONS.map((n) => <option key={n} value={n}>{coresOf(d)}×{n} mm²</option>)}</select></label>
        <small className="muted">{line ? `${metres(line.len)} of cable, ${line.load.points} points. ` : ''}{rcd ? `RCD: ${rcd.label}, ${rcd.ma} mA. ` : 'No RCD before it. '}{w.backup ? 'Lives on the inverter.' : ''}</small>
        <fieldset><legend>Feeds</legend>
          {plan.rooms.map((m) => { const ks = m.ids.map((id) => 'room:' + id), on = ks.every((k) => d.keys?.includes(k)); return <label key={ks[0]} className="check"><input type="checkbox" checked={on} onChange={(e) => put(setKeys(p, d.id, e.target.checked ? [...new Set([...(d.keys ?? []), ...ks])] : (d.keys ?? []).filter((k) => !ks.includes(k))))} /><span>Whole room: {m.label}</span></label> })}
          {plan.needs.map((n) => { const o = owner(n.key); return <label key={n.key} className="check"><input type="checkbox" checked={!!d.keys?.includes(n.key)} onChange={(e) => put(setKeys(p, d.id, e.target.checked ? [...(d.keys ?? []), n.key] : (d.keys ?? []).filter((k) => k !== n.key)))} /><span>{n.key.startsWith('light:') ? 'Lights: ' : n.key.startsWith('sockets:') ? 'Sockets: ' : ''}{n.label}{o && <small className="muted"> · now on {wiringOf(p).get(o.id)!.no}</small>}</span></label> })}
          {plan.inverter && <label className="check"><input type="checkbox" checked={!!d.keys?.includes('inverter')} onChange={(e) => put(setKeys(p, d.id, e.target.checked ? ['inverter'] : []))} /> Inverter</label>}
        </fieldset>
        {line && <button className="btn wide" onClick={show}><Icon n="bolt" size={15} /> Show this cable in the flat</button>}
      </>}
      <div className="row2">
        <button className="btn" onClick={() => put(stepDevice(p, d.id, -1))} aria-label="Move left"><Icon n="left" size={15} /> Left</button>
        <button className="btn" onClick={() => put(stepDevice(p, d.id, 1))} aria-label="Move right">Right <Icon n="right" size={15} /></button>
      </div>
      <button className="btn wide" onClick={() => { put(removeDevice(p, d.id)); close() }}><Icon n="trash" size={15} /> Remove from the panel</button>
    </section>
  )
}
