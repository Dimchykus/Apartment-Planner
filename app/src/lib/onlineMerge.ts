// Two computers saved the same published flat. Both versions are compared part by part; the user picks, per part, which one to keep.
import type { Conflict, Payload } from './online'
import type { FlatSave, Ver } from '../store'

export type Side = 'mine' | 'theirs'
export type Part = { key: string; label: string; note: string; mine: Side; ids?: undefined }
type Rule = { key: string; label: string; keys: (keyof FlatSave)[]; plan?: true }

const RULES: Rule[] = [
  { key: 'plan', label: 'Plan (walls, doors, windows and rooms drawn in the tracer)', keys: [], plan: true },
  { key: 'walls', label: 'Moved corners and extra walls', keys: ['nodes', 'customWalls'] },
  { key: 'openings', label: 'Doors and windows', keys: ['openings', 'doorState'] },
  { key: 'rooms', label: 'Room kinds and finishes', keys: ['roomKinds', 'roomStyle', 'hintOv'] },
  { key: 'utilities', label: 'Wires, pipes, floor heating, lamps', keys: ['nets', 'lightOv'] },
  { key: 'wifi', label: 'Wi-Fi', keys: ['wifi'] },
  { key: 'climate', label: 'Climate', keys: ['climate'] },
  { key: 'settings', label: 'Wishes and compass', keys: ['criteria', 'north'] },
]

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** Layouts as a list; the open layout's furniture is kept apart from the stored copy, so take it from there. */
const layoutsOf = (sv: FlatSave): Ver[] => (sv.versions ?? []).map((v) => (v.id === sv.activeVer && sv.furniture ? { ...v, furniture: sv.furniture } : v))

export type Row = { key: string; label: string; note: string; choice: Side; layout?: boolean }

/** The parts that differ. Parts that are the same are not asked about. */
export function diff(c: Conflict): Row[] {
  const rows: Row[] = []
  const mv = layoutsOf(c.mine.save), tv = layoutsOf(c.theirs.save)
  for (const id of [...new Set([...mv.map((v) => v.id), ...tv.map((v) => v.id)])]) {
    const m = mv.find((v) => v.id === id), t = tv.find((v) => v.id === id)
    if (m && t && same(m.furniture, t.furniture) && m.name === t.name) continue
    const name = (m ?? t)!.name
    rows.push({
      key: 'layout:' + id, layout: true, label: 'Layout “' + name + '”',
      note: !t ? 'only on this computer · ' + m!.furniture.length + ' items' : !m ? 'only on the server · ' + t.furniture.length + ' items' : 'here ' + m.furniture.length + ' items · server ' + t.furniture.length + ' items',
      choice: !m ? 'theirs' : 'mine', // never lose a layout by default
    })
  }
  for (const r of RULES) {
    const diffKeys = r.plan ? !same(c.mine.rec.trace, c.theirs.rec.trace) : r.keys.some((k) => !same(c.mine.save[k], c.theirs.save[k]))
    if (diffKeys) rows.push({ key: r.key, label: r.label, note: 'differs', choice: 'mine' })
  }
  return rows
}

/** Build the flat that results from the choices. */
export function merge(c: Conflict, choice: Record<string, Side>): { data: Payload; planChanged: boolean } {
  const pick = (k: string): Side => choice[k] ?? 'mine'
  const save: FlatSave = { ...c.mine.save }
  const s = save as Record<string, unknown>
  for (const r of RULES) if (!r.plan && pick(r.key) === 'theirs') for (const k of r.keys) s[k] = c.theirs.save[k]
  const planChanged = pick('plan') === 'theirs'
  const rec = planChanged ? { ...c.mine.rec, trace: c.theirs.rec.trace, image: c.theirs.rec.image, imgW: c.theirs.rec.imgW, imgH: c.theirs.rec.imgH } : c.mine.rec

  const mv = layoutsOf(c.mine.save), tv = layoutsOf(c.theirs.save)
  const ids = [...new Set([...mv.map((v) => v.id), ...tv.map((v) => v.id)])]
  const versions: Ver[] = []
  for (const id of ids) {
    const m = mv.find((v) => v.id === id), t = tv.find((v) => v.id === id)
    const side = choice['layout:' + id] ?? (m ? 'mine' : 'theirs')
    const v = side === 'theirs' ? t : m // "theirs" for a layout that is only here means: drop it
    if (v) versions.push(v)
  }
  const keep = versions.length ? versions : mv.slice(0, 1)
  const active = keep.find((v) => v.id === c.mine.save.activeVer) ?? keep[0]
  if (active) { save.versions = keep; save.activeVer = active.id; save.furniture = active.furniture }
  return { data: { rec, save }, planChanged }
}
