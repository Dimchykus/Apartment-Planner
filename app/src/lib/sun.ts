// Where the sun stands for a place, a day and a clock time, and when its light really reaches the floor of each room.
// Plan axes: x = right, z = down on the plan. `north` = direction of north, in degrees clockwise from "up" on the plan.
import { CEILING, insetRoom, m, openingsOf, PX_PER_M, type Pt, type Room, type Wall } from '../plan'

export type Place = { id: string; label: string; lat: number; lon: number; utc?: number /* fixed hours from UTC; without it Ukrainian time with summer time */ }
export const PLACES: Place[] = [
  { id: 'kyiv', label: 'Kyiv', lat: 50.45, lon: 30.52 }, { id: 'lviv', label: 'Lviv', lat: 49.84, lon: 24.03 }, { id: 'odesa', label: 'Odesa', lat: 46.48, lon: 30.73 },
  { id: 'kharkiv', label: 'Kharkiv', lat: 49.99, lon: 36.23 }, { id: 'dnipro', label: 'Dnipro', lat: 48.46, lon: 35.05 }, { id: 'vinnytsia', label: 'Vinnytsia', lat: 49.23, lon: 28.47 },
  { id: 'ivano', label: 'Ivano-Frankivsk', lat: 48.92, lon: 24.71 }, { id: 'uzhhorod', label: 'Uzhhorod', lat: 48.62, lon: 22.29 }, { id: 'poltava', label: 'Poltava', lat: 49.59, lon: 34.55 },
]
/** `day` is "MM-DD" of the current year. */
export type SunQuery = { place: Place; day: string; hour: number }
export type SunPos = { alt: number; az: number } // degrees; azimuth clockwise from north

const D = Math.PI / 180
const YEAR = new Date().getFullYear()
const lastSunday = (month: number) => { const d = new Date(Date.UTC(YEAR, month + 1, 0)); return Date.UTC(YEAR, month, d.getUTCDate() - d.getUTCDay(), 1) } // clocks change at 01:00 UTC
const midnight = (day: string) => { const [mo, d] = day.split('-').map(Number); return Date.UTC(YEAR, mo - 1, d) }
/** Hours the clock is ahead of UTC. */
export function clockOffset(p: Place, day: string): number {
  if (p.utc !== undefined) return p.utc
  const noon = midnight(day) + 10 * 3.6e6
  return noon >= lastSunday(2) && noon < lastSunday(9) ? 3 : 2
}

export function sunPosition({ place, day, hour }: SunQuery): SunPos {
  const n = (midnight(day) + (hour - clockOffset(place, day)) * 3.6e6) / 864e5 - 10957.5 // days since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * n) * D, L = 280.459 + 0.98564736 * n
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D, eps = (23.439 - 0.00000036 * n) * D
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam))
  const H = ((280.46062 + 360.98564737 * n + place.lon) % 360) * D - ra, la = place.lat * D
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H))
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H))
  return { alt: alt / D, az: ((az / D) % 360 + 360) % 360 }
}

/** Unit vector from the flat towards the sun: [x, up, z]. */
export function sunVector({ alt, az }: SunPos, north: number): [number, number, number] {
  const a = (az + north) * D, c = Math.cos(alt * D)
  return [Math.sin(a) * c, Math.sin(alt * D), -Math.cos(a) * c]
}

/** Clock hours of sunrise and sunset (null in polar day / night), and the highest point of the day. */
export function sunDay(place: Place, day: string) {
  let rise: number | null = null, set: number | null = null, noon = 12, top = -90, prev = sunPosition({ place, day, hour: 0 }).alt
  for (let i = 1; i <= 1440; i++) {
    const hour = i / 60, a = sunPosition({ place, day, hour }).alt
    if (prev < -0.833 && a >= -0.833) rise ??= hour
    if (prev >= -0.833 && a < -0.833) set = hour
    if (a > top) { top = a; noon = hour }
    prev = a
  }
  return { rise, set, noon, top }
}

const WORDS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
export const LONG: Record<string, string> = { N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west' }
export const compass = (deg: number) => WORDS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]
export const clock = (h: number) => { const t = Math.round(h * 60); return String(Math.floor(t / 60) % 24 + (t === 1440 ? 24 : 0)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0') }

const inside = (x: number, z: number, p: [number, number][]) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, zi] = p[i], [xj, zj] = p[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c } return c }

type Sides = Record<string, [string | null, string | null]> // rooms on both sides of a wall (wallSides), null = outside
type Plan = { rooms: Room[]; walls: Wall[]; nodes: Record<string, Pt>; sides: Sides; closed: (wall: string, i: number) => boolean }
/** Is there a clear line from a point in the flat to the sun? Walls let it through only where they have a window, a railing or an open door; the ceiling covers every room. */
export function tracer({ rooms, walls, nodes, sides, closed }: Plan) {
  const segs = walls.flatMap((w) => {
    const A = nodes[w.a], B = nodes[w.b], L = A && B ? Math.hypot(B[0] - A[0], B[1] - A[1]) : 0
    if (L < 1) return []
    const holes = openingsOf(w, nodes).filter((o) => o.kind === 'window' || o.glass || (!!sides[w.id]?.[0] && !!sides[w.id]?.[1] && !closed(w.id, o.i ?? 0))) // the entrance leads to the stairs, not to daylight
      .map((o) => ({ from: m(o.from), to: m(o.to), y0: o.sill, y1: o.top }))
    return [{ ax: m(A[0]), az: m(A[1]), ux: (B[0] - A[0]) / L, uz: (B[1] - A[1]) / L, L: L / PX_PER_M, holes }]
  })
  const covers = rooms.map((r) => r.nodes.map((id) => [m(nodes[id][0]), m(nodes[id][1])] as [number, number]))
  return (x: number, y: number, z: number, [dx, dy, dz]: [number, number, number]) => {
    const h = Math.hypot(dx, dz)
    if (dy <= 0.01) return false
    const ux = dx / (h || 1), uz = dz / (h || 1), rise = dy / (h || 1e-6), out = (CEILING - y) / rise // distance at which the ray is as high as the ceiling
    if (covers.some((p) => inside(x + ux * out, z + uz * out, p))) return false
    for (const s of segs) {
      const det = ux * -s.uz + uz * s.ux
      if (Math.abs(det) < 1e-6) continue
      const rx = s.ax - x, rz = s.az - z, t = (rx * -s.uz + rz * s.ux) / det, k = (ux * rz - uz * rx) / det
      if (t < 0.01 || t > out || k < 0 || k > s.L) continue
      const hy = y + t * rise
      if (!s.holes.some((o) => k > o.from && k < o.to && hy > o.y0 && hy < o.y1)) return false
    }
    return true
  }
}

export type RoomSun = { id: string; name: string; spans: [number, number][]; total: number }
/** Times at which direct sun reaches the floor (or table height) of every room on that day. Furniture, curtains and neighbouring houses are not counted. */
export function sunnyHours(plan: Plan, place: Place, day: string, north: number): RoomSun[] {
  const clear = tracer(plan), STEP = 0.25
  const steps = Array.from({ length: 24 / STEP }, (_, i) => { const hour = (i + 0.5) * STEP, p = sunPosition({ place, day, hour }); return { from: i * STEP, v: p.alt > 1.5 ? sunVector(p, north) : null } })
  return plan.rooms.filter((r) => !r.skip).map((r) => {
    const poly = insetRoom(r, plan.nodes).map(([x, y]) => [m(x), m(y)] as [number, number]), xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]), pts: [number, number][] = []
    for (let x = Math.min(...xs) + 0.15; x < Math.max(...xs); x += 0.35) for (let z = Math.min(...zs) + 0.15; z < Math.max(...zs); z += 0.35) if (inside(x, z, poly)) pts.push([x, z])
    const spans: [number, number][] = []
    for (const s of steps) {
      if (!s.v || !pts.some(([x, z]) => clear(x, 0.02, z, s.v!) || clear(x, 0.75, z, s.v!))) continue
      const last = spans[spans.length - 1]
      if (last && Math.abs(last[1] - s.from) < 1e-6) last[1] = s.from + STEP; else spans.push([s.from, s.from + STEP])
    }
    return { id: r.id, name: r.name, spans, total: spans.reduce((a, [f, t]) => a + t - f, 0) }
  })
}

/** Which way the windows of a room look (degrees from north), largest opening first. */
export function facing(room: Room, walls: Wall[], nodes: Record<string, Pt>, sides: Sides, north: number): number | null {
  let best = 0, dir: number | null = null
  for (const w of walls) {
    const sd = sides[w.id]
    if (!sd || (sd[0] !== room.id && sd[1] !== room.id) || (sd[0] && sd[1])) continue // only walls between this room and the outside
    const A = nodes[w.a], B = nodes[w.b], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, out = sd[0] === room.id ? -1 : 1
    const area = openingsOf(w, nodes).filter((o) => o.kind === 'window' || o.glass).reduce((a, o) => a + (o.to - o.from) * (o.top - o.sill), 0)
    if (area > best) { best = area; const nx = (-(B[1] - A[1]) / L) * out, nz = ((B[0] - A[0]) / L) * out; dir = (Math.atan2(nx, -nz) / D - north + 720) % 360 }
  }
  return dir
}
