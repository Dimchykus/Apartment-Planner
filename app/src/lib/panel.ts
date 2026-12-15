// The electrical panel: devices on DIN rails, what feeds what, and the checks an electrician would do. Pure data, no rendering.
// The order matters, as on a real rail (left to right, row by row): a breaker is protected by the closest RCD before it, and everything after
// the inverter switch lives on the inverter.
export type DevKind = 'switch' | 'meter' | 'spd' | 'relay' | 'rcd' | 'mcb' | 'rcbo' | 'changeover' | 'contactor' | 'blank'
export type Device = {
  id: string; kind: DevKind; label: string; amps: number; poles: 1 | 2 | 3 | 4
  curve?: 'B' | 'C' | 'D'
  ma?: number        // RCD / RCBO: leakage current that trips it
  mm2?: number       // breakers: cross-section of the cable that leaves from here
  keys?: string[]    // breakers: what the cable feeds ("light:r1", "sockets:r4", "washer" …, see lib/nets.ts)
}
export type Feed = { id: string; label: string; cores: number; mm2: number }
export type Panel = { slots: number /* modules per row */; rows: Device[][]; feeds: Feed[] /* cables that come in from outside */ }
export type Inverter = { kw: number; batteries: number; kwh: number /* of one battery */; avgW: number /* average load while the power is out */ }

export const DEVICES: Record<DevKind, { label: string; short: string; hint: string; amps: number[]; poles: (1 | 2 | 3 | 4)[]; def: Partial<Device> }> = {
  switch: { label: 'Main switch', short: 'MAIN', hint: 'Switches the whole flat off', amps: [25, 32, 40, 50, 63, 80], poles: [2, 4], def: { amps: 50, poles: 2, label: 'Main switch' } },
  meter: { label: 'Energy meter', short: 'kWh', hint: 'Usually on the landing; add it if yours is inside', amps: [60, 80], poles: [2, 4], def: { amps: 60, poles: 2, label: 'Meter' } },
  spd: { label: 'Surge protector', short: 'SPD', hint: 'Lightning and switching surges', amps: [20, 40], poles: [2, 4], def: { amps: 40, poles: 2, label: 'Surge protector' } },
  relay: { label: 'Voltage relay', short: 'V', hint: 'Cuts the flat off when the voltage is too low or too high', amps: [32, 40, 50, 63], poles: [2], def: { amps: 63, poles: 2, label: 'Voltage relay' } },
  rcd: { label: 'RCD', short: 'RCD', hint: 'Protects people: trips on leakage. Covers the breakers after it', amps: [25, 40, 63, 80], poles: [2, 4], def: { amps: 63, poles: 2, ma: 30, label: 'RCD' } },
  mcb: { label: 'Breaker', short: 'MCB', hint: 'One breaker = one cable into the flat', amps: [6, 10, 13, 16, 20, 25, 32, 40, 50], poles: [1, 2, 3], def: { amps: 16, poles: 1, curve: 'C', mm2: 2.5, label: 'Spare', keys: [] } },
  rcbo: { label: 'RCBO', short: 'RCBO', hint: 'Breaker and RCD in one, for a line of its own', amps: [10, 16, 20, 25, 32], poles: [2], def: { amps: 16, poles: 2, curve: 'C', ma: 30, mm2: 2.5, label: 'Spare', keys: [] } },
  changeover: { label: 'Grid / inverter switch', short: 'I-0-II', hint: 'Everything after it lives on the inverter; position II feeds it from the grid directly', amps: [25, 32, 40, 63], poles: [2, 4], def: { amps: 40, poles: 2, label: 'Inverter / grid' } },
  contactor: { label: 'Contactor', short: 'KM', hint: '"Leaving home" button, night tariff', amps: [20, 25, 40], poles: [1, 2], def: { amps: 25, poles: 2, label: 'Contactor' } },
  blank: { label: 'Free place', short: '', hint: 'Keeps a module free for later', amps: [0], poles: [1, 2, 3, 4], def: { amps: 0, poles: 1, label: 'Free' } },
}
/** Width on the rail in modules (17.5 mm each). */
export const modules = (d: Pick<Device, 'kind' | 'poles'>) => (d.kind === 'relay' ? 3 : d.kind === 'meter' ? (d.poles > 2 ? 7 : 4) : d.kind === 'changeover' ? (d.poles > 2 ? 7 : 4) : d.poles)
export const isBreaker = (d: Device) => d.kind === 'mcb' || d.kind === 'rcbo'
export const VOLTS = 230
/** The biggest breaker each copper cable in a wall may have. */
export const MAX_AMPS: Record<number, number> = { 1.5: 16, 2.5: 20, 4: 25, 6: 32, 10: 50, 16: 63, 25: 80 }
export const SECTIONS = [1.5, 2.5, 4, 6, 10, 16, 25]
/** L, N and PE; three-phase breakers get five cores. */
export const coresOf = (d: Device) => (d.poles > 2 ? 5 : 3)
export const devId = () => 'd' + Math.random().toString(36).slice(2, 8)
export const newDevice = (kind: DevKind, p: Partial<Device> = {}): Device => ({ id: devId(), kind, label: '', amps: 16, poles: 1, ...structuredClone(DEVICES[kind].def), ...p })

export type Place = { no: number /* 1, 2, 3 … in rail order */; backup: boolean; rcd: Device | null; row: number; i: number }
/** Number, protecting RCD and source of every device. */
export function wiringOf(p: Panel): Map<string, Place> {
  const out = new Map<string, Place>()
  let no = 0, backup = false, rcd: Device | null = null
  p.rows.forEach((r, row) => r.forEach((d, i) => {
    if (d.kind === 'changeover') { backup = true; rcd = null }
    if (d.kind === 'switch') { backup = false; rcd = null }
    if (d.kind === 'rcd') rcd = d
    out.set(d.id, { no: d.kind === 'blank' ? 0 : ++no, backup, rcd: d.kind === 'rcd' ? null : rcd, row, i })
  }))
  return out
}
export const allDevices = (p: Panel) => p.rows.flat()
export const rowUse = (r: Device[]) => r.reduce((s, d) => s + modules(d), 0)

// ── editing: every function returns a new panel
export const patchDevice = (p: Panel, id: string, q: Partial<Device>): Panel => ({ ...p, rows: p.rows.map((r) => r.map((d) => (d.id === id ? { ...d, ...q } : d))) })
export const removeDevice = (p: Panel, id: string): Panel => ({ ...p, rows: p.rows.map((r) => r.filter((d) => d.id !== id)) })
/** Puts a device (new or from anywhere in the panel) before position `at` of a row. */
export function placeDevice(p: Panel, d: Device, row: number, at: number): Panel {
  const from = p.rows[row]?.findIndex((q) => q.id === d.id) ?? -1
  const rows = removeDevice(p, d.id).rows.map((r) => [...r])
  if (!rows[row]) return p
  rows[row].splice(from >= 0 && from < at ? at - 1 : at, 0, d)
  return { ...p, rows }
}
/** One step left or right; past the end of a row it goes on to the next one. */
export function stepDevice(p: Panel, id: string, dir: 1 | -1): Panel {
  const w = wiringOf(p).get(id)
  if (!w) return p
  const d = p.rows[w.row][w.i], to = w.i + dir
  if (to >= 0 && to < p.rows[w.row].length) return placeDevice(p, d, w.row, dir > 0 ? to + 1 : to)
  const r = w.row + dir
  return p.rows[r] ? placeDevice(p, d, r, dir > 0 ? 0 : p.rows[r].length) : p
}
/** Adds a device to the first row from `row` on that has room for it, or to a new row. */
export function addDevice(p: Panel, d: Device, row = 0): Panel {
  let r = p.rows.findIndex((q, i) => i >= row && rowUse(q) + modules(d) <= p.slots)
  const rows = p.rows.map((q) => [...q])
  if (r < 0) { rows.push([]); r = rows.length - 1 }
  rows[r].push(d)
  return { ...p, rows }
}
/** "What does this breaker feed": a thing hangs on one breaker only, so it leaves the other one. */
export const setKeys = (p: Panel, id: string, keys: string[]): Panel => ({ ...p, rows: p.rows.map((r) => r.map((d) => (d.id === id ? { ...d, keys } : d.keys ? { ...d, keys: d.keys.filter((k) => !keys.includes(k)) } : d))) })

// ── automatic panel
/** Breaker and cable of an inverter of this power (it also charges the battery, hence the margin). */
export function inverterLine(kw: number): { amps: number; mm2: number } {
  const amps = DEVICES.switch.amps.find((a) => a >= ((kw * 1000) / VOLTS) * 1.3) ?? 80
  return { amps, mm2: SECTIONS.find((q) => MAX_AMPS[q] >= amps) ?? 25 }
}
/** Real sizes, metres: width, height, depth. Deye SUN-(3.6-6)K-SG03LP1 and Deye RW-L5.1; other powers and capacities are only roughly that big (`model` is null). */
export type Unit = { model: string | null; w: number; h: number; d: number }
export const inverterUnit = (i: Inverter): Unit => (i.kw > 6 ? { model: null, w: 0.42, h: 0.66, d: 0.25 } : { model: i.kw === 5 ? 'Deye SUN-5K-SG03LP1' : null, w: 0.33, h: 0.58, d: 0.232 })
export const batteryUnit = (i: Inverter): Unit => (i.kwh === 5.1 ? { model: 'Deye RW-L5.1', w: 0.42, h: 0.68, d: 0.16 } : i.kwh < 5 ? { model: null, w: 0.42, h: 0.4, d: 0.16 } : { model: null, w: 0.48, h: 0.8, d: 0.25 })
/** Cable from the inverter back to the panel: L and N only, its earth comes with the cable that feeds it. */
export const inverterBack = (kw: number) => `2×${inverterLine(kw).mm2}`
/** How long the batteries last, hours (a tenth always stays in them, another tenth is lost in the inverter). */
export const autonomy = (i: Inverter) => (i.batteries * i.kwh * 1000 * 0.81) / Math.max(20, i.avgW)
export type Need = { key: string; label: string; points: number; small?: boolean /* a room with one or two sockets: shares a breaker */; calm?: boolean /* lighting of bedrooms, hall and bathroom: the second lighting line */ }
const LINES: Record<string, Partial<Device>> = {
  hob: { amps: 32, mm2: 6 }, oven: { amps: 16, mm2: 2.5 }, ac: { amps: 16, mm2: 2.5 }, boiler: { amps: 16, mm2: 2.5 }, vent: { amps: 6, curve: 'B', mm2: 1.5 },
}
const WET = ['washer', 'dryer', 'dish', 'bath', 'vent', 'kitchen'], HEAVY = ['hob', 'oven', 'ac', 'boiler']
/** One breaker for a whole room: "room:<id>" feeds everything in it that has no breaker of its own. */
export type RoomLine = { ids: string[]; label: string; watts: number; bath: boolean }
/** What runs at once, roughly: the biggest thing and a third of the rest. */
export const demand = (w: number[]) => { const l = [...w].sort((a, b) => b - a); return (l[0] ?? 0) + 0.3 * l.slice(1).reduce((s, v) => s + v, 0) }
export const isRoomKey = (k: string) => k.startsWith('room:')
export const isWetKey = (k: string) => WET.includes(k)
/** "heat:<room>": the floor heating of a room, behind its thermostat. */
export const isHeatKey = (k: string) => k.startsWith('heat:')
/** Big loads: on their own RCD, away from the sockets. */
const isHeavy = (k: string) => HEAVY.includes(k) || isHeatKey(k)
/** What is worth keeping alive in a blackout. */
export const isBackupKey = (k: string) => k.startsWith('light:') || k.startsWith('sockets:') || isRoomKey(k) || k === 'net' || k === 'fridge'
const join = (l: string[]) => l.join(', ')
const breaker = (label: string, keys: string[], p: Partial<Device> = {}) => newDevice('mcb', { id: 'c-' + keys[0], label, keys, ...p })

const atsAmps = (i: Inverter) => (inverterLine(i.kw).amps > 40 ? 63 : 40)
/** Splits a flat list of devices into rows; a group starts on a new row if it does not fit whole. */
function fill(groups: Device[][], slots: number): Device[][] {
  const rows: Device[][] = [[]]
  for (const g of groups) {
    if (rowUse(rows.at(-1)!) && rowUse(rows.at(-1)!) + rowUse(g) > slots) rows.push([])
    for (const d of g) { if (rowUse(rows.at(-1)!) + modules(d) > slots) rows.push([]); rows.at(-1)!.push(d) }
  }
  return rows
}

/** Breaker for the inverter and a voltage relay of its own between the two. */
const toInverter = (i: Inverter) => { const l = inverterLine(i.kw); return [breaker('To the inverter', ['inverter'], l), newDevice('relay', { id: 'relay-inv', label: 'Voltage relay: inverter', amps: DEVICES.relay.amps.find((a) => a > l.amps) ?? 63 })] }

/** Never on a room's breaker. */
const OWN_LINE = ['hob', 'oven', 'boiler']
export const ownLine = (k: string) => OWN_LINE.includes(k) || isHeatKey(k)
/** One breaker per room. Only the hob, the oven and the water heater keep lines of their own: a room's cable cannot carry them as well, and they would empty the battery. */
function roomPanel(rooms: RoomLine[], needs: Need[], inverter: Inverter | null, slots: number): Panel {
  const line = (r: RoomLine) => { const amps = [16, 20].find((a) => a >= r.watts / VOLTS) ?? 20; return breaker(r.label, r.ids.map((id) => 'room:' + id), { amps, mm2: 2.5 }) } // sockets and 2.5 mm² do not go higher
  const heavy = needs.filter((n) => ownLine(n.key)).map((n) => breaker(n.label, [n.key], LINES[n.key]))
  const dry = rooms.filter((r) => !r.bath), wet = rooms.filter((r) => r.bath)
  const groups: Device[][] = [
    [newDevice('switch', { id: 'main' }), newDevice('spd', { id: 'spd' }), newDevice('relay', { id: 'relay' }), ...(inverter ? toInverter(inverter) : [])],
    heavy.length ? [newDevice('rcd', { id: 'rcd-heavy', label: 'RCD big appliances' }), ...heavy] : [],
    [...(inverter ? [newDevice('changeover', { id: 'ats', label: 'Inverter / 0 / grid', amps: 63 })] : []), ...(dry.length ? [newDevice('rcd', { id: 'rcd-rooms', label: 'RCD rooms' }), ...dry.map(line)] : []), ...(wet.length ? [newDevice('rcd', { id: 'rcd-wet', label: 'RCD bathroom' }), ...wet.map(line)] : [])],
  ]
  return { slots, rows: fill(groups.filter((g) => g.length), slots), feeds: [{ id: 'mains', label: 'Mains from the landing', cores: 3, mm2: 10 }] }
}

/** A sensible panel for what is in the flat: lighting, sockets by room, wet rooms and big appliances on their own RCDs, the inverter part last. */
export function autoPanel(needs: Need[], inverter: Inverter | null, byRoom: RoomLine[] | null = null, slots = 12): Panel {
  if (byRoom) return roomPanel(byRoom, needs, inverter, slots)
  const of = (f: (n: Need) => boolean) => needs.filter(f)
  const lights = of((n) => n.key.startsWith('light:')), sockets = of((n) => n.key.startsWith('sockets:'))
  const lightLines = [lights.filter((n) => !n.calm), lights.filter((n) => n.calm)].filter((l) => l.length)
    .map((l) => breaker('Lights: ' + join(l.map((n) => n.label)), l.map((n) => n.key), { amps: 10, curve: 'B', mm2: 1.5 }))
  const small = sockets.filter((n) => n.small), big = sockets.filter((n) => !n.small)
  const socketLines = [...big.map((n) => breaker('Sockets: ' + n.label, [n.key])), ...(small.length ? [breaker('Sockets: ' + join(small.map((n) => n.label)), small.map((n) => n.key))] : [])]
  const line = (n: Need) => breaker(n.label, [n.key], LINES[n.key])
  const alive = of((n) => n.key === 'fridge' || n.key === 'net').map(line), wet = of((n) => isWetKey(n.key)).map(line), heavy = of((n) => isHeavy(n.key)).map(line)
  const rcd = (id: string, label: string, p: Partial<Device> = {}) => newDevice('rcd', { id, label, ...p })
  const head = [newDevice('switch', { id: 'main' }), newDevice('spd', { id: 'spd' }), newDevice('relay', { id: 'relay' })]
  const rooms = [...socketLines, ...alive]
  const groups: Device[][] = inverter
    ? [head, toInverter(inverter), wet.length ? [rcd('rcd-wet', 'RCD kitchen, bath'), ...wet] : [], heavy.length ? [rcd('rcd-heavy', 'RCD big appliances'), ...heavy] : [],
      [newDevice('changeover', { id: 'ats', amps: atsAmps(inverter) }), rcd('rcd-rooms', 'RCD backup', { amps: atsAmps(inverter) }), ...lightLines, ...rooms]]
    : [[...head, ...lightLines], rooms.length ? [rcd('rcd-rooms', 'RCD sockets'), ...rooms] : [], wet.length ? [rcd('rcd-wet', 'RCD kitchen, bath'), ...wet] : [], heavy.length ? [rcd('rcd-heavy', 'RCD big appliances'), ...heavy] : []]
  return { slots, rows: fill(groups.filter((g) => g.length), slots), feeds: [{ id: 'mains', label: 'Mains from the landing', cores: 3, mm2: 10 }] }
}

/** Things in the flat that hang on no breaker get one: next to its kind, behind the same RCD if the row has room, otherwise with an RCD of its own. */
export function connectNeeds(p: Panel, needs: Need[]): Panel {
  const group = (k: string) => (isWetKey(k) ? 'wet' : isHeavy(k) ? 'heavy' : k.startsWith('light:') ? 'light' : 'room')
  return needs.filter((n) => !allDevices(p).some((d) => d.keys?.includes(n.key))).reduce((q, n) => {
    const g = group(n.key), name = (g === 'light' ? 'Lights: ' : n.key.startsWith('sockets:') ? 'Sockets: ' : '') + n.label
    const line = { label: name, keys: [n.key], ...(g === 'light' ? { amps: 10, curve: 'B' as const, mm2: 1.5 } : LINES[n.key]) }, w = wiringOf(q)
    const kin = allDevices(q).filter((d) => isBreaker(d) && d.keys?.some((k) => group(k) === g) && (g === 'light' || w.get(d.id)!.rcd) && rowUse(q.rows[w.get(d.id)!.row]) < q.slots).at(-1)
    if (kin) { const at = w.get(kin.id)!; return placeDevice(q, newDevice('mcb', line), at.row, at.i + 1) }
    return addDevice(q, g === 'light' ? newDevice('mcb', line) : newDevice('rcbo', { ...line, amps: Math.max(10, line.amps ?? 16) }))
  }, p)
}

/** The user's own panel gets an inverter: a breaker that feeds it, and at the end its switch, an RCD and the circuits worth keeping alive. */
export function withInverter(p: Panel, inv: Inverter): Panel {
  if (allDevices(p).some((d) => d.kind === 'changeover')) return p
  const move = allDevices(p).filter((d) => isBreaker(d) && d.keys?.length && d.keys.every(isBackupKey))
  const was = wiringOf(p), covers = (d: Device, l: Device[]) => l.some((b) => isBreaker(b) && was.get(b.id)!.rcd === d), stay = allDevices(p).filter((d) => !move.includes(d))
  const idle = stay.filter((d) => d.kind === 'rcd' && covers(d, move) && !covers(d, stay)) // everything it protected has moved to the inverter
  const rows = p.rows.map((r) => r.filter((d) => stay.includes(d) && !idle.includes(d))).filter((r) => r.length)
  const [feed, relay] = toInverter(inv), fed = addDevice({ ...p, rows }, feed)
  // the new breaker must not sit behind an RCD that happens to be before it: right after the main devices is the place
  const line = allDevices(fed).find((d) => d.keys?.includes('inverter'))!, first = fed.rows[0], cut = first.findIndex((d) => d.kind === 'rcd')
  const there = cut >= 0 ? placeDevice(fed, line, 0, cut) : fed, w = wiringOf(there).get(line.id)!
  const placed = rowUse(there.rows[w.row]) + modules(relay) <= p.slots ? placeDevice(there, relay, w.row, w.i + 1) : addDevice(there, relay)
  return { ...placed, rows: [...placed.rows.filter((r) => r.length), ...fill([[newDevice('changeover', { id: 'ats', amps: atsAmps(inv) }), newDevice('rcd', { label: 'RCD backup', amps: atsAmps(inv) }), ...move]], p.slots)] }
}
export const withoutInverter = (p: Panel): Panel => ({ ...p, rows: p.rows.map((r) => r.filter((d) => d.kind !== 'changeover' && d.id !== 'relay-inv' && !d.keys?.includes('inverter'))).filter((r) => r.length) })
/** Moves a breaker into or out of the part that lives on the inverter. */
export function setBackup(p: Panel, id: string, on: boolean): Panel {
  const w = wiringOf(p), d = allDevices(p).find((q) => q.id === id), ats = allDevices(p).find((q) => q.kind === 'changeover')
  if (!d || !ats || w.get(id)!.backup === on) return p
  if (on) return addDevice(removeDevice(p, id), d, w.get(ats.id)!.row)
  // out: to the end of the last row before the inverter part, or just before its switch
  const at = w.get(ats.id)!
  for (let r = at.row - 1; r >= 0; r--) if (rowUse(p.rows[r]) + modules(d) <= p.slots) return placeDevice(p, d, r, p.rows[r].length)
  return placeDevice(p, d, at.row, at.i)
}

// ── checks
export type Load = { watts: number; len: number /* longest way from the panel, m */; points: number }
export type Issue = { level: 'bad' | 'tip'; text: string; dev?: string }
/** Voltage lost on the way to the farthest point, in %. */
export const dropOf = (l: Load, mm2: number) => ((2 * l.len * (l.watts / VOLTS) * 0.0175) / mm2 / VOLTS) * 100

export function checkPanel(p: Panel, loads: Map<string, Load>, inverter: Inverter | null, unserved: string[] = []): Issue[] {
  const out: Issue[] = [], w = wiringOf(p), all = allDevices(p), bad = (text: string, dev?: string) => out.push({ level: 'bad', text, dev }), tip = (text: string, dev?: string) => out.push({ level: 'tip', text, dev })
  const main = all.find((d) => d.kind === 'switch'), feed = p.feeds[0]
  if (!main) bad('There is no main switch.')
  else {
    if (all.slice(0, all.indexOf(main)).some((d) => isBreaker(d) || d.kind === 'rcd')) bad('The main switch has to stand before the RCDs and breakers.', main.id)
    if (feed && main.amps > (MAX_AMPS[feed.mm2] ?? 0)) bad(`Main switch ${main.amps} A is too big for the ${feed.mm2} mm² mains cable.`, main.id)
  }
  p.rows.forEach((r, i) => { if (rowUse(r) > p.slots) bad(`Row ${i + 1} needs ${rowUse(r)} modules, it has ${p.slots}.`, r.at(-1)?.id) })
  const ats = all.find((d) => d.kind === 'changeover'), behind = all.filter((d) => isBreaker(d) && w.get(d.id)!.backup)
  for (const d of all) {
    const q = w.get(d.id)!
    if (isBreaker(d)) {
      if (!d.keys?.length) continue
      const mm2 = d.mm2 ?? 2.5, l = loads.get(d.id), rcd = d.kind === 'rcbo' ? d : q.rcd
      if (d.amps > (MAX_AMPS[mm2] ?? 0)) bad(`"${d.label}": a ${d.amps} A breaker does not protect a ${mm2} mm² cable (${MAX_AMPS[mm2]} A at most).`, d.id)
      if (l && l.watts / VOLTS > d.amps * 1.01) bad(`"${d.label}": the load is about ${Math.round(l.watts / VOLTS)} A, the breaker is ${d.amps} A.`, d.id)
      if (l && dropOf(l, mm2) > (d.keys.every((k) => k.startsWith('light:')) ? 3 : 5)) bad(`"${d.label}": ${dropOf(l, mm2).toFixed(1)} % of the voltage is lost on the way, take a thicker cable.`, d.id)
      if (d.keys.some((k) => isWetKey(k) || isRoomKey(k) || isHeatKey(k) || k === 'boiler') && (!rcd || (rcd.ma ?? 30) > 30)) bad(`"${d.label}": sockets, wet rooms and floor heating need an RCD of 30 mA or less.`, d.id)
      else if (!rcd && d.keys.some((k) => k.startsWith('sockets:'))) bad(`"${d.label}": sockets need an RCD.`, d.id)
    }
    if (d.kind === 'rcd') {
      const mine = all.filter((b) => isBreaker(b) && w.get(b.id)!.rcd?.id === d.id)
      const up = q.backup ? all.find((b) => b.keys?.includes('inverter'))?.amps ?? 0 : main?.amps ?? 0
      if (!mine.length) tip(`"${d.label}" protects nothing: put breakers after it.`, d.id)
      else if (d.amps < up && d.amps < mine.reduce((s, b) => s + b.amps, 0)) bad(`"${d.label}": ${d.amps} A is less than what can flow through it, take a bigger one.`, d.id)
    }
  }
  if (inverter) {
    if (!ats) bad('The inverter has no switch in the panel: nothing is connected to its output.')
    if (!all.some((d) => d.keys?.includes('inverter'))) bad('No breaker feeds the inverter from the grid.')
    const watts = behind.reduce((s, d) => s + (loads.get(d.id)?.watts ?? 0), 0)
    if (watts > inverter.kw * 1000) tip(`Everything on the inverter at once is about ${(watts / 1000).toFixed(1)} kW, it gives ${inverter.kw} kW: do not run it all together, or move a circuit to the grid.`)
    if (ats && !behind.length) tip('No circuit is on the inverter yet.', ats.id)
  } else if (ats) bad('There is a grid / inverter switch but no inverter.', ats.id)
  if (unserved.length) bad('Not connected to any breaker: ' + unserved.join(', ') + '.')
  return out
}
