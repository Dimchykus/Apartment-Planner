import { Html } from '@react-three/drei'
import { useStore } from './store'
import { useUI } from './ui/uiStore'
import { useMoney } from './useMoney'
import { costOf, fmtTag } from './lib/money'

/** Money mode in the 3D view: a price tag on every piece of furniture, door, window, lamp, floor and wall. Click a tag to edit it. */
export function MoneyTags() {
  const { lines, prices, cur } = useMoney(), view = useUI((s) => s.money), setView = useUI((s) => s.setMoneyView), select = useStore((s) => s.select)
  if (!view.tags) return null
  return (<>
    {lines.map((l) => {
      if (!l.at) return null
      const p = prices[l.key], c = costOf(l, p), on = view.sel === l.key
      if (view.hideDone && (p?.state === 'bought' || p?.state === 'have') && !on) return null
      return (
        <Html key={l.key} position={l.at} center zIndexRange={on ? [12, 8] : [7, 0]}>
          <button type="button" className={'ptag' + (c === null ? ' none' : '') + (on ? ' on' : '') + (p?.state ? ' ' + p.state : '')} title={l.name + (l.sub ? ' · ' + l.sub : '') + (p?.note ? '\n' + p.note : '')} aria-label={`${l.name}: ${c === null ? 'no price yet' : fmtTag(c, cur)}`}
            onClick={(e) => { e.stopPropagation(); setView({ sel: on ? null : l.key }); select(l.key.startsWith('furn:') && !on ? l.key.slice(5) : null) }}>
            {p?.state === 'bought' ? <i>✓</i> : null}
            <span>{p?.state === 'have' ? 'own' : c === null ? '+ price' : fmtTag(c, cur)}</span>
            {p?.url ? <i title="has a store link">↗</i> : null}{p?.note ? <i title="has a comment">✎</i> : null}
          </button>
        </Html>
      )
    })}
  </>)
}
