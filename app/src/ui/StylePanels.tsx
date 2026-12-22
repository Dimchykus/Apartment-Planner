import { useState } from 'react'
import { useStore } from '../store'
import { useUI } from './uiStore'
import { Icon } from './Icon'
import { rooms as planRooms, openingsOf, PX_PER_M, walls as baseWalls, doorSwing } from '../plan'
import { FLOORS, WALL_COLORS, WALL_FINISHES, defaultFloor, wallFinish, DEFAULT_WALL, type FloorId, type WallFinish } from '../materials'
import { OPENING_PRESETS } from '../openingTools'
import { doorKey } from '../wiring'
import { useLightOn } from '../Electrics'
import { kindInfo } from '../roomkinds'
import { defaultKind } from '../autofurnish'

const cm = (v: number) => Math.round(v * 100)

/** Three-position door switch. */
export function DoorSwitch({ value, onChange }: { value: 0 | 1 | 2; onChange: (v: 0 | 1 | 2) => void }) {
  return (
    <div className="seg three" role="group" aria-label="Door position">
      {(['Closed', 'Half open', 'Open'] as const).map((l, i) => (
        <button key={l} className={value === i ? 'on' : ''} onClick={() => onChange(i as 0 | 1 | 2)} aria-pressed={value === i}>{l}</button>
      ))}
    </div>
  )
}

/** Doors + lights controls that belong to the whole flat (used in the Scene card and the Doors & windows panel). */
export function DoorLightControls() {
  const s = useStore()
  const states = (() => { const out = new Set<number>(); for (const w of [...baseWalls, ...s.customWalls]) for (const o of openingsOf(w, s.nodes)) if (o.kind === 'door') out.add(s.doorState[doorKey(w.id, o.i ?? 0)]?.state ?? (w.thick / PX_PER_M >= 0.21 ? 0 : 1)); return out })()
  const all = (states.size === 1 ? [...states][0] : -1) as number
  const isOn = useLightOn(), kitchens = planRooms.filter((r) => s.lights.some((l) => l.room === r.id && (l.group === 'kitchen' || l.group === 'counter')))
  const ov = Object.values(s.lightOv)
  const lightMode = ov.length === 0 ? 'auto' : ov.every((v) => v) ? 'on' : ov.every((v) => !v) ? 'off' : 'mixed'
  return (<>
    <div className="lbl-row"><span>All doors</span></div>
    <div className="seg three">
      {(['Closed', 'Half open', 'Open'] as const).map((l, i) => <button key={l} className={all === i ? 'on' : ''} onClick={() => s.setAllDoors(i as 0 | 1 | 2)}>{l}</button>)}
    </div>
    <div className="lbl-row"><span>Lights</span></div>
    <div className="seg three">
      <button className={lightMode === 'auto' ? 'on' : ''} onClick={() => s.setLightsAll(undefined)} title="On at sunset and night, off in daylight">Auto</button>
      <button className={lightMode === 'on' ? 'on' : ''} onClick={() => s.setLightsAll(true)}>All on</button>
      <button className={lightMode === 'off' ? 'on' : ''} onClick={() => s.setLightsAll(false)}>All off</button>
    </div>
    {kitchens.map((r) => (
      <div key={r.id} className="chips">{(['kitchen', 'counter'] as const).filter((g) => s.lights.some((l) => l.room === r.id && l.group === g)).map((g) => (
        <button key={g} className={isOn(r.id, g) ? 'on' : ''} aria-pressed={isOn(r.id, g)} onClick={() => s.toggleLight(r.id, g)}>{g === 'counter' ? 'Worktop light' : 'Kitchen ceiling'}{kitchens.length > 1 ? ', ' + r.name : ''}</button>
      ))}</div>
    ))}
    <small className="muted">Click a switch or door in the 3D view (<kbd>E</kbd> when walking).</small>
  </>)
}

export function StylePanel() {
  const s = useStore()
  const [target, setTarget] = useState<string>(planRooms.find((r) => !r.skip)?.id ?? 'outside')
  const exterior = target === 'outside'
  const st = s.roomStyle[target] ?? {}
  const room = planRooms.find((r) => r.id === target)
  const curFloor = (st.floor ?? (room ? defaultFloor(room.floor) : 'parquet')) as FloorId
  const curFinish = wallFinish(st.finish), curWall = st.wall ?? (curFinish.tint === '#ffffff' ? curFinish.swatch : curFinish.tint)
  const apply = (p: { wall?: string; floor?: FloorId; finish?: WallFinish }) => (target === '*' ? s.styleAll(p) : s.setRoomStyle(target, p))
  return (<>
    <p className="hint">Pick a room, then a colour and a floor.</p>
    <div className="chips">
      {planRooms.filter((r) => !r.skip).map((r) => (
        <button key={r.id} className={target === r.id ? 'on' : ''} onClick={() => setTarget(r.id)}>
          <span className="sw" style={{ background: s.roomStyle[r.id]?.wall ?? (s.roomStyle[r.id]?.finish ? wallFinish(s.roomStyle[r.id]?.finish).swatch : DEFAULT_WALL), margin: '0 5px 0 0', width: 12, height: 12 }} />
          {s.roomKinds[r.id] ? kindInfo(s.roomKinds[r.id]).label : r.name.replace(/ \(.*\)/, '')}{defaultKind(r) === 'none' && !s.roomKinds[r.id] ? '' : ''}
        </button>
      ))}
      <button className={target === 'outside' ? 'on' : ''} onClick={() => setTarget('outside')}>Exterior walls</button>
      <button className={target === '*' ? 'on' : ''} onClick={() => setTarget('*')}>All rooms</button>
    </div>
    <div className="sel">
      <b>Wall covering</b>
      <div className="floors">
        {WALL_FINISHES.map((f) => (
          <button key={f.id} className={'floor' + (target !== '*' && curFinish.id === f.id ? ' on' : '')} onClick={() => apply({ finish: f.id, wall: undefined })} title={f.label}>
            <i style={{ background: f.swatch }} /><span>{f.label}</span>
          </button>
        ))}
      </div>
    </div>
    <div className="sel">
      <b>Wall colour</b>
      <div>
        {WALL_COLORS.map((c) => <span key={c} className={'sw' + (curWall === c ? ' pick' : '')} style={{ background: c }} onClick={() => apply({ wall: c })} title={c} />)}
        <input type="color" value={curWall} onChange={(e) => apply({ wall: e.target.value })} title="Any colour" />
      </div>
      {!exterior && target !== '*' && <button className="btn sm" onClick={() => { const next = { ...s.roomStyle[target] }; delete next.wall; s.setRoomStyle(target, { wall: undefined }); void next }}>Reset colour</button>}
    </div>
    {!exterior && (
      <div className="sel">
        <b>Floor</b>
        <div className="floors">
          {FLOORS.map((f) => (
            <button key={f.id} className={'floor' + (target !== '*' && curFloor === f.id ? ' on' : '')} onClick={() => apply({ floor: f.id })} title={f.label}>
              <i style={{ background: f.swatch }} /><span>{f.label}</span>
            </button>
          ))}
        </div>
        {target !== '*' && <button className="btn sm" onClick={() => s.styleAll({ floor: curFloor })}>Use this floor in every room</button>}
        {target !== '*' && <button className="btn sm" onClick={() => s.styleAll({ wall: curWall })}>Use this colour in every room</button>}
      </div>
    )}
    <div className="sel">
      <b>Latest look</b>
      <button className="btn primary wide" onClick={s.modernizeFlat} title="Saves a new layout with walnut kitchen, open-shelf vanity, brick loggia & railing, and warm walls — without deleting existing layouts">
        <Icon n="palette" size={15} /> Modernize flat (new layout)
      </button>
      <small className="muted">Keeps your current layouts untouched and creates a new upgraded layout.</small>
    </div>
  </>)
}

/** Editor card for the currently selected window or door (shared by Doors mode and Walls mode). */
export function SelectedOpeningCard() {
  const s = useStore()
  const sel = s.selOpening
  const w = sel ? [...baseWalls, ...s.customWalls].find((q) => q.id === sel.wall) : undefined
  const o = w && sel ? openingsOf(w, s.nodes).find((q) => q.i === sel.i) : undefined
  if (!o || !w || !sel) return null
  const A = s.nodes[w.a], B = s.nodes[w.b]
  const L = A && B ? Math.hypot(B[0] - A[0], B[1] - A[1]) : 0
  const key = doorKey(w.id, sel.i)
  const door = s.doorState[key]
  const dState = (door?.state ?? (w.thick / PX_PER_M >= 0.21 ? 0 : 1)) as 0 | 1 | 2
  return (
    <div className="sel">
      <b>{o.rail ? 'Open side with railing' : o.kind === 'door' ? (o.glass ? 'Glazed door' : 'Door') : o.sill < 0.3 && o.top - o.sill > 2 ? 'Full-height glazing' : 'Window'}</b>
      {o.kind === 'door' && <DoorSwitch value={dState} onChange={(v) => s.setDoor(key, { state: v })} />}
      {o.kind === 'door' && (
        <div className="row2">
          <button className="btn sm" onClick={() => s.setDoor(key, { hinge: (door?.hinge ?? 'a') === 'a' ? 'b' : 'a' })}>↔ Flip hinge</button>
          <button className="btn sm" onClick={() => s.setDoor(key, { swing: (doorSwing(w, o, s.nodes, s.doorState) === 1 ? -1 : 1) })}>⤾ Change opening side</button>
        </div>
      )}
      {o.kind === 'door' && (
        <>
          <div className="lbl-row"><span>Door mechanism</span></div>
          <div className="seg">
            <button className={!door?.slide && !door?.roto ? 'on' : ''} onClick={() => s.setDoor(key, { slide: false, roto: false })}>Hinged</button>
            <button className={door?.roto && !door?.slide ? 'on' : ''} onClick={() => s.setDoor(key, { slide: false, roto: true })}>Roto</button>
            <button className={door?.slide ? 'on' : ''} onClick={() => s.setDoor(key, { slide: true, roto: false })}>Sliding</button>
          </div>
        </>
      )}
      {o.kind === 'window' && <label className="check"><input type="checkbox" checked={!!o.rail} onChange={(e) => s.setRail(w.id, e.target.checked)} /> open balcony side (railing, no glass)</label>}
      {!o.rail && (<>
      <label className="slider">Width {cm((o.to - o.from) / PX_PER_M)} cm
        <input type="range" min={30} max={Math.round((L / PX_PER_M) * 100 - 30)} step={5} value={cm((o.to - o.from) / PX_PER_M)} onChange={(e) => s.editOpening(w.id, sel.i, { width: +e.target.value / 100 })} />
      </label>
      <label className="slider">Position {((o.from + o.to) / 2 / PX_PER_M).toFixed(2)} m along the wall
        <input type="range" min={0} max={Math.round((L / PX_PER_M) * 100)} step={5} value={Math.round(((o.from + o.to) / 2 / PX_PER_M) * 100)} onChange={(e) => s.editOpening(w.id, sel.i, { centre: +e.target.value / 100 })} />
      </label>
      {o.kind === 'window' && (<>
        <div className="lbl-row"><span>Window style</span></div>
        <div className="chips">
          <button className={o.sill >= 0.6 && (o.to - o.from) / PX_PER_M < 1.6 ? 'on' : ''} onClick={() => s.editOpening(w.id, sel.i, { sill: 0.9, top: 2.1, width: Math.min(1.2, (L - 0.3 * PX_PER_M) / PX_PER_M) })}>Standard</button>
          <button className={o.sill >= 0.6 && (o.to - o.from) / PX_PER_M >= 1.6 ? 'on' : ''} onClick={() => s.editOpening(w.id, sel.i, { sill: 0.9, top: 2.1, width: 1.8 })}>Wide</button>
          <button className={o.sill > 0.02 && o.sill <= 0.3 && o.top >= 2.2 ? 'on' : ''} onClick={() => s.editOpening(w.id, sel.i, { sill: 0.1, top: 2.45, width: Math.max((o.to - o.from) / PX_PER_M, 2.4) })}>Panoramic</button>
          <button className={o.sill <= 0.02 && o.top >= 2.45 ? 'on' : ''} onClick={() => s.editOpening(w.id, sel.i, { sill: 0, top: 2.55, width: 'wall' })}>Full wall</button>
        </div>
        <label className="slider">Sill height {cm(o.sill)} cm
          <input type="range" min={0} max={160} step={5} value={cm(o.sill)} onChange={(e) => s.editOpening(w.id, sel.i, { sill: +e.target.value / 100 })} />
        </label>
        <label className="slider">Top {cm(o.top)} cm
          <input type="range" min={90} max={265} step={5} value={cm(o.top)} onChange={(e) => s.editOpening(w.id, sel.i, { top: +e.target.value / 100 })} />
        </label>
      </>)}
      {o.kind === 'door' && (
        <label className="check"><input type="checkbox" checked={!!o.glass} onChange={(e) => s.editOpening(w.id, sel.i, { glass: e.target.checked })} /> glazed leaf</label>
      )}
      </>)}
      <div className="row2">
        {!o.rail && <button className="btn sm" onClick={() => s.editOpening(w.id, sel.i, o.kind === 'door' ? { kind: 'window', sill: 0.9, top: 2.1 } : { kind: 'door', sill: 0, top: 2.05 })}>{o.kind === 'door' ? 'Make window' : 'Make door'}</button>}
        <button className="btn sm danger" onClick={() => s.removeOpening(w.id, sel.i)} title="Delete"><Icon n="trash" size={14} /> Remove</button>
      </div>
    </div>
  )
}

/** Clickable list of all windows & doors with quick remove buttons (shared by Doors mode and Walls mode). */
export function OpeningsList() {
  const s = useStore()
  const sel = s.selOpening
  return (
    <div className="sel">
      <b>Windows &amp; doors</b>
      <div className="flats">
        {[...baseWalls, ...s.customWalls].flatMap((wl) => openingsOf(wl, s.nodes).map((op) => ({ wl, op }))).map(({ wl, op }) => {
          const idx = op.i ?? 0
          const active = sel?.wall === wl.id && sel.i === idx
          const lbl = op.rail ? 'Railing' : op.kind === 'door' ? (op.glass ? 'Glazed door' : 'Door') : op.sill <= 0.3 && op.top >= 2.2 ? 'Panoramic' : 'Window'
          const dCfg = op.kind === 'door' ? s.doorState[doorKey(wl.id, idx)] : undefined
          const mech = dCfg?.slide ? ' · sliding' : dCfg?.roto ? ' · roto' : ''
          return (
            <div key={wl.id + ':' + idx} className={'flat' + (active ? ' on' : '')}>
              <button className="flat-main" onClick={() => { s.select(null); s.selectOpening({ wall: wl.id, i: idx }) }}>
                <b>{lbl} · {cm((op.to - op.from) / PX_PER_M)}×{cm(op.top - op.sill)} cm</b>
                <small>wall {wl.id}{mech}{op.kind === 'window' ? ` · sill ${cm(op.sill)} cm` : ''}</small>
              </button>
              <div className="flat-act">
                <button className="ibtn danger" title="Remove" onClick={() => s.removeOpening(wl.id, idx)}><Icon n="trash" size={14} /></button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function OpeningsPanel() {
  const s = useStore()
  const u = useUI()
  void u
  return (<>
    <p className="hint">Click a window or door to edit it, or choose Add and click a wall.</p>
    <div className="seg">
      <button className={s.openingTool === 'select' ? 'on' : ''} onClick={() => s.setOpeningTool('select')}><Icon n="cursor" size={14} /> Select</button>
      <button className={s.openingTool === 'add' ? 'on' : ''} onClick={() => s.setOpeningTool('add')}><Icon n="plus" size={14} /> Add</button>
    </div>
    {s.openingTool === 'add' && (<>
      <div className="chips">
        {OPENING_PRESETS.map((p) => <button key={p.id} className={s.openingPreset === p.id ? 'on' : ''} onClick={() => s.setOpeningPreset(p.id)}>{p.label}</button>)}
      </div>
      <p className="hint">Click a wall to place it.</p>
    </>)}
    <SelectedOpeningCard />
    <OpeningsList />
    <div className="sel"><b>Whole flat</b><DoorLightControls /></div>
    <button className="btn" onClick={s.regenElectrics}>Re-place lights &amp; switches</button>
  </>)
}
