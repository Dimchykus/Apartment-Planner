import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import { useThumb, requestThumbs } from './thumbs'
import { CATALOG, STYLES, type FType } from '../catalog'

/** Groups shown in the picker. Catalog types missing here land in "Other", so a new item always shows up. */
const GROUPS: [string, FType[]][] = [
  ['Living room', ['sofa', 'lSofa', 'armchair', 'loungeChair', 'ottoman', 'beanBag', 'coffeeTable', 'sideTable', 'tvUnit', 'tv', 'projector', 'projectorScreen', 'floatingConsole', 'sideboard', 'consoleTable', 'fireplace', 'piano', 'speaker', 'barCart', 'rug']],
  ['Dining & kitchen', ['diningTable', 'roundTable', 'chair', 'bench', 'bistroSet', 'kitchen', 'kitchenIsland', 'fridge', 'trashBin']],
  ['Bedroom', ['bed', 'nightstand', 'wardrobe', 'dresser', 'dressingTable', 'girlVanity', 'clothesRack']],
  ['Kids & pets', ['bunkBed', 'crib', 'toyBox', 'petBed', 'catTree']],
  ['Dressing room', ['closetShelves', 'closetRail', 'closetTop']],
  ['Storage & hallway', ['bookcase', 'cubeShelf', 'wallCabinet', 'shoeCabinet', 'coatRack', 'shelf', 'drawerUnit']],
  ['Bathroom & laundry', ['bathtub', 'shower', 'wc', 'vanity', 'bathCabinet', 'mirror', 'towelWarmer', 'boiler', 'washer', 'dryer', 'washerDryer', 'laundryBasket']],
  ['Office & sport', ['desk', 'cornerDesk', 'gamingDesk', 'officeChair', 'gamingChair', 'simCockpit', 'treadmill', 'exerciseBike', 'yogaMat']],
  ['Lighting', ['floorLamp', 'tableLamp', 'pendantLight', 'wallLamp', 'contourLight']],
  ['Decor & textiles', ['plant', 'flowers', 'floorVase', 'decor', 'painting', 'gallery', 'wallPanel', 'wallClock', 'floorMirror', 'curtains']],
  ['Climate', ['ac', 'radiator', 'fan']],
]

const cm = (x: number) => Math.round(x * 100)
const ON_TABLE = new Set<FType>(['flowers', 'tableLamp', 'decor'])
const placeText = (t: FType) => !CATALOG[t].wallMounted ? '' : ON_TABLE.has(t) ? ' · lift it onto a table or shelf' : t === 'pendantLight' ? ' · hangs from the ceiling' : t === 'projector' ? ' · ceiling or table' : t === 'projectorScreen' || t === 'contourLight' ? ' · ceiling or wall' : t === 'wallCabinet' ? ' · hangs under the ceiling' : ' · on the wall'
const sizeText = (t: FType) => { const c = CATALOG[t]; return t === 'roundTable' ? `Ø${cm(c.w)} cm, ${cm(c.h)} cm high` : `${cm(c.w)} × ${cm(c.d)} × ${cm(c.h)} cm` }

function Thumb({ type, style, big }: { type: FType; style?: string; big?: boolean }) {
  const url = useThumb(type, style)
  return <div className={'fp-img' + (big ? ' big' : '')}>{url ? <img src={url} alt="" draggable={false} /> : <span className="fp-spin" />}</div>
}

export function FurniturePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (t: FType, style?: string) => void }) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<FType>('sofa')
  const [style, setStyle] = useState<string | undefined>()

  const groups = useMemo(() => {
    const listed = new Set(GROUPS.flatMap(([, ts]) => ts))
    const other = (Object.keys(CATALOG) as FType[]).filter((t) => !listed.has(t))
    const all: [string, FType[]][] = [...GROUPS.map(([g, ts]) => [g, ts.filter((t) => t in CATALOG)] as [string, FType[]]), ...(other.length ? [['Other', other] as [string, FType[]]] : [])]
    const s = q.trim().toLowerCase()
    return s ? all.map(([g, ts]) => [g, ts.filter((t) => CATALOG[t].label.toLowerCase().includes(s) || g.toLowerCase().includes(s))] as [string, FType[]]).filter(([, ts]) => ts.length) : all
  }, [q])

  useEffect(() => {
    if (!open) return
    const types = groups.flatMap(([, ts]) => ts)
    // the grid first, then every style variant
    requestThumbs([...types.map((type) => ({ type })), ...types.flatMap((type) => (STYLES[type] ?? []).slice(1).map((v) => ({ type, style: v.id })))])
  }, [open, groups])

  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); onPick(sel, style) }
    }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [open, onClose, onPick, sel, style])

  if (!open) return null
  const choose = (t: FType) => { setSel(t); setStyle(undefined) }
  const styles = STYLES[sel]
  const c = CATALOG[sel]
  return createPortal(
    <div className="modal" onClick={onClose}>
      <div className="modal-card fp" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Add furniture">
        <div className="fp-head">
          <h2>Add furniture</h2>
          <input className="fp-search" autoFocus placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="ibtn" onClick={onClose} aria-label="Close"><Icon n="x" /></button>
        </div>
        <div className="fp-body">
          <div className="fp-list">
            {groups.map(([g, ts]) => (
              <section key={g}>
                <h4>{g}</h4>
                <div className="fp-grid">
                  {ts.map((t) => (
                    <button key={t} className={'fp-item' + (t === sel ? ' on' : '')} onClick={() => choose(t)} onDoubleClick={() => onPick(t)} title={CATALOG[t].label}>
                      <Thumb type={t} />
                      <span>{CATALOG[t].label}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
            {!groups.length && <p className="muted">Nothing matches “{q}”.</p>}
          </div>
          <aside className="fp-detail">
            <Thumb type={sel} style={style} big />
            <h3>{c.label}</h3>
            <small>{sizeText(sel)}{placeText(sel)}</small>
            {styles && (
              <div className="fp-styles">
                {styles.map((v, i) => {
                  const id = i === 0 ? undefined : v.id
                  return (
                    <button key={v.id} className={'fp-style' + (id === style ? ' on' : '')} onClick={() => setStyle(id)}>
                      <Thumb type={sel} style={id} />
                      <span>{v.label}</span>
                    </button>
                  )
                })}
              </div>
            )}
            <button className="btn primary wide" onClick={() => onPick(sel, style)}><Icon n="plus" size={15} /> Add to the flat</button>
            <small className="muted">Double-click an item to add it right away.</small>
          </aside>
        </div>
      </div>
    </div>,
    document.body,
  )
}
