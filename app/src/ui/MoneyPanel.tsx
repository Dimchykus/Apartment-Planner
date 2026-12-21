import { useEffect, useRef, useState } from 'react'
import { FLATS } from '../flats'
import { useStore } from '../store'
import { useUI } from './uiStore'
import { Icon } from './Icon'
import { useMoney } from '../useMoney'
import { GROUPS, cleanUrl, costOf, fmt, moneyCsv, qtyOf, shopOf, type Buy, type Line, type Unit } from '../lib/money'

/** A number the user types. The text stays as typed ("12.") until the field is left; only a readable number reaches the store. */
function NumField({ value, onChange, placeholder, label, wide }: { value: number | undefined; onChange: (v: number | undefined) => void; placeholder?: string; label: string; wide?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value === undefined ? '' : String(value))
  return (
    <input className={wide ? 'wide' : ''} inputMode="decimal" aria-label={label} placeholder={placeholder} value={shown}
      onChange={(e) => {
        const t = e.target.value.replace(',', '.')
        setDraft(t)
        if (t.trim() === '') return onChange(undefined)
        const n = Number(t)
        if (Number.isFinite(n) && n >= 0) onChange(n)
      }}
      onBlur={() => setDraft(null)} />
  )
}

const STATES: { id: Buy; label: string; title: string }[] = [
  { id: 'todo', label: 'To buy', title: 'Still has to be bought' },
  { id: 'bought', label: 'Bought', title: 'Paid for' },
  { id: 'have', label: 'I have it', title: 'Already at home: costs nothing' },
]

/** The page of one line: price, amount, status, store link and comment. */
function Editor({ line, cur }: { line: Line; cur: string }) {
  const { prices, lines } = useMoney(), p = prices[line.key] ?? {}, setPrice = useStore((s) => s.setPrice), removeExtra = useStore((s) => s.removeExtra)
  const sel = useUI((s) => s.setMoneyView), c = costOf(line, p), same = lines.filter((l) => l.group === line.group && l.name === line.name && l.key !== line.key)
  const [link, setLink] = useState(p.url ?? '')
  const set = (q: Parameters<typeof setPrice>[1]) => setPrice(line.key, q)
  const bad = link.trim() !== '' && !cleanUrl(link), box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }) }, []) // a line picked far down the list: bring its page into view
  return (
    <div className="sel money-ed" ref={box}>
      <div className="lbl-row"><b>{line.name}</b><button className="ibtn" aria-label="Close" title="Close" onClick={() => sel({ sel: null })}>×</button></div>
      {line.sub && <small className="muted">{line.sub}</small>}
      <div className="money-grid">
        <label>Price per {line.unit}<span className="money-in"><NumField label={'Price per ' + line.unit} placeholder="0" value={p.price} onChange={(v) => set({ price: v })} wide /><em>{cur}</em></span></label>
        <label>{line.unit === 'pc' ? 'How many' : 'Amount, ' + line.unit}<NumField label="Amount" placeholder={String(line.qty)} value={p.qty} onChange={(v) => set({ qty: v })} wide /></label>
      </div>
      <div className="seg three" role="group" aria-label="Status">
        {STATES.map((s) => <button key={s.id} title={s.title} className={(p.state ?? 'todo') === s.id ? 'on' : ''} aria-pressed={(p.state ?? 'todo') === s.id} onClick={() => set({ state: s.id === 'todo' ? undefined : s.id })}>{s.label}</button>)}
      </div>
      <label>Link to the store
        <span className="money-link">
          <input type="url" inputMode="url" placeholder="https://…" aria-label="Link to the store" aria-invalid={bad} value={link} onChange={(e) => { setLink(e.target.value); const u = cleanUrl(e.target.value); if (u || e.target.value.trim() === '') set({ url: u }) }} />
          {p.url && <a className="btn sm" href={p.url} target="_blank" rel="noopener noreferrer" title={p.url}><Icon n="link" size={14} /> {shopOf(p.url)}</a>}
        </span>
        {bad && <small className="net-bad">Only web addresses (http / https) are kept.</small>}
      </label>
      <label>Comment<textarea rows={3} placeholder="Colour, size, delivery date, who to ask …" value={p.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></label>
      <p className="money-sum">{c === null ? <span className="muted">Type a price to count it.</span> : p.state === 'have' ? <span>Already at home, costs nothing.</span> : <span>{qtyOf(line, p)} {line.unit} × {fmt(p.price ?? 0, cur)} = <b>{fmt(c, cur)}</b></span>}</p>
      <div className="row2">
        {same.length > 0 && p.price !== undefined && <button className="btn" title="Give the same price and link to every item with this name" onClick={() => { for (const l of same) setPrice(l.key, { price: p.price, url: p.url }) }}>Same for all {same.length + 1}</button>}
        <button className="btn" disabled={!Object.keys(p).length} onClick={() => { set(null); setLink('') }}>Clear</button>
        {line.group === 'extra' && <button className="btn danger" onClick={() => { removeExtra(line.key.slice(6)); sel({ sel: null }) }}>Delete item</button>}
      </div>
    </div>
  )
}

function Add() {
  const addExtra = useStore((s) => s.addExtra), setView = useUI((s) => s.setMoneyView), [name, setName] = useState(''), [unit, setUnit] = useState<Unit>('pc')
  const go = () => { if (!name.trim()) return; const id = addExtra(name, unit); setName(''); setView({ sel: 'extra:' + id }) }
  return (
    <div className="money-add">
      <input placeholder="Add an item: paint, tools, delivery …" aria-label="Name of a new item" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go() }} />
      <select aria-label="Counted in" value={unit} onChange={(e) => setUnit(e.target.value as Unit)}><option value="pc">pcs</option><option value="m">m</option><option value="m²">m²</option></select>
      <button className="btn" disabled={!name.trim()} onClick={go}>Add</button>
    </div>
  )
}

export function MoneyPanel() {
  const { lines, prices, sum, cur, budget } = useMoney()
  const view = useUI((s) => s.money), setView = useUI((s) => s.setMoneyView), setMoney = useStore((s) => s.setMoney), select = useStore((s) => s.select), selected = useStore((s) => s.selected)
  const [shut, setShut] = useState<Record<string, boolean>>({})
  const cur0 = useStore((s) => s.money.cur ?? '')

  // clicking a piece of furniture in the 3D view opens its price
  useEffect(() => { if (selected && lines.some((l) => l.key === 'furn:' + selected)) setView({ sel: 'furn:' + selected }) }, [selected]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { useUI.getState().setMoneyView({ sel: null }); useStore.getState().select(null) }, [])

  const pick = (l: Line) => { setView({ sel: view.sel === l.key ? null : l.key }); select(l.key.startsWith('furn:') ? l.key.slice(5) : null) }
  const line = view.sel ? lines.find((l) => l.key === view.sel) : undefined
  const over = budget !== undefined && sum.total > budget
  const csv = () => {
    const name = FLATS.find((f) => f.id === useStore.getState().flatId)?.name ?? 'flat', a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['﻿' + moneyCsv(lines, prices, name, cur)], { type: 'text/csv' }))
    a.download = 'costs-' + name.replace(/[^\p{L}\p{N}]+/gu, '-') + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  const mark = (l: Line) => { const p = prices[l.key]; return (p?.state === 'bought' ? '✓ ' : p?.state === 'have' ? '• ' : '') }

  return (<>
    <div className="sel money-total">
      <b>Cost of the flat</b>
      <small className="muted">Materials and things, without workers' pay</small>
      <output className={'money-big' + (over ? ' over' : '')}>{fmt(sum.total, cur)}</output>
      <div className="money-split"><span>Paid <b>{fmt(sum.bought, cur)}</b></span><span>Still to buy <b>{fmt(sum.left, cur)}</b></span></div>
      {budget !== undefined && budget > 0 && <div className="money-bar" role="progressbar" aria-valuemin={0} aria-valuemax={budget} aria-valuenow={Math.round(sum.total)} aria-label="Budget used"><i className={over ? 'over' : ''} style={{ width: Math.min(100, (sum.total / budget) * 100) + '%' }} /><i className="paid" style={{ width: Math.min(100, (sum.bought / budget) * 100) + '%' }} /></div>}
      {budget !== undefined && budget > 0 && <small className={over ? 'net-bad' : 'muted'}>{over ? `Over the budget by ${fmt(sum.total - budget, cur)}` : `${fmt(budget - sum.total, cur)} left of the budget`}</small>}
      {sum.unpriced > 0 && <small className="muted">{sum.unpriced} of {sum.lines} lines have no price yet{sum.have ? ` · ${sum.have} already at home` : ''}</small>}
      <div className="money-grid">
        <label>Budget<span className="money-in"><NumField label="Budget" placeholder="none" value={budget} onChange={(v) => setMoney({ budget: v })} wide /></span></label>
        <label>Currency<input aria-label="Currency" maxLength={4} placeholder="$" value={cur0} onChange={(e) => setMoney({ cur: e.target.value.trim() || undefined })} /></label>
      </div>
      <div className="row2">
        <label className="check"><input type="checkbox" checked={view.tags} onChange={(e) => setView({ tags: e.target.checked })} /> Price tags</label>
        <button className="btn" onClick={csv} title="Table for a spreadsheet"><Icon n="download" size={15} /> CSV</button>
      </div>
    </div>

    {line ? <Editor key={line.key} line={line} cur={cur} /> : <p className="hint">Click a price tag or a line below, then type the price, a link to the store and a comment. Prices stay in this browser: they are not in share links or published flats.</p>}

    <label className="check"><input type="checkbox" checked={view.hideDone} onChange={(e) => setView({ hideDone: e.target.checked })} /> Hide what is bought or already at home</label>

    {GROUPS.map((g) => {
      const all = lines.filter((l) => l.group === g.id)
      if (!all.length && g.id !== 'extra') return null
      const rows = all.filter((l) => !view.hideDone || (prices[l.key]?.state ?? 'todo') === 'todo')
      const subtotal = all.reduce((s, l) => s + (costOf(l, prices[l.key]) ?? 0), 0), open = !shut[g.id]
      return (
        <div key={g.id} className={'card money-group' + (open ? ' open' : '')}>
          <button className="card-h" aria-expanded={open} onClick={() => setShut({ ...shut, [g.id]: open })}><span>{g.label} <small className="muted">{all.length}</small></span><b>{subtotal ? fmt(subtotal, cur) : ''}</b><Icon n="down" size={16} /></button>
          {open && <div className="card-b money-list">
            {rows.map((l) => {
              const p = prices[l.key], c = costOf(l, p)
              return (
                <button key={l.key} className={'money-row' + (view.sel === l.key ? ' on' : '') + (p?.state === 'have' ? ' have' : '')} aria-pressed={view.sel === l.key} onClick={() => pick(l)}>
                  <span className="money-name">{mark(l)}{l.name}{l.sub && <small className="muted"> · {l.sub}</small>}</span>
                  <span className="money-amt">{p?.qty !== undefined || l.unit !== 'pc' || l.qty !== 1 ? `${qtyOf(l, p)} ${l.unit}` : ''}</span>
                  {p?.url && <Icon n="link" size={13} />}{p?.note && <Icon n="note" size={13} />}
                  <b className={c === null ? 'none' : ''}>{c === null ? 'add price' : fmt(c, cur)}</b>
                </button>
              )
            })}
            {!rows.length && all.length > 0 && <small className="muted">Everything here is bought or at home.</small>}
            {g.id === 'extra' && <Add />}
          </div>}
        </div>
      )
    })}
  </>)
}
