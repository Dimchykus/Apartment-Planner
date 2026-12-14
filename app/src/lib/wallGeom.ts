import { rooms, CEILING, m, PX_PER_M, insetRoom, openingsOf, type Wall, type Pt } from '../plan'

export type Box = { cx: number; cz: number; len: number; thick: number; ang: number; y0: number; y1: number; wall: string }

/** Wall pieces between / above / below the openings of one wall (the windows and doors themselves are drawn by <Openings/>). */
export function wallBoxes(w: Wall, nodes: Record<string, Pt>): Box[] {
  const [ax, ay] = nodes[w.a], [bx, by] = nodes[w.b]
  const L = Math.hypot(bx - ax, by - ay)
  if (L < 1) return []
  const ang = Math.atan2(by - ay, bx - ax)
  const ux = (bx - ax) / L, uy = (by - ay) / L
  const ext = w.thick / 2 - 0.003 * PX_PER_M // extend to close corners, a hair short of the far face of the other wall, so that the two never flicker
  const mk = (s: number, e: number, y0: number, y1: number): Box => {
    const mid = (s + e) / 2
    return { cx: m(ax + ux * mid), cz: m(ay + uy * mid), len: m(e - s), thick: m(w.thick), ang, y0, y1, wall: w.id }
  }
  const ops = openingsOf(w, nodes).filter((o) => o.to - o.from > 10).sort((p, q) => p.from - q.from)
  const out: Box[] = []
  let cur = -ext
  for (const q of ops) {
    // an open side takes the corner of the wall with it, otherwise a post would stay there
    const o = q.rail ? { ...q, from: q.from < 2 ? -ext : q.from, to: q.to > L - 2 ? L + ext : q.to } : q
    if (o.from > cur) out.push(mk(cur, o.from, 0, CEILING))
    if (o.sill > 0) out.push(mk(o.from, o.to, 0, o.sill))
    if (o.top < CEILING) out.push(mk(o.from, o.to, o.top, CEILING))
    cur = o.to
  }
  if (cur < L + ext) out.push(mk(cur, L + ext, 0, CEILING))
  return out
}

/** Which room is on each side of every wall (+normal, -normal), so each side can have its own colour. */
export function wallSides(walls: Wall[], nodes: Record<string, Pt>): Record<string, [string | null, string | null]> {
  const polys = rooms.map((r) => ({ id: r.id, poly: insetRoom(r, nodes).map(([x, y]) => [m(x), m(y)] as [number, number]) }))
  const inPoly = (p: [number, number], poly: [number, number][]) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c } return c }
  const out: Record<string, [string | null, string | null]> = {}
  for (const w of walls) {
    const A = nodes[w.a], B = nodes[w.b], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1
    const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, d = w.thick / 2 + 0.25 * PX_PER_M
    const at = (sg: number): [number, number] => [m(mx - uy * sg * d), m(my + ux * sg * d)]
    const pick = (sg: number) => polys.find((q) => inPoly(at(sg), q.poly))?.id ?? null
    out[w.id] = [pick(1), pick(-1)]
  }
  return out
}
