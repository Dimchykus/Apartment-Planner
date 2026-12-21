// Money mode: what the flat costs to build and furnish (materials and things only, no workers' pay). Pure: the store keeps only what the user typed.
import { CATALOG, sizeOf, type Furn } from '../catalog'
import { CEILING, PX_PER_M, insetRoom, openingsOf, roomAreas, rooms, type Pt, type Wall } from '../plan'
import { floorInfo, wallFinish } from '../materials'
import type { Light } from '../wiring'
import type { NetPlan } from './nets'

export type Unit = 'pc' | 'm' | 'm²'
export type Buy = 'todo' | 'bought' | 'have'
/** What the user knows about one line of the bill. `price` is per unit; `qty` replaces the counted amount. */
export type Price = { price?: number; qty?: number; url?: string; note?: string; state?: Buy }
export type Extra = { id: string; name: string; unit?: Unit }
export type Money = { cur?: string; budget?: number; prices?: Record<string, Price>; extras?: Extra[] }

export type Group = 'furniture' | 'openings' | 'build' | 'electric' | 'light' | 'water' | 'heat' | 'extra'
export const GROUPS: { id: Group; label: string }[] = [
  { id: 'furniture', label: 'Furniture & appliances' },
  { id: 'openings', label: 'Doors & windows' },
  { id: 'build', label: 'Walls, floors & finishes' },
  { id: 'electric', label: 'Electrics' },
  { id: 'light', label: 'Lamps' },
  { id: 'water', label: 'Water & drain' },
  { id: 'heat', label: 'Floor heating' },
  { id: 'extra', label: 'Other' },
]

/** One thing to buy. `at` is where its price tag hangs in the 3D view (metres). */
export type Line = { key: string; group: Group; name: string; sub?: string; unit: Unit; qty: number; at: [number, number, number] | null }

export type MoneyInput = { nodes: Record<string, Pt>; walls: Wall[]; customWalls: Wall[]; furniture: Furn[]; roomStyle: Record<string, { floor?: string; finish?: string }>; lights: Light[]; plan: NetPlan | null; money: Money }

const M = (px: number) => px / PX_PER_M
const r1 = (v: number) => Math.round(v * 10) / 10
const cm = (v: number) => Math.round(v * 100)

const LAMPS: Record<Light['kind'], string> = { pendant: 'Pendant lamp', spot: 'Ceiling spot', sconce: 'Wall lamp', strip: 'LED strip', down: 'Downlight' }
const POINTS: Record<string, string> = { socket: 'Sockets', switch: 'Switches', fan: 'Ventilation fans', thermo: 'Floor heating thermostats' }

/** Every line of the bill for the open flat. */
export function moneyLines(i: MoneyInput): Line[] {
  const out: Line[] = []
  const roomName = new Map(rooms.map((r) => [r.id, r.name]))

  for (const f of i.furniture) {
    const c = CATALOG[f.type], s = sizeOf(f)
    out.push({ key: 'furn:' + f.id, group: 'furniture', name: c.label, sub: `${cm(s.w)}×${cm(s.d)}×${cm(s.h)} cm`, unit: 'pc', qty: 1, at: [f.x, (f.y ?? 0) + s.h + 0.12, f.z] })
  }

  for (const w of i.walls) {
    const a = i.nodes[w.a], b = i.nodes[w.b]
    if (!a || !b) continue
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    for (const [n, o] of openingsOf(w, i.nodes).entries()) {
      const mid = (o.from + o.to) / 2 / L, width = (o.to - o.from) / PX_PER_M
      const at: [number, number, number] = [M(a[0] + (b[0] - a[0]) * mid), o.top + 0.15, M(a[1] + (b[1] - a[1]) * mid)]
      if (o.rail) out.push({ key: `open:${w.id}:${n}`, group: 'openings', name: 'Balcony railing', unit: 'm', qty: r1(width), at })
      else out.push({ key: `open:${w.id}:${n}`, group: 'openings', name: o.kind === 'door' ? (o.glass ? 'Glazed door' : 'Door') : 'Window', sub: `${cm(width)}×${cm(o.top - o.sill)} cm`, unit: 'pc', qty: 1, at })
    }
  }

  for (const w of i.customWalls) {
    const a = i.nodes[w.a], b = i.nodes[w.b]
    if (!a || !b) continue
    out.push({ key: 'wall:' + w.id, group: 'build', name: 'New partition wall', sub: w.thick + ' cm thick', unit: 'm', qty: r1(Math.hypot(b[0] - a[0], b[1] - a[1]) / PX_PER_M), at: [M((a[0] + b[0]) / 2), 1.5, M((a[1] + b[1]) / 2)] })
  }

  const area = new Map(roomAreas(i.nodes, i.customWalls).map((a) => [a.room.id, a.area]))
  for (const r of rooms) {
    if (r.skip || r.nodes.some((n) => !i.nodes[n])) continue
    const poly = insetRoom(r, i.nodes), st = i.roomStyle[r.id] ?? {}
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length / PX_PER_M, cz = poly.reduce((s, p) => s + p[1], 0) / poly.length / PX_PER_M
    const fl = area.get(r.id) ?? 0
    out.push({ key: 'floor:' + r.id, group: 'build', name: 'Floor · ' + r.name, sub: floorInfo(st.floor ?? r.floor).label, unit: 'm²', qty: r1(fl), at: [cx, 0.15, cz - 0.3] })
    let perimeter = 0
    for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length]; perimeter += Math.hypot(q[0] - p[0], q[1] - p[1]) }
    let holes = 0
    for (let k = 0; k < r.nodes.length; k++) { // doors and windows of this room's own walls are not covered
      const a = r.nodes[k], b = r.nodes[(k + 1) % r.nodes.length]
      const w = i.walls.find((q) => (q.a === a && q.b === b) || (q.a === b && q.b === a))
      if (w) for (const o of openingsOf(w, i.nodes)) holes += ((o.to - o.from) / PX_PER_M) * Math.max(0, o.top - o.sill)
    }
    out.push({ key: 'paint:' + r.id, group: 'build', name: 'Wall finish · ' + r.name, sub: wallFinish(st.finish).label, unit: 'm²', qty: r1(Math.max(0, (perimeter / PX_PER_M) * CEILING - holes)), at: [cx, 1.5, cz + 0.3] })
  }

  const lamps = new Map<string, { room: string; kind: Light['kind']; n: number; len: number; at: [number, number, number] }>()
  for (const l of i.lights) {
    const k = l.room + ':' + l.kind, e = lamps.get(k) ?? { room: l.room, kind: l.kind, n: 0, len: 0, at: [l.x, l.y + 0.1, l.z] as [number, number, number] }
    e.n++; e.len += l.w ?? 0; lamps.set(k, e)
  }
  for (const [k, e] of lamps) out.push({ key: 'lamp:' + k, group: 'light', name: `${LAMPS[e.kind]} · ${roomName.get(e.room) ?? e.room}`, unit: e.kind === 'strip' ? 'm' : 'pc', qty: e.kind === 'strip' ? r1(e.len) : e.n, at: e.at })

  const p = i.plan
  if (p) {
    for (const c of p.cables) out.push({ key: `cable:${c.size}|${c.what}`, group: 'electric', name: c.what, sub: c.size + ' · with reserve', unit: 'm', qty: Math.ceil(c.len), at: null })
    const pts = new Map<string, { n: number; at: [number, number, number] }>()
    for (const t of p.points) {
      if (!POINTS[t.kind]) continue
      const e = pts.get(t.kind) ?? { n: 0, at: [t.x, t.y, t.z] as [number, number, number] }
      e.n += t.kind === 'socket' ? t.n ?? 1 : 1; pts.set(t.kind, e)
    }
    for (const [k, e] of pts) out.push({ key: 'point:' + k, group: k === 'thermo' ? 'heat' : 'electric', name: POINTS[k], unit: 'pc', qty: e.n, at: null })
    const devs = new Map<string, { label: string; amps: number; n: number }>()
    for (const row of p.panel.rows) for (const d of row) { const k = `${d.kind}|${d.label}|${d.amps}`, e = devs.get(k) ?? { label: d.label, amps: d.amps, n: 0 }; e.n++; devs.set(k, e) }
    for (const [k, e] of devs) out.push({ key: 'dev:' + k, group: 'electric', name: e.label, sub: e.amps + ' A · in the panel', unit: 'pc', qty: e.n, at: null })
    out.push({ key: 'panel:box', group: 'electric', name: 'Electrical panel (enclosure, DIN rails)', unit: 'pc', qty: 1, at: [p.panelAt.x, p.panelAt.y + 0.5, p.panelAt.z] })
    if (p.inverter && p.inverterAt) out.push({ key: 'inverter', group: 'electric', name: 'Inverter and batteries', unit: 'pc', qty: 1, at: [p.inverterAt.x, p.inverterAt.y + 0.5, p.inverterAt.z] })
    for (const c of p.pipes) out.push({ key: `pipe:${c.size}|${c.what}`, group: 'water', name: c.what, sub: c.size + ' · with reserve', unit: 'm', qty: Math.ceil(c.len), at: null })
    for (const h of p.heat) if (h.watts) out.push({ key: 'heat:' + h.zone.id, group: 'heat', name: 'Heating cable · ' + h.name, sub: `${Math.round(h.cable)} m of cable, ${h.watts} W`, unit: 'm²', qty: r1(h.area), at: null })
  }

  for (const e of i.money.extras ?? []) out.push({ key: 'extra:' + e.id, group: 'extra', name: e.name, unit: e.unit ?? 'pc', qty: 1, at: null })
  return out
}

/** Amount to buy: the user's own number if there is one, else what was counted. */
export const qtyOf = (l: Line, p?: Price) => p?.qty ?? l.qty
/** Cost of the line, or null while it has no price. Things the user already has cost nothing. */
export function costOf(l: Line, p?: Price): number | null {
  if (p?.state === 'have') return 0
  return p?.price === undefined ? null : p.price * qtyOf(l, p)
}

export type Totals = { total: number; bought: number; left: number; unpriced: number; have: number; lines: number }
export function totals(lines: Line[], prices: Record<string, Price> = {}): Totals {
  const t: Totals = { total: 0, bought: 0, left: 0, unpriced: 0, have: 0, lines: lines.length }
  for (const l of lines) {
    const p = prices[l.key], c = costOf(l, p)
    if (p?.state === 'have') t.have++
    else if (c === null) t.unpriced++
    else { t.total += c; if (p?.state === 'bought') t.bought += c }
  }
  t.left = t.total - t.bought
  return t
}

export const DEFAULT_CUR = '$'
/** 1234.5 → "1 235"; small amounts keep cents. */
export function fmt(v: number, cur = DEFAULT_CUR): string {
  const cents = Math.abs(v - Math.round(v)) > 0.004, s = (cents ? v.toFixed(2) : String(Math.round(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ').replace(/(\d) (\d{3})(\.\d\d)$/, '$1 $2$3')
  return cur.length > 1 ? `${s} ${cur}` : cur + s
}
/** Short form for the price tags in the 3D view. */
export function fmtTag(v: number, cur = DEFAULT_CUR): string {
  const s = v >= 100000 ? Math.round(v / 1000) + 'k' : v >= 10000 ? r1(v / 1000) + 'k' : v < 100 && v % 1 ? v.toFixed(v < 10 ? 2 : 1).replace(/\.?0+$/, '') : Math.round(v).toLocaleString('en-US').replace(/,/g, ' ')
  return cur.length > 1 ? `${s} ${cur}` : cur + s
}

/** Only web links are kept: a link typed by the user is shown as a clickable address, so "javascript:" and the like must never get through. */
export function cleanUrl(raw: string): string | undefined {
  const s = raw.trim()
  if (!s) return undefined
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : undefined
  } catch { return undefined }
}
/** "https://www.ikea.com/x" → "ikea.com". */
export const shopOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url } }

/** The bill as a table for a spreadsheet. */
export function moneyCsv(lines: Line[], prices: Record<string, Price>, name: string, cur = DEFAULT_CUR): string {
  const q = (v: string | number) => (/[",;\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v)), row = (...c: (string | number)[]) => c.map(q).join(',')
  const g = (id: Group) => GROUPS.find((x) => x.id === id)!.label
  return [
    row('Flat', name, 'Currency', cur), '',
    row('Group', 'Item', 'Details', 'Unit', 'Amount', 'Price per unit', 'Total', 'Status', 'Store', 'Link', 'Comment'),
    ...lines.map((l) => { const p = prices[l.key] ?? {}, c = costOf(l, p); return row(g(l.group), l.name, l.sub ?? '', l.unit, qtyOf(l, p), p.price ?? '', c ?? '', p.state === 'bought' ? 'bought' : p.state === 'have' ? 'have' : 'to buy', p.url ? shopOf(p.url) : '', p.url ?? '', p.note ?? '') }),
  ].join('\n')
}
