import { useEffect, useMemo, useRef } from 'react'
import { useStore } from '../store'
import { useUI } from './uiStore'
import { Icon } from './Icon'
import { useField, useRouter, useWifiScene } from '../useWifi'
import { byRoom, findBest, guessMaterial, levelOf, MATERIALS, rateRouter, roomAt, speed, WIDTHS, type Band, type Goal, type Material } from '../lib/wifi'
import { RAMP_FROM, RAMP_TO, rampAt, rampCss } from '../lib/wifiRamp'

const BANDS: { id: Band; label: string; text: string }[] = [{ id: '2.4', label: '2.4 GHz', text: 'slower, gets through walls better' }, { id: '5', label: '5 GHz', text: 'fast, walls weaken it more' }]
const even = (n: number, side: number) => Array.from({ length: n }, (_, i) => (n > 1 ? Math.round(-side + (2 * side * i) / (n - 1)) : 0))
const POSES: { id: string; label: string; title: string; of: (n: number) => number[] }[] = [
  { id: 'up', label: 'Upright', title: 'Strongest on the same floor, weak straight above and below', of: (n) => even(n, 0) },
  { id: 'fan', label: 'Fan', title: 'Spread a little to the sides', of: (n) => even(n, n > 2 ? 20 : 12) },
  { id: 'cross', label: 'Crossed', title: 'One upright, one lying, and so on: for devices held in any position', of: (n) => Array.from({ length: n }, (_, i) => (i % 2 ? 90 : 0)) },
  { id: 'flat', label: 'Lying', title: 'For floors above and below; weak to the sides of the router', of: (n) => Array.from({ length: n }, () => 90) },
]
const pos = (dbm: number) => Math.max(0, Math.min(100, ((dbm - RAMP_FROM) / (RAMP_TO - RAMP_FROM)) * 100))
const poseOf = (a: number[]) => POSES.find((p) => p.of(a.length).join() === a.join())?.id

/** The router from the front, with its antennas as they stand. */
function Front({ ants }: { ants: number[] }) {
  const n = ants.length, w = Math.max(70, 16 * n + 20)
  return (
    <svg viewBox="-110 -78 220 98" className="wifi-front" role="img" aria-label={n ? `Router with ${n} antennas at ${ants.join(', ')} degrees` : 'Router with antennas inside'}>
      {ants.map((a, i) => { const x = n > 1 ? -w / 2 + 12 + (i * (w - 24)) / (n - 1) : 0; return <line key={i} x1={x} y1={0} x2={x + 62 * Math.sin((a * Math.PI) / 180)} y2={-62 * Math.cos((a * Math.PI) / 180)} /> })}
      <rect x={-w / 2} y={-4} width={w} height={17} rx={5} /><circle cx={-8} cy={5} r={1.8} /><circle cx={0} cy={5} r={1.8} /><circle cx={8} cy={5} r={1.8} />
    </svg>
  )
}

export function WifiPanel() {
  const view = useUI((s) => s.wifi), set = useUI((s) => s.setWifiView), on2d = useUI((s) => s.on2d), setOn2d = useUI((s) => s.setOn2d)
  const wifi = useStore((s) => s.wifi), setWifi = useStore((s) => s.setWifi), scene = useWifiScene(), r = useRouter(), f = useField(view.band)
  const list = useMemo(() => byRoom(scene, f), [scene, f]), room = roomAt(scene, r.x, r.z, true)
  const score = useMemo(() => Math.round(rateRouter(scene, r, view.goal).score), [scene, r, view.goal])

  // the search runs in short pieces, so the waves keep moving; anything it depends on throws its result away
  const key = [scene, r.ants, r.power], job = useRef(0)
  const stale = view.best && (view.best.goal !== view.goal || view.best.key.some((v, i) => v !== key[i]))
  useEffect(() => { if (stale) set({ best: null }) }, [stale, set])
  useEffect(() => { job.current++; set({ busy: null }) }, [scene, r.ants, r.power, view.goal, set])
  useEffect(() => () => { job.current++; useUI.getState().setWifiView({ busy: null, place: false, best: null }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const search = () => {
    const id = ++job.current, it = findBest(scene, r, view.goal)
    set({ busy: 0, best: null, place: false })
    const go = () => {
      if (id !== job.current) return
      const t = performance.now()
      for (let q = it.next(); ; q = it.next()) {
        if (q.done) return set({ busy: null, best: { list: q.value, goal: view.goal, key } })
        if (performance.now() - t > 14) { set({ busy: q.value }); break }
      }
      setTimeout(go)
    }
    setTimeout(go)
  }

  const pose = poseOf(r.ants), nameOf = (id: string) => scene.rooms.find((q) => q.id === id)?.name ?? ''
  const guess = (inner: boolean) => { const s = scene.segs.filter((q) => (!!scene.sides[q.id]?.[0] && !!scene.sides[q.id]?.[1]) === inner).map((q) => guessMaterial(q.t)); return MATERIALS.find((q) => q.id === s.sort((a, b) => s.filter((x) => x === b).length - s.filter((x) => x === a).length)[0])?.label ?? '' }
  const material = (k: 'inner' | 'outer', label: string) => (
    <label className="row">{label}
      <select value={wifi[k] ?? ''} onChange={(e) => setWifi({ [k]: (e.target.value || undefined) as Material | undefined })}>
        <option value="">By thickness: {guess(k === 'inner').toLowerCase()}</option>
        {MATERIALS.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
      </select>
    </label>
  )
  return (<>
    {view.place && <div className="sel net-place"><b>Click the floor where the router should stand</b><button className="btn" onClick={() => set({ place: false })}>Cancel (Esc)</button></div>}
    <div className="sel">
      <div className="seg" role="group" aria-label="Band">{BANDS.map((b) => <button key={b.id} className={view.band === b.id ? 'on' : ''} aria-pressed={view.band === b.id} title={b.text} onClick={() => set({ band: b.id })}>{b.label}</button>)}</div>
      <div className="wifi-row">
        <div className="seg" role="group" aria-label="View"><button className={!on2d ? 'on' : ''} onClick={() => setOn2d(false)}>3D</button><button className={on2d ? 'on' : ''} onClick={() => setOn2d(true)}>2D</button></div>
        <button className={'btn' + (view.waves ? ' on' : '')} aria-pressed={view.waves} onClick={() => set({ waves: !view.waves })}><Icon n="wifi" size={15} /> Waves</button>
        <button className="btn" disabled={!view.waves} onClick={() => set({ play: !view.play })} title={view.play ? 'Stop the waves' : 'Let the waves move'} aria-label={view.play ? 'Stop the waves' : 'Let the waves move'}><Icon n={view.play ? 'pause' : 'play'} size={15} /></button>
      </div>
      <div className="wifi-legend" aria-label="Colours of the signal map"><i style={{ background: rampCss }} /><div>{[-85, -75, -67, -60, -50].map((d) => <span key={d} style={{ left: pos(d) + '%' }}>{d}</span>)}</div><p><span>no signal</span><span>excellent</span></p></div>
      <small className="muted">dBm, 1 m above the floor. Point at the floor to read the signal there.</small>
    </div>

    <div className="sel">
      <div className="lbl-row"><b>Best place</b><span className="wifi-score" title="100 = a strong signal in every corner">Now {score}/100</span></div>
      <div className="seg three" role="group" aria-label="Best place for">{([['both', 'Both bands'], ['2.4', '2.4'], ['5', '5 GHz']] as [Goal, string][]).map(([id, l]) => <button key={id} className={view.goal === id ? 'on' : ''} aria-pressed={view.goal === id} onClick={() => set({ goal: id })}>{l}</button>)}</div>
      <button className="btn primary wide" disabled={view.busy !== null} onClick={search}><Icon n="target" size={15} /> {view.busy !== null ? `Looking… ${Math.round(view.busy * 100)}%` : 'Find the best place'}</button>
      {view.best && !stale && (view.best.list.length ? <div className="net-lines">{view.best.list.map((b, i) => {
        const here = Math.hypot(b.x - r.x, b.z - r.z) < 0.15 && Math.abs(b.y - r.y) < 0.1
        return <button key={i} className={'net-line' + (here ? ' on' : '')} aria-pressed={here} onClick={() => setWifi({ x: b.x, z: b.z, y: b.y, rot: b.rot })}><i style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}>{i + 1}</i><span><b>{nameOf(b.room)}, {b.on}</b><small>{Math.round(b.y * 100)} cm high · weakest corner {Math.round(b.low)} dBm</small></span><em>{Math.round(b.score)}</em></button>
      })}</div> : <small className="net-note">No free wall or furniture to put a router on.</small>)}
      <small className="muted">Tries furniture and free walls in the dry rooms, with your antennas. Living rooms count more than the bathroom and the loggia.</small>
    </div>

    <div className="sel">
      <b>Signal in the rooms, {BANDS.find((b) => b.id === view.band)!.label}</b>
      <div className="wifi-rooms">{list.map((q) => (
        <div key={q.id}>
          <span><b>{q.name}</b><em>{levelOf(q.low).label}</em></span>
          <i><u style={{ left: Math.min(96, pos(q.low)) + '%', right: 100 - Math.max(4, pos(q.mean)) + '%', background: `linear-gradient(90deg, ${rampAt(q.low)}, ${rampAt(q.mean)})` }} /></i>
          <small>{Math.round(q.mean)} dBm, corners {Math.round(q.low)} · about {speed(q.mean, r, view.band)} Mbit/s</small>
        </div>
      ))}</div>
      <small className="muted">Speed inside the flat for a device with two antennas. Your internet plan may be slower.</small>
    </div>

    <div className="sel">
      <div className="lbl-row"><b>Router</b><small className="muted">{room ? room.name : 'outside the rooms'}</small></div>
      <div className="row2"><button className="btn" onClick={() => set({ place: true })}><Icon n="move" size={15} /> Put elsewhere</button>
        {wifi.x !== undefined && <button className="btn" onClick={() => setWifi({ x: undefined, z: undefined, y: undefined, rot: undefined })} title="Next to the internet socket">To the socket</button>}</div>
      <Front ants={r.ants} />
      <span className="wifi-l">Antennas outside</span>
      <div className="chips">{[0, 1, 2, 3, 4, 6, 8].map((n) => <button key={n} className={r.ants.length === n ? 'on' : ''} aria-pressed={r.ants.length === n} onClick={() => setWifi({ ants: (POSES.find((p) => p.id === pose) ?? POSES[1]).of(n) })}>{n || 'Built-in'}</button>)}</div>
      {r.ants.length > 0 && (<>
        <div className="chips">{POSES.map((p) => <button key={p.id} className={pose === p.id && (r.ants.length > 1 || p.id !== 'fan') ? 'on' : ''} title={p.title} onClick={() => setWifi({ ants: p.of(r.ants.length) })}>{p.label}</button>)}</div>
        <details className="wifi-each"><summary>Turn each antenna</summary>
          {r.ants.map((a, i) => <label key={i} className="slider">Antenna {i + 1}: {a === 0 ? 'upright' : Math.abs(a) + '° to the ' + (a > 0 ? 'right' : 'left')}<input type="range" min={-90} max={90} step={5} value={a} onChange={(e) => setWifi({ ants: r.ants.map((v, j) => (j === i ? +e.target.value : v)) })} /></label>)}
        </details>
      </>)}
      <label className="slider">Height {Math.round(r.y * 100)} cm<input type="range" min={5} max={260} step={5} value={Math.round(r.y * 100)} onChange={(e) => setWifi({ y: +e.target.value / 100 })} /></label>
      <label className="slider">Turned by {Math.round((((r.rot * 180) / Math.PI) % 360 + 360) % 360)}°<input type="range" min={0} max={355} step={5} value={Math.round((((r.rot * 180) / Math.PI) % 360 + 360) % 360)} onChange={(e) => setWifi({ rot: (+e.target.value * Math.PI) / 180 })} /></label>
      <label className="slider">Transmit power {r.power}%<input type="range" min={10} max={100} step={10} value={r.power} onChange={(e) => setWifi({ power: +e.target.value })} /></label>
      <label className="row">Channel width<select value={r.width[view.band]} onChange={(e) => setWifi({ width: { ...wifi.width, [view.band]: +e.target.value } })}>{WIDTHS[view.band].map((w) => <option key={w} value={w}>{w} MHz</option>)}</select></label>
    </div>

    <div className="sel">
      <b>Walls and things</b>
      {material('inner', 'Inner walls')}
      {material('outer', 'Outer walls')}
      <label className="check"><input type="checkbox" checked={!wifi.plainGlass} onChange={(e) => setWifi({ plainGlass: e.target.checked ? undefined : true })} /> Energy-saving windows (they stop most of the signal)</label>
      <label className="check"><input type="checkbox" checked={!wifi.noItems} onChange={(e) => setWifi({ noItems: e.target.checked ? undefined : true })} /> Count the fridge, washing machine, mirrors, closets</label>
      <label className="slider">Walls and furniture visible {Math.round(view.solid * 100)}%<input type="range" min={0} max={100} step={5} value={Math.round(view.solid * 100)} onChange={(e) => set({ solid: +e.target.value / 100 })} /></label>
      <small className="muted">Click a door to open or close it. This is an estimate from wall thickness, materials and angles; neighbours' networks are not in it. The waves are drawn 5 times longer than they are.</small>
    </div>
  </>)
}
