// Fast logic & state regression tests (runs in Node via Vite's SSR module loader, no browser needed).
import assert from 'node:assert/strict'
import { createServer } from 'vite'

// Minimal browser globals for store.ts / uiStore.ts
const ls = new Map()
globalThis.localStorage = {
  getItem: (k) => (ls.has(k) ? ls.get(k) : null),
  setItem: (k, v) => { ls.set(k, String(v)) },
  removeItem: (k) => { ls.delete(k) },
  clear: () => { ls.clear() },
}
globalThis.location = { hash: '', search: '', origin: 'http://localhost:5173', pathname: '/' }
globalThis.matchMedia = () => ({ matches: false })

const server = await createServer({
  root: new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
  logLevel: 'error',
  server: { middlewareMode: true },
})

let passed = 0
let failed = 0
function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return // ONLY=Life runs just those
  try {
    fn()
    console.log('  PASS', name)
    passed++
  } catch (e) {
    console.error('  FAIL', name, '\n      ', e.message)
    failed++
  }
}

try {
  const storeMod = await server.ssrLoadModule('/src/store.ts')
  const planMod = await server.ssrLoadModule('/src/plan.ts')
  const catMod = await server.ssrLoadModule('/src/catalog.ts')
  const autoMod = await server.ssrLoadModule('/src/autofurnish.ts')
  const dimsMod = await server.ssrLoadModule('/src/Dims.tsx')

  const { FLATS, BUILTIN_IDS } = await server.ssrLoadModule('/src/flats.ts')
  const { EXAMPLE_FLATS } = await server.ssrLoadModule('/scripts/fixtures/exampleFlats.ts')

  const { useStore } = storeMod
  const { openingsOf, insetRoom, doorSwing } = planMod
  const { CATALOG, isWallMounted } = catMod
  const { misplacedReason, overflowZones, fitFurn } = autoMod
  const { roomSize, itemWallDistances } = dimsMod

  test('First start: the bundled flats (48 and Apartment 29) come furnished and cannot be lost', () => {
    assert.deepEqual(FLATS.map((f) => f.name), ['Example: 1 bedroom, 48 m²', 'Example: 1 bedroom, 38 m²'])
    const s = useStore.getState()
    assert.equal(s.flatId, FLATS[0].id)
    assert.equal(s.stage, 'design')
    assert.ok(s.furniture.some((f) => f.type === 'closetRail') && s.furniture.some((f) => f.type === 'wardrobe'), 'bundled layout should be loaded')
    assert.equal(s.doorState['w28:0']?.slide, true)
    assert.deepEqual(s.furniture.filter((f) => f.type === 'wc').map((f) => f.style), ['wall'], 'the bathroom has one wall-hung toilet')
    assert.equal(s.furniture.filter((f) => f.type === 'towelWarmer').length, 1, 'the bathroom has one towel dryer')
    assert.deepEqual(s.furniture.filter((f) => misplacedReason(f, s.nodes, s.customWalls, s.furniture)).map((f) => f.type + ' ' + f.id), [])
  })

  for (const f of EXAMPLE_FLATS) { FLATS.push(f); BUILTIN_IDS.add(f.id) }

  const reset = () => {
    useStore.getState().switchFlat('flat-1b')
  }

  test('Undo / Redo: dragging furniture records 1 step and restores position', () => {
    reset()
    const st = useStore
    const f0 = st.getState().furniture[0]
    const x0 = f0.x, z0 = f0.z
    assert.equal(st.getState().past.length, 0)

    st.getState().setDrag({ kind: 'furn', id: f0.id, dx: 0, dz: 0, sx: x0, sz: z0, sy: 0, cy: 0 })
    st.getState().moveFurn(f0.id, x0 + 0.2, z0)
    st.getState().moveFurn(f0.id, x0 + 0.5, z0 + 0.3)
    st.getState().setDrag(null)

    assert.equal(st.getState().past.length, 1, 'whole drag should be 1 undo step')
    assert.ok(Math.abs(st.getState().furniture[0].x - (x0 + 0.5)) < 1e-4)

    st.getState().undo()
    assert.equal(st.getState().past.length, 0)
    assert.equal(st.getState().future.length, 1)
    assert.ok(Math.abs(st.getState().furniture[0].x - x0) < 1e-4, 'undo should restore x')
    assert.ok(Math.abs(st.getState().furniture[0].z - z0) < 1e-4, 'undo should restore z')

    st.getState().redo()
    assert.equal(st.getState().past.length, 1)
    assert.ok(Math.abs(st.getState().furniture[0].x - (x0 + 0.5)) < 1e-4, 'redo should reapply x')
  })

  test('Undo / Redo: addFurn enters cursor-carry mode, placing is 1 step, rotate and removeFurn are each undoable', () => {
    reset()
    const st = useStore
    const n0 = st.getState().furniture.length
    st.getState().addFurn('treadmill')
    assert.equal(st.getState().furniture.length, n0 + 1)
    assert.equal(st.getState().drag?.carry, true, 'addFurn should start carry mode following mouse')
    const id = st.getState().selected
    assert.ok(id)

    // Move under mouse and drop -> still 1 undo step total for adding + placing
    st.getState().moveFurn(id, 3.0, 4.0)
    st.getState().setDrag(null)
    assert.equal(st.getState().past.length, 1, 'add + cursor placement should be 1 undo step')

    st.getState().patchFurn(id, { rot: Math.PI / 2 })
    st.getState().removeFurn(id)
    assert.equal(st.getState().furniture.length, n0)

    st.getState().undo()
    assert.equal(st.getState().furniture.length, n0 + 1, 'undo removeFurn should restore item')
    st.getState().undo()
    assert.equal(st.getState().furniture.find((f) => f.id === id)?.rot, 0, 'undo rotate should restore rot')
    st.getState().undo()
    assert.equal(st.getState().furniture.length, n0, 'undo addFurn should remove item')
  })

  test('Undo / Redo: removing and editing a window restores it immediately', () => {
    reset()
    const st = useStore
    const w = planMod.walls.find((q) => openingsOf(q, st.getState().nodes).some((o) => o.kind === 'window'))
    assert.ok(w, 'flat should have a wall with a window')
    const opsBefore = openingsOf(w, st.getState().nodes)
    const winIdx = opsBefore.findIndex((o) => o.kind === 'window')
    const winBefore = opsBefore[winIdx]

    st.getState().editOpening(w.id, winIdx, { sill: 0.1, top: 2.45, width: 2.4 })
    const winEdited = openingsOf(w, st.getState().nodes)[winIdx]
    assert.ok(Math.abs(winEdited.sill - 0.1) < 1e-4, 'window sill should become 0.1 m')

    st.getState().undo()
    const winRestored = openingsOf(w, st.getState().nodes)[winIdx]
    assert.ok(Math.abs(winRestored.sill - winBefore.sill) < 1e-4, 'undo should restore window sill')

    st.getState().removeOpening(w.id, winIdx)
    assert.equal(openingsOf(w, st.getState().nodes).length, opsBefore.length - 1, 'window should be removed')

    st.getState().undo()
    assert.equal(openingsOf(w, st.getState().nodes).length, opsBefore.length, 'undo should restore removed window')
  })

  test('Z-axis lock: floor items stay locked at y=0, wall-mounted items can move vertically', () => {
    reset()
    const st = useStore
    for (const t of ['sofa', 'lSofa', 'desk', 'treadmill', 'gamingChair', 'officeChair', 'cornerDesk', 'plant', 'rug']) {
      assert.equal(isWallMounted(t), false, `${t} should be floor-standing`)
    }
    for (const t of ['shelf', 'tv', 'mirror', 'ac', 'towelWarmer']) {
      assert.equal(isWallMounted(t), true, `${t} should be wall-mounted`)
    }
    st.getState().addFurn('lSofa')
    const sofaId = st.getState().selected
    st.getState().patchFurn(sofaId, { y: 1.2 })
    assert.equal(st.getState().furniture.find((f) => f.id === sofaId)?.y, undefined, 'floor item y must remain undefined')

    st.getState().addFurn('mirror')
    const mirrorId = st.getState().selected
    st.getState().setAxis('z')
    st.getState().patchFurn(mirrorId, { y: 1.6 })
    assert.equal(st.getState().furniture.find((f) => f.id === mirrorId)?.y, 1.6, 'wall-mounted item y should update')

    st.getState().select(sofaId)
    assert.equal(st.getState().axis, 'free', 'selecting a floor item should clear Z axis lock')
  })

  test('Room sizes and item-to-wall distances return valid measurements', () => {
    reset()
    const st = useStore
    for (const r of planMod.rooms.filter((q) => !q.skip)) {
      const sz = roomSize(insetRoom(r, st.getState().nodes))
      assert.ok(sz.w > 0.5 && sz.d > 0.5, `room ${r.id} size should be positive`)
    }
    const f0 = st.getState().furniture[0]
    const dists = itemWallDistances(f0, st.getState().nodes, st.getState().customWalls)
    assert.equal(dists.length, 4, 'item should report 4 wall distances')
    assert.ok(dists.every((d) => d.dist >= 0))
  })

  test('Overflow zones and minimal-nudge Fit to space preserve rotation and dimensions', () => {
    reset()
    const st = useStore
    const bed = st.getState().furniture.find((f) => f.type === 'bed')
    assert.ok(bed, 'flat should have a bed')
    const origRot = bed.rot, origW = bed.w, origD = bed.d
    // Push bed 20 cm into a wall by moving it slightly past room edge
    const dists = itemWallDistances(bed, st.getState().nodes, st.getState().customWalls).sort((a, b) => a.dist - b.dist)
    const near = dists[0]
    const dirX = Math.sign(near.to[0] - near.from[0]) || 0
    const dirZ = Math.sign(near.to[1] - near.from[1]) || 0
    const pushed = { ...bed, x: bed.x + dirX * (near.dist + 0.15), z: bed.z + dirZ * (near.dist + 0.15) }
    const ovs = overflowZones(pushed, st.getState().nodes, st.getState().customWalls, st.getState().furniture)
    assert.ok(ovs.some((z) => z.kind === 'wall'), 'pushed bed should report wall overflow zone')

    const fitted = fitFurn(pushed, st.getState().furniture, st.getState().nodes, st.getState().customWalls)
    assert.ok(fitted, 'fitFurn should find a nudged spot')
    assert.equal(fitted.rot, origRot, 'fitFurn must not rotate item')
    assert.equal(fitted.w, origW, 'fitFurn must not resize w')
    assert.equal(fitted.d, origD, 'fitFurn must not resize d')
    assert.equal(misplacedReason(fitted, st.getState().nodes, st.getState().customWalls, st.getState().furniture.map((q) => (q.id === fitted.id ? fitted : q))), null)
  })

  test('Door opening side: flipping swing moves clearance zone to the other side', () => {
    reset()
    const st = useStore
    const w = planMod.walls.find((q) => q.thick < 20 && openingsOf(q, st.getState().nodes).some((o) => o.kind === 'door'))
    assert.ok(w, 'flat should have an interior door')
    const o = openingsOf(w, st.getState().nodes).find((q) => q.kind === 'door')
    const key = w.id + ':' + (o.i ?? 0)
    const sg0 = doorSwing(w, o, st.getState().nodes, st.getState().doorState)
    st.getState().setDoor(key, { swing: sg0 === 1 ? -1 : 1 })
    const sg1 = doorSwing(w, o, st.getState().nodes, st.getState().doorState)
    assert.equal(sg1, -sg0, 'doorSwing should reflect flipped side')
    st.getState().undo()
    assert.equal(doorSwing(w, o, st.getState().nodes, st.getState().doorState), sg0, 'undo should restore door swing')
  })

  test('L-shaped furniture uses exact L-shaped hitbox (inner cutout is free)', () => {
    reset()
    const st = useStore
    // Place an L-shape sofa (2.5 x 1.7, chaise on right) in the open living room
    const sofa = { id: 'ls1', type: 'lSofa', x: 4.2, z: 5.5, rot: 0, style: 'right' }
    // Coffee table placed in the inner cutout (left-front quadrant of the L-sofa: x = 4.2 - 0.55, z = 5.5 + 0.45)
    const tableInCutout = { id: 'ct1', type: 'coffeeTable', x: 4.2 - 0.55, z: 5.5 + 0.45, rot: 0, w: 0.8, d: 0.5 }
    assert.equal(misplacedReason(tableInCutout, st.getState().nodes, [], [sofa, tableInCutout]), null, 'coffee table in L-sofa cutout should not overlap')
    assert.equal(overflowZones(tableInCutout, st.getState().nodes, [], [sofa, tableInCutout]).length, 0)

    // Coffee table placed on top of the chaise leg (right-front quadrant: x = 4.2 + 0.78, z = 5.5 + 0.45) MUST collide
    const tableOnChaise = { id: 'ct2', type: 'coffeeTable', x: 4.2 + 0.78, z: 5.5 + 0.45, rot: 0, w: 0.8, d: 0.5 }
    assert.equal(misplacedReason(tableOnChaise, st.getState().nodes, [], [sofa, tableOnChaise]), 'overlaps l-shape sofa')
    assert.ok(overflowZones(tableOnChaise, st.getState().nodes, [], [sofa, tableOnChaise]).some((z) => z.kind === 'item'))
  })

  test('Curtains have no hitbox: furniture may stand in them, and they may hang at windows and doors', () => {
    reset()
    const { nodes } = useStore.getState()
    const at = { x: 4.2, z: 5.5, rot: 0 }
    const curtains = { id: 'cu1', type: 'curtains', ...at, y: 0.02 }, bed = { id: 'bd1', type: 'bed', ...at }
    const solid = { id: 'ds1', type: 'dresser', ...at }
    for (const [f, g] of [[curtains, solid], [solid, curtains]]) {
      assert.equal(misplacedReason(f, nodes, [], [f, g]), null)
      assert.equal(overflowZones(f, nodes, [], [f, g]).length, 0)
    }
    assert.equal(misplacedReason(solid, nodes, [], [solid, bed]), 'overlaps ' + CATALOG.bed.label.toLowerCase(), 'other furniture still collides')
    const m = (v) => v / planMod.PX_PER_M
    for (const w of planMod.walls) for (const o of openingsOf(w, nodes)) {
      const [a, b] = [nodes[w.a], nodes[w.b]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = (o.from + o.to) / 2 / L
      const hung = { id: 'cu2', type: 'curtains', x: m(a[0] + (b[0] - a[0]) * t), z: m(a[1] + (b[1] - a[1]) * t), rot: 0, y: 0.02 }
      assert.ok(overflowZones(hung, nodes, []).every((z) => z.kind === 'wall'), 'curtains never block a window or a door')
    }
  })

  const sunMod = await server.ssrLoadModule('/src/lib/sun.ts')
  const wallMod = await server.ssrLoadModule('/src/lib/wallGeom.ts')
  test('Sun: height, direction and sunrise match the almanac for Kyiv', () => {
    const kyiv = sunMod.PLACES[0], near = (a, b, d, w) => assert.ok(Math.abs(a - b) < d, `${w}: ${a} is not ${b}`)
    const jun = sunMod.sunDay(kyiv, '06-21'), dec = sunMod.sunDay(kyiv, '12-21'), mar = sunMod.sunPosition({ place: kyiv, day: '03-20', hour: 6.2 })
    near(jun.rise, 4 + 46 / 60, 0.06, 'June sunrise'); near(jun.set, 21 + 13 / 60, 0.06, 'June sunset'); near(jun.top, 63, 0.3, 'June height')
    near(dec.rise, 7 + 56 / 60, 0.06, 'December sunrise'); near(dec.set, 15 + 56 / 60, 0.06, 'December sunset'); near(dec.top, 16.1, 0.3, 'December height')
    near(mar.az, 90, 3, 'sun rises in the east at the equinox')
    near(sunMod.sunPosition({ place: kyiv, day: '06-21', hour: jun.noon }).az, 180, 1.5, 'highest in the south')
  })
  test('Sun: turning north turns the light, and only the rooms on that side get it', () => {
    useStore.getState().switchFlat(FLATS[0].id)
    const s = useStore.getState(), kyiv = sunMod.PLACES[0], plan = { rooms: planMod.rooms, walls: planMod.walls, nodes: s.nodes, closed: () => false, sides: wallMod.wallSides(planMod.walls, s.nodes) }
    const v = sunMod.sunVector({ alt: 0, az: 90 }, 0); assert.ok(v[0] > 0.99, 'east is to the right when north is up')
    const w = sunMod.sunVector({ alt: 0, az: 90 }, 90); assert.ok(w[2] > 0.99, 'east is down when north is to the right')
    const hours = (north) => Object.fromEntries(sunMod.sunnyHours(plan, kyiv, '06-21', north).map((r) => [r.name, r]))
    const west = hours(0), east = hours(180) // the windows of flat 48 are all on the left of the plan
    assert.ok(west.Bedroom.spans[0][0] > 12 && west.Bedroom.total > 3, 'west windows: afternoon sun')
    assert.ok(east.Bedroom.spans.at(-1)[1] < 14.5 && east.Bedroom.total > 3, 'east windows: morning sun')
    assert.equal(west.Bathroom.total, 0)
    assert.ok(west.Loggia.total > west['Kitchen-living'].total, 'the open loggia gets more sun than the room behind it')
  })

  // ── wires, panel and pipes
  const netMod = await server.ssrLoadModule('/src/lib/nets.ts')
  const panelMod = await server.ssrLoadModule('/src/lib/panel.ts')
  const plan48 = (nets = {}) => { useStore.getState().switchFlat(FLATS[0].id); return netMod.planNets({ ...useStore.getState(), nets }) }
  const problems = (p) => panelMod.checkPanel(p.panel, p.loads, p.inverter, p.unserved.map((q) => q.name)).filter((i) => i.level === 'bad').map((i) => i.text)

  test('Utilities: the panel hangs to the right of the front door and every point gets a cable from it', () => {
    const p = plan48()
    const hall = planMod.rooms.find((r) => r.name === 'Hall').id
    assert.equal(p.panelAt.room, hall)
    assert.ok(p.panelAt.x > 14.5 && p.panelAt.z < 6.6, 'the front door of flat 48 is on the right of the plan: coming in, "right" is up')
    for (const room of planMod.rooms) assert.ok(p.points.some((q) => q.kind === 'switch' && q.rooms.includes(room.id)), room.name + ' has a light switch')
    assert.deepEqual(p.unserved, [])
    const reached = new Set(p.runs.map((r) => r.to))
    assert.deepEqual(p.points.filter((q) => !reached.has(q.id)).map((q) => q.name), [])
    for (const l of p.lines) assert.ok(Number.isFinite(l.len) && l.len > l.load.len * 0.9 && l.load.len < 60, l.dev.label + ' has a sane length')
    assert.deepEqual(problems(p), [])
  })
  test('Utilities: cables and pipes never run at an angle, and stay out of windows and doors', () => {
    for (const nets of [{}, { run: 'floor', pipes: 'tee' }]) for (const r of plan48(nets).runs) for (let i = 1; i < r.pts.length; i++) {
      const [a, b] = [r.pts[i - 1], r.pts[i]], up = Math.abs(a[1] - b[1]), flat = Math.hypot(a[0] - b[0], a[2] - b[2])
      if (r.layer !== 'drain') assert.ok(up < 0.02 || flat < 0.02, `${r.line}: ${a.map((v) => v.toFixed(2))} to ${b.map((v) => v.toFixed(2))}`) // drains have their slope
      if (up < 0.3) continue
      for (const w of planMod.walls) for (const o of openingsOf(w, useStore.getState().nodes)) { // an upright piece inside the wall of an opening
        const [A, B] = [w.a, w.b].map((k) => useStore.getState().nodes[k].map((v) => planMod.m(v))), L = Math.hypot(B[0] - A[0], B[1] - A[1]), s = ((a[0] - A[0]) * (B[0] - A[0]) + (a[2] - A[1]) * (B[1] - A[1])) / L
        const off = Math.abs((a[0] - A[0]) * (B[1] - A[1]) - (a[2] - A[1]) * (B[0] - A[0])) / L
        assert.ok(off > 0.05 || s < planMod.m(o.from) || s > planMod.m(o.to) || Math.max(a[1], b[1]) <= o.sill + 0.01 || Math.min(a[1], b[1]) >= o.top - 0.01, `${r.line} goes through a ${o.kind} in ${w.id}`)
      }
    }
  })
  test('Utilities: every tap and drain is connected to a riser, hot water only where it is used', () => {
    const p = plan48(), of = (k) => p.wet.filter((q) => q.kind === k).map((q) => q.name).sort()
    assert.deepEqual(of('hot'), ['Kitchen sink', 'Shower', 'Washbasin'])
    assert.deepEqual(of('cold'), ['Dishwasher', 'Kitchen sink', 'Shower', 'Toilet', 'Washbasin', 'Washing machine'])
    assert.ok(p.pipes.some((b) => b.size === 'Ø110') && p.pipes.every((b) => b.len > 0 && b.len < 60))
    assert.ok(p.runs.filter((r) => r.layer === 'hot' || r.layer === 'cold').every((r) => r.len < 25))
    const water = (q) => q.pipes.filter((b) => b.what !== 'Drain').reduce((s, b) => s + b.len, 0)
    assert.ok(water(plan48({ pipes: 'tee' })) < water(p), 'branches take less pipe than a manifold')
  })
  test('Utilities: every socket knows its cable back to the panel and how many sockets stand in its frame', () => {
    for (const split of ['use', 'room']) {
      const p = plan48({ split })
      for (const q of p.points.filter((t) => t.kind !== 'bond')) {
        let sum = 0, id = q.id
        for (let k = 0; id && k < 60; k++) { const r = p.runs.find((t) => t.to === id && t.layer !== 'earth'); for (let i = 1; i < r.pts.length; i++) sum += Math.hypot(...[0, 1, 2].map((d) => r.pts[i][d] - r.pts[i - 1][d])); id = p.ways.get(id).via }
        assert.equal(id, null, q.name + ' leads to the panel'); assert.ok(Math.abs(sum - p.ways.get(q.id).len) < 0.01, q.name)
      }
      for (const l of p.lines) assert.ok(Math.abs(Math.max(...l.points.map((q) => p.ways.get(q.id).len)) - l.load.len) < 0.01)
    }
    const one = plan48(), desk = one.points.find((q) => q.name === 'Work desk'), four = plan48({ count: { [desk.id]: 4 } }), d4 = four.points.find((q) => q.id === desk.id)
    assert.equal(desk.n, undefined); assert.equal(d4.n, 4); assert.equal(d4.watts, desk.watts + 600)
    const own = plan48({ add: [{ id: 'own1', x: 11.8, z: 7.6, y: 0.3, name: 'Socket' }], count: { own1: 3 } }).points.find((q) => q.id === 'own1') // in the corner, right beside a door
    const w = planMod.walls.find((q) => q.id === own.wall), [A, B] = [w.a, w.b].map((k) => useStore.getState().nodes[k].map((v) => planMod.m(v))), L = Math.hypot(B[0] - A[0], B[1] - A[1]), s = ((own.x - A[0]) * (B[0] - A[0]) + (own.z - A[1]) * (B[1] - A[1])) / L
    assert.ok(openingsOf(w, useStore.getState().nodes).every((o) => s + 0.11 < planMod.m(o.from) || s - 0.11 > planMod.m(o.to) || o.sill > 0.35), 'the whole frame stays clear of the door')
    assert.ok(s > 0.15 && s < L - 0.15, 'and out of the corner')
  })
  test('Utilities: only cold water comes in; cold and hot leave from the water heater over the washing machine', () => {
    for (const pipes of ['manifold', 'tee']) {
      const p = plan48({ pipes }), f = useStore.getState().furniture, h = f.find((q) => q.type === 'boiler'), w = f.find((q) => q.type === 'washer')
      assert.ok(Math.hypot(h.x - w.x, h.z - w.z) < 0.15 && h.y > 1.2)
      assert.equal(misplacedReason(h, useStore.getState().nodes, [], f), null)
      const main = p.risers.find((r) => r.id === p.water.main), near = (q, x, z) => Math.hypot(q[0] - x, q[2] - z) < 0.25
      const ends = (k) => p.runs.filter((r) => r.layer === k).flatMap((r) => [r.pts[0], r.pts.at(-1)])
      assert.equal(main.id, 'riser-bath')
      assert.ok(ends('cold').some((q) => near(q, main.x, main.z)), 'cold comes from the riser')
      for (const r of p.risers) assert.ok(!ends('hot').some((q) => Math.hypot(q[0] - r.x, q[2] - r.z) < 0.05), 'no hot water from a riser')
      const tank = [h.x - 0.2255 * Math.sin(h.rot), h.z - 0.2255 * Math.cos(h.rot)]
      for (const k of ['cold', 'hot']) assert.ok(ends(k).some((q) => near(q, ...tank) && q[1] > 1.2), k + ' at the tank')
      for (const t of p.wet.filter((q) => q.kind !== 'drain')) assert.ok(ends(t.kind).some((q) => Math.hypot(q[0] - t.x, q[1] - t.y, q[2] - t.z) < 0.03), t.name + ' ' + t.kind)
      const line = p.lines.find((l) => l.dev.keys.includes('boiler'))
      assert.equal(line.dev.amps, 16); assert.equal(panelMod.wiringOf(p.panel).get(line.dev.id).rcd.ma, 30)
    }
  })
  test('Utilities: a fan in the ventilation of the kitchen and the bathroom, on a line of its own from the panel', () => {
    const p = plan48(), fans = p.points.filter((q) => q.kind === 'fan')
    assert.deepEqual(fans.map((q) => q.name).sort(), ['Fan: Bathroom', 'Fan: Kitchen-living'])
    for (const f of fans) {
      assert.ok(f.y > 2.3 && f.wall, 'high on a wall')
      const sw = p.points.filter((q) => q.kind === 'switch' && q.key === 'vent' && q.group === f.group)
      assert.equal(sw.length, 1, f.name + ' has a switch')
      assert.ok(p.runs.some((r) => r.to === f.id))
    }
    const line = p.lines.find((l) => l.dev.keys.includes('vent'))
    assert.equal(line.points.length, 4)
    assert.equal(panelMod.wiringOf(p.panel).get(line.dev.id).rcd.ma, 30)
  })
  test('Utilities: the sewer falls towards the riser all the way, and a fixture that is too far is reported', () => {
    const p = plan48(), pipes = p.runs.filter((r) => r.layer === 'drain')
    assert.ok(pipes.length > 10)
    for (const r of pipes) for (let i = 1; i < r.pts.length; i++) { // from the riser outwards a pipe only goes up; the last drop to a low tray is what the note is about
      const [a, b] = [r.pts[i - 1], r.pts[i]], flat = Math.hypot(a[0] - b[0], a[2] - b[2])
      if (flat > 0.15) assert.ok(b[1] > a[1], 'a flat piece of sewer')
    }
    assert.ok(p.notes.some((n) => n.about === 'pipes' && n.text.startsWith('Shower')))
    const near = plan48({ risers: [...p.risers, { id: 'own', x: 11.9, z: 9.4 }] })
    assert.ok(!near.notes.some((n) => n.text.startsWith('Shower')), 'a riser next to the shower solves it')
  })
  test('Panel: an inverter gets its own section, for automatic and hand-made panels, and leaves without a trace', () => {
    const inverter = netMod.DEFAULT_INVERTER, own = plan48().panel
    for (const p of [plan48({ inverter }), plan48({ inverter, panel: panelMod.withInverter(own, inverter) })]) {
      assert.deepEqual(problems(p), [])
      const by = (key) => p.lines.find((l) => l.dev.keys.some((k) => k.startsWith(key)))
      assert.ok(by('light:').backup && by('fridge').backup && by('net').backup)
      assert.ok(!by('hob').backup && !by('washer').backup && !by('inverter').backup)
    }
    const mixed = panelMod.withInverter(own, inverter), used = panelMod.wiringOf(mixed)
    for (const d of panelMod.allDevices(mixed).filter((q) => q.kind === 'rcd')) assert.ok([...used.values()].some((q) => q.rcd === d), d.label + ' still protects something')
    const back = panelMod.withoutInverter(panelMod.withInverter(own, inverter))
    assert.ok(!panelMod.allDevices(back).some((d) => d.kind === 'changeover' || d.keys?.includes('inverter')))
    const moved = panelMod.setBackup(plan48({ inverter }).panel, 'c-washer', true)
    assert.ok(panelMod.wiringOf(moved).get('c-washer').backup)
    assert.ok(!panelMod.wiringOf(panelMod.setBackup(moved, 'c-washer', false)).get('c-washer').backup)
  })
  test('Utilities: the inverter hangs in the wardrobe beside the panel, 3×6 to it and 2×6 back', () => {
    const p = plan48({ inverter: netMod.DEFAULT_INVERTER }), q = p.inverterAt, box = useStore.getState().furniture.find((f) => f.id === 'hallwd2'), { w, d } = catMod.sizeOf(box)
    assert.ok(Math.abs(q.x - box.x) < w / 2 - 0.15 && Math.abs(q.z - box.z) < d / 2 + 0.02, `inverter at ${q.x.toFixed(2)}, ${q.z.toFixed(2)}`)
    assert.ok(Math.hypot(q.x - p.panelAt.x, q.z - p.panelAt.z) < 0.7)
    const inv = panelMod.inverterUnit(p.inverter), bat = panelMod.batteryUnit(p.inverter)
    assert.deepEqual([bat.w, bat.h, bat.d, inv.w, inv.h, inv.d], [0.42, 0.68, 0.16, 0.33, 0.58, 0.232])
    assert.ok(q.x - bat.w / 2 > box.x - w / 2 && q.x + bat.w / 2 < box.x + w / 2, 'the battery fits into the wardrobe')
    assert.ok(q.y - inv.h / 2 > bat.h + 0.2 && q.y + inv.h / 2 < 2.4, 'the inverter hangs clear of the battery')
    assert.ok(q.x + inv.w / 2 < p.panelAt.x - 0.1, 'and does not touch the panel')
    const to = p.runs.find((r) => r.to === 'inverter'), back = p.runs.find((r) => r.line === 'inv-out')
    assert.deepEqual([to.size, back.size], ['3×6', '2×6'])
    for (const r of [to, back]) assert.ok(r.len < 3.2, 'straight round the corner, not over the ceiling: ' + r.len.toFixed(1))
    assert.ok(p.cables.some((b) => b.size === '2×6' && b.what.includes('L, N)')))
  })
  test('Panel: one breaker per room behind the inverter / 0 / grid switch, a voltage relay before the inverter', () => {
    const p = plan48({ split: 'room', inverter: netMod.DEFAULT_INVERTER }), all = panelMod.allDevices(p.panel), w = panelMod.wiringOf(p.panel)
    const rooms = p.lines.filter((l) => l.dev.keys.some(panelMod.isRoomKey))
    assert.deepEqual(rooms.map((l) => l.dev.label).sort(), ['Bathroom', 'Bedroom, Dressing room', 'Hall', 'Kitchen-living, Loggia'])
    assert.deepEqual(p.lines.filter((l) => !rooms.includes(l)).map((l) => l.dev.label).sort(), ['Hob', 'Oven', 'To the inverter', 'Water heater'])
    assert.ok(rooms.every((l) => l.backup && w.get(l.dev.id).rcd.ma === 30), 'every room can live on the inverter')
    assert.ok(p.lines.filter((l) => ['Hob', 'Oven', 'Water heater'].includes(l.dev.label)).every((l) => !l.backup))
    const at = (id) => all.findIndex((d) => d.id === id)
    assert.ok(at('c-inverter') < at('relay-inv') && at('relay-inv') < at('ats'))
    assert.ok(rooms.every((l) => all.indexOf(l.dev) > at('ats')))
    assert.deepEqual(p.unserved, []); assert.deepEqual(problems(p), [])
    for (const l of rooms) { // everything in the room hangs on one cable from the panel
      const start = p.runs.filter((r) => r.line === l.dev.id && Math.hypot(r.pts[0][0] - p.panelAt.x, r.pts[0][1] - p.panelAt.y, r.pts[0][2] - p.panelAt.z) < 0.01)
      assert.equal(start.length, 1, l.dev.label)
    }
    const bath = rooms.find((l) => l.dev.label === 'Bathroom').points.map((q) => q.name)
    for (const n of ['Washing machine', 'Fan: Bathroom', 'Switch: Bathroom', 'Towel dryer']) assert.ok(bath.includes(n), n)
    for (const f of EXAMPLE_FLATS) { useStore.getState().switchFlat(f.id); const q = netMod.planNets({ ...useStore.getState(), nets: { split: 'room' } }); assert.deepEqual(q.unserved, [], f.name); assert.deepEqual(problems(q).filter((t) => !/load is about|voltage is lost/.test(t)), [], f.name) }
  })
  test('Panel: order decides which RCD protects a breaker; dangerous panels are reported', () => {
    const p = plan48().panel, { patchDevice, placeDevice, stepDevice, wiringOf, allDevices, removeDevice, setKeys } = panelMod
    const washer = allDevices(p).find((d) => d.id === 'c-washer'), check = (q) => problems(plan48({ panel: q })).join(' ')
    assert.equal(wiringOf(p).get('c-washer').rcd.id, 'rcd-wet')
    const first = placeDevice(p, washer, 0, 1)
    assert.equal(wiringOf(first).get('c-washer').rcd, null)
    assert.match(check(first), /Washing machine.*RCD/)
    assert.equal(allDevices(first).length, allDevices(p).length)
    assert.match(check(patchDevice(p, 'c-washer', { amps: 32 })), /does not protect/)
    assert.match(check(patchDevice(p, 'c-hob', { amps: 16, mm2: 2.5 })), /load is about/)
    assert.match(check(removeDevice(p, 'c-fridge')), /Not connected.*Fridge/)
    assert.match(check({ ...p, slots: 8 }), /Row 1 needs/)
    const there = stepDevice(p, 'c-washer', 1)
    assert.deepEqual(allDevices(stepDevice(there, 'c-washer', -1)).map((d) => d.id), allDevices(p).map((d) => d.id))
    for (const slots of [12, 14]) { // a panel made before the flat had fans: full rows get an RCBO, others a breaker behind the same RCD
      const old = { ...removeDevice(removeDevice(p, 'c-vent'), 'c-fridge'), slots }, again = panelMod.connectNeeds(old, plan48().needs)
      assert.equal(allDevices(again).length, allDevices(old).length + 2)
      assert.equal(check(again), '')
    }
    const both = setKeys(p, 'c-washer', ['washer', 'fridge'])
    assert.deepEqual(allDevices(both).filter((d) => d.keys?.includes('fridge')).map((d) => d.id), ['c-washer'], 'a thing hangs on one breaker only')
  })
  test('Utilities: changes are saved with the flat, undoable, and work on every example flat', () => {
    useStore.getState().switchFlat(FLATS[0].id)
    useStore.getState().setNets({ inverter: netMod.DEFAULT_INVERTER })
    useStore.getState().undo()
    assert.deepEqual(useStore.getState().nets, {})
    useStore.getState().redo()
    assert.equal(useStore.getState().nets.inverter.kw, 5)
    for (const f of EXAMPLE_FLATS) {
      useStore.getState().switchFlat(f.id)
      assert.deepEqual(useStore.getState().nets, {}, 'every flat has its own')
      const p = netMod.planNets({ ...useStore.getState(), nets: { inverter: netMod.DEFAULT_INVERTER } })
      assert.deepEqual(problems(p), [], f.name)
      assert.ok(p.runs.every((r) => r.pts.every((q) => q.every(Number.isFinite)) && r.len < 80), f.name)
      assert.ok(netMod.netsCsv(p, f.name).split('\n').length > 20)
    }
    useStore.getState().switchFlat(FLATS[0].id)
    assert.equal(useStore.getState().nets.inverter.kw, 5)
    useStore.getState().setNets({ inverter: undefined })
  })

  test('Kitchen light: a strip along the whole worktop and downlights over it, each with a switch of its own on the lighting circuit', () => {
    const p = plan48(), { lights, furniture } = useStore.getState(), k = furniture.find((f) => f.type === 'kitchen'), strip = lights.filter((l) => l.kind === 'strip'), downs = lights.filter((l) => l.kind === 'down')
    assert.equal(strip.length, 1); assert.ok(strip[0].w > catMod.sizeOf(k).w - 0.1 && strip[0].y > 1.3 && strip[0].y < 1.4, 'as long as the cabinets, right under them')
    assert.ok(downs.length >= 3 && downs.every((l) => l.y > 2.5 && Math.hypot(l.x - k.x, l.z - k.z) < catMod.sizeOf(k).w / 2 + 0.2))
    const sw = p.points.filter((q) => q.kind === 'switch')
    for (const g of ['counter', 'kitchen']) {
      const mine = sw.filter((q) => q.group === g); assert.equal(mine.length, 1, g)
      const line = p.lines.find((l) => l.points.includes(mine[0])); assert.ok(line.dev.keys.includes('light:' + strip[0].room), 'on the breaker of the lights')
      for (const l of g === 'counter' ? strip : downs) { const q = p.points.find((x) => x.id === 'lamp:' + l.id); assert.ok(line.points.includes(q) && p.ways.get(q.id).len > 1, 'a cable comes from the panel') }
    }
    for (const a of sw) for (const b of p.points) if (a !== b && b.kind !== 'light' && Math.abs(a.y - b.y) < 0.08) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.08, a.name + ' is on ' + b.name)
    assert.deepEqual(problems(p), [])
    const { room } = strip[0], on = (g) => useStore.getState().lightOv[room + ':' + g]
    useStore.getState().toggleLight(room, 'counter'); assert.equal(on('counter'), true); assert.equal(on('kitchen'), undefined); assert.equal(on('main'), undefined)
    useStore.getState().setLightsAll(undefined)
    useStore.setState({ furniture: furniture.map((f) => (f === k ? { ...f, low: true } : f)) }); useStore.getState().regenElectrics()
    assert.ok(!useStore.getState().lights.some((l) => l.kind === 'strip'), 'no cabinets, nothing to hang it under')
  })

  // ── floor heating
  const fh = await server.ssrLoadModule('/src/lib/floorHeat.ts')
  const lenOf = (l) => l.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - l[i][0], q[1] - l[i][1]), 0)
  const zoneIn = (name, w = 150) => { const r = plan48().heatRooms.find((q) => q.name === name); return { id: 'z-' + name, pts: r.poly, w } }

  test('Floor heating: the cable stays in its room, off the walls and out from under the furniture', () => {
    const heat = ['Bedroom', 'Hall', 'Bathroom', 'Kitchen-living', 'Loggia', 'Dressing room'].map((n) => zoneIn(n)), p = plan48({ heat }), furn = useStore.getState().furniture.filter(fh.blocksHeat)
    assert.equal(p.heat.filter((h) => h.watts > 0).length, 6)
    for (const h of p.heat) {
      const room = p.heatRooms.find((r) => r.id === h.room), full = fh.areaOf(room.poly)
      assert.ok(h.area > 0.8 && h.area < full, h.name); assert.ok(Math.abs(h.watts - h.area * 150) <= 3, h.name)
      for (const l of h.loops) for (const [x, z] of l) {
        assert.ok(fh.inside(x, z, room.poly), h.name)
        for (const f of furn) { const q = catMod.sizeOf(f), dx = x - f.x, dz = z - f.z; assert.ok(Math.abs(dx * Math.cos(f.rot) - dz * Math.sin(f.rot)) > q.w / 2 - 0.06 || Math.abs(dx * Math.sin(f.rot) + dz * Math.cos(f.rot)) > q.d / 2 - 0.06, `${h.name}: the cable is under the ${f.type}`) }
      }
      const drawn = h.loops.reduce((t, l) => t + lenOf(l), 0)
      assert.ok(Math.abs(drawn - h.cable) < h.cable * 0.15, `${h.name}: ${drawn.toFixed(1)} m drawn, ${h.cable.toFixed(1)} m to buy`)
    }
    const bed = zoneIn('Bedroom'); assert.ok(plan48({ heat: [{ ...bed, under: true }] }).heat[0].area > plan48({ heat: [bed] }).heat[0].area + 2)
  })
  test('Floor heating: every room gets one thermostat on its wall, on a breaker of its own behind a 30 mA RCD', () => {
    const b = zoneIn('Bathroom'), k = zoneIn('Kitchen-living'), half = { ...k, id: 'k2', pts: k.pts }, heat = [b, k, half]
    for (const extra of [{}, { split: 'room' }, { inverter: netMod.DEFAULT_INVERTER }, { run: 'floor' }]) {
      const p = plan48({ heat, ...extra }), t = p.points.filter((q) => q.kind === 'thermo'), w = panelMod.wiringOf(p.panel)
      assert.deepEqual(t.map((q) => q.room).sort(), [b, k].map((z) => p.heat.find((h) => h.zone.id === z.id).room).sort())
      assert.deepEqual(problems(p), []); assert.deepEqual(p.unserved, [])
      for (const q of t) {
        const l = p.lines.find((x) => x.points.includes(q))
        assert.ok(q.wall && p.ways.get(q.id).len > 0.5 && p.runs.some((r) => r.to === q.id && r.layer === 'heat'), 'a cable comes from the panel')
        assert.deepEqual(l.dev.keys, ['heat:' + q.room]); assert.equal(w.get(l.dev.id).rcd.ma, 30); assert.ok(!l.backup && l.load.watts === q.watts)
      }
      assert.equal(p.heat[2].watts, 0, 'two areas never heat the same floor twice')
      const bath = t.find((q) => q.name.includes('Bathroom')), shower = useStore.getState().furniture.find((f) => f.type === 'shower')
      assert.ok(Math.hypot(bath.x - shower.x, bath.z - shower.z) > 0.9, 'out of the splashes')
      assert.ok(Math.hypot(bath.x - 13.2, bath.z - 7.75) < 1, 'by the door of the bathroom: ' + [bath.x, bath.z])
      for (const q of t) for (const o of p.points) if (o !== q && o.wall === q.wall && Math.abs(o.y - q.y) < 0.08) assert.ok(Math.hypot(o.x - q.x, o.z - q.z) > 0.08, q.name + ' is not on ' + o.name)
    }
    assert.match(plan48({ heat: [{ ...k, w: 300, under: true }] }).notes.map((n) => n.text).join(), /more than a thermostat can switch/)
    assert.match(netMod.netsCsv(plan48({ heat }), 'x'), /Floor heating,"Area|Floor heating,Area/)
  })
  test('Floor heating: a panel of your own gets the breaker with the area and loses it with the area, each in one step of undo', () => {
    const bath = zoneIn('Bathroom'), hall = zoneIn('Hall'), own = plan48().panel, s = useStore.getState
    const heating = () => panelMod.allDevices(s().nets.panel).filter((d) => d.keys?.some((k) => k.startsWith('heat:'))).length, save = (heat) => s().setNets(netMod.changeHeat(s(), heat))
    const step = (f) => { const t = Date.now; Date.now = () => t() + 1e6 * ++tick; f(); Date.now = t }; let tick = 0
    useStore.setState({ nets: {} }) // an earlier test left an inverter in the save
    step(() => s().setNets({ panel: own })); step(() => save([bath])); assert.equal(heating(), 1)
    const p = netMod.planNets(s()); assert.deepEqual(p.unserved, []); assert.deepEqual(problems(p), [])
    step(() => save([bath, hall])); assert.equal(heating(), 2)
    step(() => save([hall])); assert.equal(heating(), 1)
    s().undo(); assert.equal(heating(), 2); assert.equal(s().nets.heat.length, 2)
    s().undo(); s().undo(); assert.equal(heating(), 0); assert.equal(s().nets.heat, undefined)
    s().setNets({ panel: undefined, heat: undefined })
  })
  test('Floor heating: shapes keep their right angles, and impossible ones are refused', () => {
    const r = fh.rect([1, 1], [3.02, 2.49])
    assert.deepEqual(r, [[1, 1], [3, 1], [3, 2.5], [1, 2.5]])
    assert.deepEqual(fh.moveCorner(r, 2, 3.5, 3), [[1, 1], [3.5, 1], [3.5, 3], [1, 3]])
    assert.deepEqual(fh.moveSide(r, 1, 0.5, 0.7).map((p) => p.map((v) => +v.toFixed(2))), [[1, 1], [3.5, 1], [3.5, 2.5], [1, 2.5]], 'a side only moves square to itself')
    assert.equal(fh.moveCorner(r, 2, 1, 1), r, 'nothing left of it')
    assert.ok(!fh.valid([[0, 0], [2, 2], [2, 0], [0, 2]]), 'sides that cross')
    assert.equal(fh.roomOfZone([[0, 0], [1, 0], [1, 1]], plan48().heatRooms), null)
  })

  // ── climate
  const cl = await server.ssrLoadModule('/src/lib/climate.ts')
  const fresh = () => { useStore.setState({ climate: {} }); useStore.getState().switchFlat(FLATS[0].id); return useStore.getState() }
  const radOf = () => useStore.getState().furniture.find((f) => f.type === 'radiator').id
  const acOf = () => useStore.getState().furniture.find((f) => f.type === 'ac')
  /** Flat 48 after `min` minutes. `doors`: 0 all inner doors shut, 2 open. */
  const climate48 = (c = {}, min = 30, unit = {}, doors) => {
    const s = fresh(), doorState = doors === undefined ? s.doorState : { ...Object.fromEntries(planMod.walls.map((w) => [w.id + ':0', { state: doors }])), 'w9:0': { state: 0 } }
    const sim = new cl.ClimateSim(cl.climateGrid({ ...s, doorState }), cl.conditions({ ...c, units: { [acOf().id]: unit } }, s.furniture))
    for (let i = 0; i < min * 30; i++) sim.step(2)
    return sim
  }
  const roomT = (sim, n) => sim.byRoom().find((r) => r.name === n).mean

  test('Climate: cooling and heating bring the room to the wanted temperature and keep it there', () => {
    for (const [c, target] of [[{}, 24], [{}, 21], [{ mode: 'heat', start: 16 }, 22], [{ mode: 'heat', start: 16 }, 19]]) {
      const sim = climate48(c, 120, { target }), t = roomT(sim, 'Kitchen-living')
      assert.ok(Math.abs(t - target) < 0.5, `${JSON.stringify(c)} ${target}: ${t.toFixed(1)}`)
      const at = Object.values(sim.reached)[0]; assert.ok(at > 120 && at < 5400, 'after minutes, not at once: ' + at)
      assert.ok(sim.kwh > 0.3 && sim.kwh < 3.5)
    }
  })
  test('Climate: rooms behind a door get less of it, and nothing through a shut one', () => {
    const open = climate48({}, 60, {}, 2), shut = climate48({}, 60, {}, 0)
    assert.ok(roomT(open, 'Bedroom') > roomT(open, 'Kitchen-living') + 1); assert.ok(roomT(shut, 'Bedroom') > roomT(open, 'Bedroom') + 0.4)
    assert.equal(shut.byRoom().find((r) => r.name === 'Loggia').mean, 33, 'the open loggia is the street')
    for (const sim of [open, shut]) for (const k of sim.g.rooms.flatMap((r) => (r.open ? [] : r.cells))) { assert.ok(Number.isFinite(sim.T[k]) && sim.T[k] > 5 && sim.T[k] < 45); if (!sim.g.fx[k]) assert.equal(sim.u[k], 0, 'no air through a wall'); if (!sim.g.fz[k]) assert.equal(sim.v[k], 0) }
  })
  test('Climate: without a unit the flat drifts to the weather; a small unit, sun, people and the street all count', () => {
    const off = climate48({ people: 0, sun: 0 }, 120, { off: true }); assert.equal(off.kwh, 0); assert.ok(roomT(off, 'Bedroom') > 29 && roomT(off, 'Bedroom') < 33)
    const cold = climate48({ mode: 'heat', out: -10, people: 0, rads: { [(fresh(), radOf())]: { on: false } } }, 120, { off: true }); assert.ok(roomT(cold, 'Bedroom') < 17, String(roomT(cold, 'Bedroom')))
    const at = (c, u) => roomT(climate48(c, 8, u), 'Kitchen-living')
    assert.ok(at({}, { kw: 2 }) > at({}, { kw: 5.3 }) + 0.3, 'a bigger unit is quicker'); assert.ok(at({ people: 8 }, { kw: 2 }) > at({ people: 0 }, { kw: 2 }))
    assert.ok(roomT(climate48({ sun: 2 }, 60), 'Bedroom') > roomT(climate48({ sun: 0 }, 60), 'Bedroom') + 0.3)
  })
  test('Climate: the air blows where the unit points, cold near the floor, warm under the ceiling', () => {
    const ac = (fresh(), acOf())
    const sim = climate48({}, 4), ahead = sim.at(ac.x + 1, ac.z, 1.1), far = sim.at(13.2, 2.6, 1.1)
    assert.ok(ahead.speed > 0.2 && ahead.speed > far.speed && ahead.t < far.t, 'in front of it: ' + JSON.stringify([ahead.speed, ahead.t, far.speed, far.t]))
    const up = (blow) => { const q = climate48({}, 3, { blow }), k = cl.cellAt(q.g, ac.x + 0.45, ac.z); return q.wind(k)[1] }
    assert.ok(up('left') * up('right') < 0, 'left and right are opposite')
    const p = [11, 4]; assert.ok(sim.at(...p, 2.5).t > sim.at(...p, 0.1).t); assert.equal(sim.at(0, 0), null)
  })
  test('Climate: units hang on free walls, settings are saved with the flat, and every example flat works', () => {
    const s = fresh(), at = cl.hangAc(9, 8, s.nodes, s.customWalls, 0.9, 0.22), bed = cl.climateGrid(s)
    assert.ok(at && bed.rooms[bed.room[cl.cellAt(bed, at.x + Math.sin(at.rot) * 0.2, at.z + Math.cos(at.rot) * 0.2)]].name === 'Bedroom', 'it looks into the room that was pointed at'); assert.equal(cl.hangAc(0, 0, s.nodes, s.customWalls, 0.9, 0.22), null)
    s.setClimate({ units: { [acOf().id]: { target: 20 } } }); useStore.getState().undo(); assert.deepEqual(useStore.getState().climate, {}); useStore.getState().redo()
    assert.equal(cl.conditions(useStore.getState().climate, useStore.getState().furniture).units[0].target, 20)
    for (const f of EXAMPLE_FLATS) {
      useStore.getState().switchFlat(f.id); assert.deepEqual(useStore.getState().climate, {}, 'every flat has its own')
      const q = useStore.getState(), r = planMod.rooms.find((x) => x.floor === 'parquet' && !x.skip), c = planMod.insetRoom(r, q.nodes).reduce((a, p, _, l) => [a[0] + p[0] / l.length / planMod.PX_PER_M, a[1] + p[1] / l.length / planMod.PX_PER_M], [0, 0]), hang = cl.hangAc(...c, q.nodes, q.customWalls, 0.9, 0.22)
      const furniture = [...q.furniture.filter((x) => x.type !== 'ac'), ...(hang ? [{ id: 'new', type: 'ac', ...hang }] : [])], sim = new cl.ClimateSim(cl.climateGrid({ ...q, furniture }), cl.conditions({}, furniture))
      for (let i = 0; i < 200; i++) sim.step(2)
      assert.ok(sim.byRoom().every((x) => Number.isFinite(x.mean) && x.mean > 10 && x.mean < 40), f.name); if (hang && sim.jets.length) assert.ok(sim.meanOf(sim.jets[0].room) < 28.5, f.name)
    }
    fresh()
  })

  test('Climate: the sun comes through the windows it really shines into, and moves with the clock', () => {
    const s = fresh(), g = cl.climateGrid(s), at = (hour, north, p = {}) => { const l = cl.sunLoad(g, { ...cl.conditions(p, s.furniture), north }, hour), of = (n) => g.rooms.find((r) => r.name === n).cells.reduce((t, k) => t + l.beam[k], 0); return { bed: of('Bedroom'), living: of('Kitchen-living'), bath: of('Bathroom'), all: l.all.reduce((a, b) => a + b, 0), alt: l.pos.alt } }
    // the windows of flat 48 look to the left of the plan: to the west when north is up
    assert.equal(at(9, 0).bed, 0, 'no morning sun in a west window'); assert.ok(at(17, 0).bed > 600, 'afternoon sun'); assert.ok(at(8, 180).bed > 600, 'turned round it is an east window'); assert.equal(at(17, 180).bed, 0)
    assert.equal(at(17, 0).bath, 0, 'a room without a window gets none'); assert.equal(at(14, 0).living, 0, 'the loggia over the window keeps the high sun out'); assert.ok(at(17.5, 0).living > 100)
    assert.equal(at(17, 0, { sun: 0 }).bed, 0, 'clouds'); assert.ok(at(17, 0, { sun: 0 }).all > 50); const night = at(1, 0); assert.ok(night.alt < 0 && night.all < 30)
    const warm = (hour) => { const c = cl.conditions({ hour, people: 0, units: { [acOf().id]: { off: true } } }, s.furniture, { place: cl.conditions({}, []).place, north: 0 }), sim = new cl.ClimateSim(g, c); for (let i = 0; i < 1800; i++) sim.step(2); assert.ok(Math.abs(sim.clock() - hour - 1) < 0.01); return roomT(sim, 'Bedroom') }
    assert.ok(warm(16.5) > warm(8) + 0.8, 'an hour of afternoon sun warms the bedroom')
  })
  test('Climate: the bigger the windows and the simpler their glass, the faster the weather gets in', () => {
    const s = fresh(), w = planMod.walls.find((q) => q.id === 'w1'), o = openingsOf(w, s.nodes)[0], mid = (o.from + o.to) / 2, run = (size, c, glass) => {
      planMod.setOpeningOv({ ...s.openings, w1: [{ ...o, from: mid - ((o.to - o.from) / 2) * size, to: mid + ((o.to - o.from) / 2) * size }] })
      const g = cl.climateGrid({ ...s, glass }), sim = new cl.ClimateSim(g, cl.conditions({ people: 0, units: { [acOf().id]: { off: true } }, rads: { [radOf()]: { on: false } }, ...c }, s.furniture), glass)
      for (let i = 0; i < 2700; i++) sim.step(2)
      planMod.setOpeningOv(s.openings)
      return { t: roomT(sim, 'Bedroom'), r: sim.byRoom().find((q) => q.name === 'Bedroom') }
    }
    const frost = { mode: 'heat', out: -10, start: 20, sun: 0, hour: 22 }, small = run(0.4, frost), big = run(1, frost)
    assert.ok(big.r.glass > small.r.glass * 2.3 && big.r.through < small.r.through * 2); assert.ok(big.t < small.t - 0.2, `${big.t} ${small.t}`)
    assert.ok(run(1, frost, 'plain').t < big.t - 0.2 && run(1, frost, 'triple').t > big.t)
    assert.ok(run(1, { ...frost, out: 5 }).t > big.t + 0.3, 'the street temperature counts')
    const sunny = { hour: 16, start: 24, out: 24 }; assert.ok(run(1, sunny).t > run(0.4, sunny).t + 0.5, 'and so does the sun')
  })

  /** Flat 48 in winter without the air conditioner. `win`: states of windows; `floors`: rooms with a warm floor. */
  const winter = (c = {}, { win = {}, floors = [], min = 60 } = {}) => {
    const s = fresh(), plan = netMod.planNets({ ...s, nets: {} }), heat = floors.map((n) => ({ id: n, pts: plan.heatRooms.find((r) => r.name === n).poly, w: 150 })), laid = netMod.planNets({ ...s, nets: { heat } }).heat
    const sim = new cl.ClimateSim(cl.climateGrid({ ...s, doorState: { ...s.doorState, ...win } }), cl.conditions({ mode: 'heat', sun: 0, units: { [acOf().id]: { off: true } }, ...c }, s.furniture, undefined, laid.map((h) => ({ room: h.room, name: h.name, watts: h.watts, warm: h.warm }))))
    for (let i = 0; i < min * 30; i++) sim.step(2)
    return sim
  }
  const room1 = (sim, n) => sim.byRoom().find((r) => r.name === n)

  test('Climate: an electric radiator warms its room, a bigger one more, and its thermostat turns it down', () => {
    fresh(); const id = radOf(), cold = winter({ rads: { [id]: { on: false } } }), warm = winter({ out: -10, rads: { [id]: { target: 28 } } }), chilly = winter({ out: -10, rads: { [id]: { on: false } } })
    assert.equal(cold.warmers[0].watts, 0); assert.equal(cold.kwh, 0); assert.ok(roomT(warm, 'Bedroom') > roomT(chilly, 'Bedroom') + 2)
    const w = warm.warmers[0].watts; assert.ok(w > 1100 && w <= 1248 + 1, 'it works at full power: ' + w); assert.ok(Math.abs(warm.kwh - 1.2) < 0.12, 'and that is on the meter: ' + warm.kwh)
    assert.ok(roomT(warm, 'Bedroom') > roomT(warm, 'Kitchen-living') + 2, 'the radiator is in the bedroom')
    const low = winter({ rads: { [id]: { target: 20 } } }, { min: 180 }); assert.ok(Math.abs(roomT(low, 'Bedroom') - 20) < 0.8, String(roomT(low, 'Bedroom'))); assert.ok(low.warmers[0].watts < 900)
    const s = fresh(), big = s.furniture.map((f) => (f.id === id ? { ...f, w: 1.2 } : f)); assert.ok(cl.conditions({}, big).rads[0].kw > cl.conditions({}, s.furniture).rads[0].kw * 1.4); assert.equal(cl.conditions({}, s.furniture).rads[0].on, false, 'off in summer by itself')
  })
  test('Climate: floor heating is slow, warmest at the feet, and keeps its temperature without burning the floor', () => {
    const fl = ['Bathroom'], early = winter({}, { floors: fl, min: 10 }), late = winter({ floors: {} }, { floors: fl, min: 240 }), none = winter({}, { min: 240 }), room = late.g.rooms.findIndex((r) => r.name === 'Bathroom')
    assert.ok(roomT(early, 'Bathroom') < 19.2, 'ten minutes are not enough'); assert.ok(roomT(late, 'Bathroom') > roomT(none, 'Bathroom') + 1.5 && Math.abs(roomT(late, 'Bathroom') - 22) < 1, `${roomT(late, 'Bathroom')} ${roomT(none, 'Bathroom')}`)
    const busy = winter({}, { floors: fl, min: 100 }), src = busy.warmers.find((w) => w.floor), k = src.mass.reduce((b, q) => (q.w > b.w ? q : b)).c; // not a cell the mat only touches
    assert.ok(busy.M[k] > busy.T[k] + 1 && src.mass.every((q) => busy.M[q.c] < 31 && late.M[q.c] < 31), 'the floor is warmer than the air, below 31 °C: ' + [busy.M[k], busy.T[k]])
    assert.ok(busy.lift(k, 0.1) > 0.2 && busy.byRoom(0.1)[room].mean > busy.byRoom(1.1)[room].mean, 'warm feet'); assert.ok(late.kwh > 0.5)
    const id = late.g.rooms[room].id, off = winter({ floors: { [id]: { on: false } } }, { floors: fl }); assert.equal(off.warmers.find((w) => w.floor).watts, 0)
  })
  test('Climate: an open window lets the street in, a tilted one a little, and the bigger the sash the more', () => {
    const shut = winter(), tilted = winter({}, { win: { 'w1:0': { state: 1 } } }), open = winter({}, { win: { 'w1:0': { state: 2 } } }), b = (q) => roomT(q, 'Bedroom')
    assert.ok(b(shut) > b(tilted) + 0.7 && b(tilted) > b(open) + 2, [shut, tilted, open].map((q) => b(q).toFixed(1)).join()); assert.ok(b(shut) - b(open) > 2 * (roomT(shut, 'Kitchen-living') - roomT(open, 'Kitchen-living')), 'mostly in its own room')
    assert.equal(room1(shut, 'Bedroom').air, 0); assert.ok(room1(open, 'Bedroom').air < -800)
    const ac = climate48({}, 60), s = fresh(), waste = new cl.ClimateSim(cl.climateGrid({ ...s, doorState: { ...s.doorState, 'w18:0': { state: 2 } } }), cl.conditions({}, s.furniture)); for (let i = 0; i < 1800; i++) waste.step(2)
    assert.ok(waste.kwh > ac.kwh * 1.2 && roomT(waste, 'Kitchen-living') > roomT(ac, 'Kitchen-living') + 0.7, 'cooling the street')
    const p = cl.climateGrid(s).panes; assert.deepEqual(p.map((q) => q.state), [0, 0], 'windows are shut until someone opens them'); assert.ok(p.every((q) => q.front.length > 3 && q.sash < q.w))
  })
  test('Climate: switched off at 45 °C outside, a warmed room hardly cools into its walls, then warms; the balance says so', () => {
    const s = fresh(), id = acOf().id, rad = radOf(), g = cl.climateGrid(s), cond = (c) => cl.conditions({ mode: 'heat', ...c }, s.furniture), sim = new cl.ClimateSim(g, cond({})), go = (min) => { for (let i = 0; i < min * 30; i++) sim.step(2); return room1(sim, 'Kitchen-living') }
    const hot = go(60); assert.ok(hot.walls < hot.mean - 2, 'the walls lag behind')
    sim.set(cond({ out: 45, units: { [id]: { off: true } }, rads: { [rad]: { on: false } } }))
    const soon = go(6), sum = (r) => Object.values(r.flows).reduce((a, b) => a + b, 0)
    assert.ok(soon.mean > hot.mean - 0.5, `${hot.mean} ${soon.mean}`); assert.ok(soon.flows.walls < -300 && soon.flows.street > 50 && soon.flows.ac === 0, JSON.stringify(soon.flows))
    const later = go(90); assert.ok(later.mean > hot.mean + 0.3 && later.trend > 0, 'and then the street wins'); assert.ok(later.flows.walls > soon.flows.walls, 'the walls take less and less')
    for (const r of sim.byRoom()) if (!r.open) { // what comes in and goes out is what warms the air
      const air = 1.2 * 1005 * 2.7 * g.h * g.h * g.rooms.find((q) => q.id === r.id).cells.length; assert.ok(Math.abs(sum(r) - (r.trend / 3600) * air) < 1, r.name)
    }
    const bath = sim.byRoom().find((r) => r.name === 'Bathroom'); assert.ok(Math.abs(bath.flows.rooms) < 400 && bath.flows.window === 0)
  })
  test('Climate: the neighbours hold an average temperature: an unheated flat stays between theirs and the street', () => {
    const s = fresh(), g = cl.climateGrid(s), sum = (a) => a.reduce((x, y) => x + y, 0), run = (start) => { const sim = new cl.ClimateSim(g, cl.conditions({ mode: 'heat', out: 0, start, sun: 0, people: 0, units: { [acOf().id]: { off: true } }, rads: { [radOf()]: { on: false } } }, s.furniture)); for (let i = 0; i < 36 * 1440; i += 2) sim.step(2.5); return roomT(sim, 'Bedroom') }
    assert.ok(sum(g.next) > 60 && g.rooms.every((r) => r.open || r.cells.some((k) => g.next[k] > 0)))
    const cold = run(8), warm = run(26); assert.ok(cold > 11 && warm < 21, `${cold} ${warm}`); assert.ok(warm - cold < 8, 'both come closer to the same')
    assert.equal(cl.conditions({}, []).next, 24); assert.equal(cl.conditions({ mode: 'heat' }, []).next, 22)
  })
  test('Climate: warmth never crosses a shut door by itself', () => {
    const sim = winter({}, { win: { 'w18:0': { state: 2 } }, min: 90 }); assert.ok(roomT(sim, 'Bathroom') < 19, 'nothing but the neighbours warms the bathroom: ' + roomT(sim, 'Bathroom'))
    for (const r of sim.g.rooms) if (!r.open) for (const k of r.cells) assert.ok(sim.T[k] > -1 && sim.T[k] < 40)
  })

  // ── Wi-Fi
  const wf = await server.ssrLoadModule('/src/lib/wifi.ts')
  const scene48 = (wifi = {}, p = {}) => { useStore.getState().switchFlat(FLATS[0].id); return wf.wifiScene({ ...useStore.getState(), ...p, wifi }) }
  const HALL = { x: 14.3, z: 7, rot: 0 }, router = (w = {}) => wf.withDefaults(w, HALL)
  const mean = (sc, r, band) => { const q = wf.byRoom(sc, wf.field(sc, r, band, 0.3)); return q.reduce((s, x) => s + x.mean, 0) / q.length }

  test('Wi-Fi: a wall stops more when it is thicker, of concrete, at 5 GHz or crossed at an angle', () => {
    const { wallLoss } = wf
    for (const band of ['2.4', '5']) {
      for (const { id } of wf.MATERIALS) if (id !== 'drywall') assert.ok(wallLoss(id, 0.3, band) > wallLoss(id, 0.12, band) + 1, id)
      assert.ok(wallLoss('concrete', 0.2, band) > wallLoss('brick', 0.2, band) && wallLoss('brick', 0.12, band) > wallLoss('drywall', 0.12, band))
      assert.ok(wallLoss('brick', 0.12, band, 0.4) > wallLoss('brick', 0.12, band))
    }
    for (const { id } of wf.MATERIALS) assert.ok(wallLoss(id, 0.2, '5') > wallLoss(id, 0.2, '2.4'), id)
    assert.ok(Math.abs(wf.slabLoss('concrete', 0.2, '2.4', 1, 0) - 13.3) < 0.5, '20 cm of concrete absorb about 13 dB at 2.4 GHz (ITU-R P.2040)')
  })
  test('Wi-Fi: the signal falls with distance as in free space, and the flat gets less of it behind walls', () => {
    const none = { segs: [], boxes: [], gaps: [] }, at = wf.signal(none, router({ ants: [], x: 0, z: 0, y: 1 }), '5')
    assert.ok(Math.abs(at(2, 0) - at(4, 0) - 6.02) < 0.01, 'twice as far = 6 dB less')
    const p24 = wf.signal(none, router({ ants: [], x: 0, z: 0, y: 1 }), '2.4')(1, 0)
    assert.ok(p24 > -27 && p24 < -20, '100 mW heard by a phone one metre away: ' + p24)
    const sc = scene48(), f = wf.byRoom(sc, wf.field(sc, router(), '5', 0.2)), of = (n) => f.find((q) => q.name === n).mean
    assert.ok(of('Hall') > of('Bedroom') && of('Bedroom') > of('Loggia'))
    for (const q of f) assert.ok(q.low <= q.mean && q.mean < -15 && q.low > -110, q.name)
  })
  test('Wi-Fi: walls, doors, glass and power change the picture the right way', () => {
    const r = router(), base = mean(scene48(), r, '5'), doors = (state) => Object.fromEntries(planMod.walls.flatMap((w) => [0, 1].map((i) => [w.id + ':' + i, { state }])))
    assert.ok(mean(scene48({ inner: 'concrete' }), r, '5') < base - 2)
    assert.ok(mean(scene48({ inner: 'drywall' }), r, '5') > base)
    const behind = (state) => { const sc = scene48({}, { doorState: { ...doors(state), 'w9:0': { state: 0 } } }); return wf.byRoom(sc, wf.field(sc, r, '5', 0.3)).filter((q) => ['Bedroom', 'Bathroom'].includes(q.name)) } // the steel front door (w9) stays shut: it throws the signal back into the flat
    behind(2).forEach((q, i) => assert.ok(q.mean > behind(0)[i].mean + 0.3, q.name + ': an open door lets more through'))
    assert.ok(Math.abs(mean(scene48(), router({ power: 50 }), '5') - base + 3.01) < 0.05, 'half the power = 3 dB less')
  })
  test('Wi-Fi: an antenna sends across its length, not along it; more antennas and a wider channel are faster', () => {
    const none = { segs: [], boxes: [], gaps: [] }, at = (ants, x, z, rot = 0) => wf.signal(none, router({ ants, x: 0, z: 0, y: 1, rot }), '5')(x, z)
    assert.ok(Math.abs(at([0], 3, 0) - at([0], 0, 3)) < 0.01, 'upright: the same all around')
    assert.ok(at([90], 0, 3) > at([90], 3, 0) + 8, 'lying: weak to its sides')
    assert.ok(at([90], 3, 0, Math.PI / 2) > at([90], 0, 3, Math.PI / 2) + 8, 'and it turns with the router')
    assert.ok(at([0, 0, 0, 0], 3, 0) > at([0], 3, 0))
    const sp = (ants, w, dbm = -50) => wf.speed(dbm, { ants, width: { '2.4': 20, '5': w } }, '5')
    assert.ok(sp([0, 0], 80) > sp([0], 80) && sp([0, 0], 160) > sp([0, 0], 80) && sp([0, 0], 80, -80) < sp([0, 0], 80, -60) && sp([0, 0], 80, -99) === 0)
  })
  test('Wi-Fi: the best place beats every other one, and is dry, free and inside the flat', () => {
    for (const goal of ['both', '5']) {
      const sc = scene48(), r = router(), it = wf.findBest(sc, r, goal); let q = it.next(), last = 0
      while (!q.done) { assert.ok(q.value > last && q.value <= 1); last = q.value; q = it.next() }
      const [best, ...rest] = q.value, all = wf.spots(sc)
      assert.ok(all.length > 10 && rest.every((b) => b.score <= best.score))
      for (const s of all) { const room = wf.roomAt(sc, s.x, s.z); assert.ok(room && room.kind !== 'bath' && !room.loggia && s.y > 0 && s.y < 2.6, s.on) }
      for (const s of all.filter((_, i) => i % 4 === 0)) assert.ok(wf.rateRouter(sc, { ...r, ...s }, goal).score <= best.score + 1e-6, s.on)
      assert.ok(wf.rateRouter(sc, r, goal).score < best.score)
    }
  })
  test('Wi-Fi: the router is saved with the flat, undoable, and the map works on every example flat', () => {
    useStore.getState().switchFlat(FLATS[0].id)
    useStore.getState().setWifi({ x: 9, z: 4 }); useStore.getState().undo()
    assert.deepEqual(useStore.getState().wifi, {})
    useStore.getState().redo(); assert.equal(useStore.getState().wifi.x, 9)
    for (const f of EXAMPLE_FLATS) {
      useStore.getState().switchFlat(f.id)
      assert.deepEqual(useStore.getState().wifi, {}, 'every flat has its own')
      const sc = wf.wifiScene({ ...useStore.getState() }), s = wf.spots(sc)[0]
      assert.ok(s, f.name + ' has a place for a router')
      for (const band of ['2.4', '5']) { const m = wf.field(sc, { ...router(), ...s }, band, 0.3); assert.ok(m.dbm.every(Number.isFinite), f.name); assert.equal(wf.byRoom(sc, m).length, sc.rooms.length, f.name) }
    }
    useStore.getState().switchFlat(FLATS[0].id); assert.equal(useStore.getState().wifi.x, 9)
    useStore.getState().setWifi({ x: undefined, z: undefined })
  })

  test('Catalog includes UREVO Foldi 3S and new furniture models', () => {
    assert.equal(CATALOG.treadmill.label, 'UREVO Foldi 3S')
    assert.equal(CATALOG.treadmill.w, 0.65)
    assert.equal(CATALOG.treadmill.d, 1.31)
    assert.ok(CATALOG.lSofa && CATALOG.officeChair && CATALOG.cornerDesk && CATALOG.ottoman && CATALOG.gamingChair && CATALOG.desk)
  })

  test('Modernize flat upgrades finishes, loggia railing and furniture without deleting layouts', () => {
    reset()
    const st = useStore
    const beforeCount = st.getState().versions.length
    const origVerId = st.getState().activeVer
    st.getState().modernizeFlat()
    const after = st.getState()
    assert.equal(after.versions.length, beforeCount + 1, 'should add a new modernized layout')
    assert.ok(after.versions.some((v) => v.id === origVerId), 'should keep the original layout intact')
    assert.equal(after.roomStyle.r4?.finish, 'brick')
    assert.equal(after.roomStyle.r4?.floor, 'laminate')
    assert.equal(after.roomStyle.r2?.finish, 'tile')
    assert.equal(after.roomStyle.r3?.wall, '#e9e7e3')
    assert.equal(after.openings.w10?.[0]?.rail, true, 'loggia exterior glazing should become a railing')
    const vanity = after.furniture.find((f) => f.type === 'vanity')
    if (vanity) assert.equal(vanity.style, 'shelves')
    const kitchen = after.furniture.find((f) => f.type === 'kitchen')
    if (kitchen) assert.equal(kitchen.style, 'walnut')
    assert.ok(after.furniture.some((f) => f.type === 'loungeChair'), 'loggia should get a slat lounge chair')
    assert.ok(after.furniture.some((f) => f.type === 'plant' && f.style === 'monstera'), 'loggia should get a monstera plant')
    assert.ok(after.furniture.some((f) => f.type === 'flowers'), 'dining table should get flowers')
    assert.ok(after.furniture.some((f) => f.type === 'curtains' && f.style === 'drapes'), 'large windows should get dark drapes')
  })

  test('Apartment 29 modernization adds all latest features with zero collisions', () => {
    useStore.getState().switchFlat('flat-29')
    useStore.getState().modernizeFlat()
    const s = useStore.getState()
    const bad = s.furniture.filter((f) => misplacedReason(f, s.nodes, s.customWalls, s.furniture))
    assert.deepEqual(bad.map((f) => f.type), [], 'no item in modernized Apartment 29 should collide')
    assert.ok(s.furniture.some((f) => f.type === 'wc' && f.style === 'wall'), 'bathroom gets wall-hung WC')
    assert.ok(s.furniture.some((f) => f.type === 'towelWarmer'), 'bathroom gets electric towel dryer')
    assert.ok(s.furniture.some((f) => f.type === 'boiler'), 'bathroom gets water heater/boiler')
    assert.ok(s.furniture.some((f) => f.type === 'ac'), 'climate gets AC unit(s)')
    assert.ok(s.furniture.some((f) => f.type === 'radiator'), 'climate gets electric radiator(s)')
    assert.ok((s.nets.heat?.length ?? 0) >= 2, 'utilities gets electric floor heating zones')
    assert.ok(Number.isFinite(s.wifi.x) && Number.isFinite(s.wifi.z), 'Wi-Fi gets optimal router coordinates')
    const sc = wf.wifiScene({ ...s })
    const m5 = wf.field(sc, wf.withDefaults(s.wifi, { x: s.wifi.x, z: s.wifi.z, y: s.wifi.y, rot: s.wifi.rot ?? 0 }), '5', 0.3)
    assert.ok(wf.byRoom(sc, m5).every((r) => Number.isFinite(r.mean)), 'Wi-Fi 5 GHz dBm should be finite in all rooms')
  })

  test('Door hitbox matches actual opening & leaf reach and detects threshold overlap', () => {
    reset()
    const st = useStore
    const w = planMod.walls.find((q) => q.thick < 20 && openingsOf(q, st.getState().nodes).some((o) => o.kind === 'door'))
    const o = openingsOf(w, st.getState().nodes).find((q) => q.kind === 'door')
    const A = st.getState().nodes[w.a], B = st.getState().nodes[w.b]
    const pxm = planMod.PX_PER_M
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]) / pxm
    const ux = (B[0] - A[0]) / (L * pxm), uz = (B[1] - A[1]) / (L * pxm)
    const vx = -uz, vz = ux
    const mid = ((o.from + o.to) / 2) / pxm
    const halfOpen = ((o.to - o.from) / 2) / pxm
    const sg = doorSwing(w, o, st.getState().nodes, st.getState().doorState)
    const ht = w.thick / pxm / 2
    // Nightstand placed directly beside the jamb (outside opening width) must NOT block the door
    const besideItem = {
      id: 'ns_side', type: 'nightstand', w: 0.4, d: 0.35,
      x: A[0] / pxm + ux * (mid + halfOpen + 0.22) + vx * sg * (ht + 0.2),
      z: A[1] / pxm + uz * (mid + halfOpen + 0.22) + vz * sg * (ht + 0.2),
      rot: 0,
    }
    assert.equal(autoMod.blockingDoor(besideItem, st.getState().nodes, st.getState().customWalls), null, 'item beside door jamb should not block door')
    // Nightstand blocking the doorway directly on the non-swing threshold MUST block the door
    const backBlocking = {
      id: 'ns_back', type: 'nightstand', w: 0.4, d: 0.35,
      x: A[0] / pxm + ux * mid - vx * sg * (ht + 0.18),
      z: A[1] / pxm + uz * mid - vz * sg * (ht + 0.18),
      rot: 0,
    }
    assert.ok(autoMod.blockingDoor(backBlocking, st.getState().nodes, st.getState().customWalls), 'item blocking doorway threshold must trigger door overflow')
    // Item placed right in the swing path MUST block the door
    const frontItem = {
      id: 'ns_front', type: 'nightstand', w: 0.4, d: 0.35,
      x: A[0] / pxm + ux * mid + vx * sg * (ht + 0.25),
      z: A[1] / pxm + uz * mid + vz * sg * (ht + 0.25),
      rot: 0,
    }
    assert.ok(autoMod.blockingDoor(frontItem, st.getState().nodes, st.getState().customWalls), 'item in door swing path must block door')
  })

  // ───── Money mode
  const moneyMod = await server.ssrLoadModule('/src/lib/money.ts')
  const billOf = () => {
    const st = useStore.getState()
    return moneyMod.moneyLines({ nodes: st.nodes, walls: [...planMod.walls, ...st.customWalls], customWalls: st.customWalls, furniture: st.furniture, roomStyle: st.roomStyle, lights: st.lights, plan: null, money: st.money })
  }

  test('Money: only web links are kept, "javascript:" and the like are refused', () => {
    const { cleanUrl, shopOf } = moneyMod
    assert.equal(cleanUrl('javascript:alert(1)'), undefined)
    assert.equal(cleanUrl('data:text/html,<b>x</b>'), undefined)
    assert.equal(cleanUrl('   '), undefined)
    assert.equal(cleanUrl('ikea.com/sofa'), 'https://ikea.com/sofa')
    assert.equal(cleanUrl('http://shop.example/a?b=1'), 'http://shop.example/a?b=1')
    assert.equal(shopOf('https://www.ikea.com/x'), 'ikea.com')
  })

  test('Money: every piece of furniture, floor and wall finish gets a line; sums follow price, amount and status', () => {
    reset()
    const st = useStore.getState(), lines = billOf()
    assert.equal(lines.filter((l) => l.group === 'furniture').length, st.furniture.length)
    assert.ok(lines.some((l) => l.key.startsWith('floor:') && l.unit === 'm²' && l.qty > 0), 'a floor in m²')
    assert.ok(lines.some((l) => l.key.startsWith('paint:') && l.qty > 0), 'walls in m²')
    assert.ok(lines.some((l) => l.group === 'openings'), 'doors and windows')
    assert.equal(new Set(lines.map((l) => l.key)).size, lines.length, 'keys are unique')
    const a = lines.find((l) => l.group === 'furniture'), f = lines.find((l) => l.key.startsWith('floor:'))
    const { totals, costOf } = moneyMod
    assert.equal(totals(lines, {}).unpriced, lines.length)
    const prices = { [a.key]: { price: 100 }, [f.key]: { price: 10, state: 'bought' } }
    const t = totals(lines, prices)
    assert.equal(t.total, 100 + 10 * f.qty)
    assert.equal(t.bought, 10 * f.qty)
    assert.equal(t.left, 100)
    assert.equal(costOf(a, { price: 100, qty: 3 }), 300, 'the typed amount replaces the counted one')
    assert.equal(costOf(a, { price: 100, state: 'have' }), 0, 'what is already at home costs nothing')
    assert.equal(costOf(a, {}), null)
  })

  test('Money: setPrice / extras are saved with the flat, undoable, and kept out of published data', () => {
    reset()
    const s = useStore
    const id = s.getState().furniture[0].id
    s.getState().setPrice('furn:' + id, { price: 250, url: 'https://shop.example/x', note: 'oak' })
    assert.deepEqual(s.getState().money.prices['furn:' + id], { price: 250, url: 'https://shop.example/x', note: 'oak' })
    s.getState().setPrice('furn:' + id, { note: '' })
    assert.equal(s.getState().money.prices['furn:' + id].note, undefined, 'an emptied field is forgotten')
    const x = s.getState().addExtra('Paint', 'm²')
    assert.ok(billOf().some((l) => l.key === 'extra:' + x && l.unit === 'm²' && l.group === 'extra'))
    assert.equal(storeMod.getFlatSave(s.getState().flatId).money.extras[0].name, 'Paint')
    s.getState().removeExtra(x)
    assert.equal((s.getState().money.extras ?? []).length, 0)
    s.getState().setPrice('furn:' + id, null)
    assert.equal(s.getState().money.prices['furn:' + id], undefined)
    reset()
    s.getState().setPrice('furn:' + id, { price: 5 })
    assert.equal(s.getState().past.length, 1, 'a price is one undo step')
    s.getState().undo()
    assert.notEqual(s.getState().money.prices?.['furn:' + id]?.price, 5, 'undo takes the price back')
    s.getState().redo()
    assert.equal(s.getState().money.prices['furn:' + id].price, 5, 'redo brings it again')
    s.getState().switchFlat(FLATS.find((f) => f.id !== s.getState().flatId).id)
    assert.deepEqual(s.getState().money, {}, 'another flat has its own prices')
  })

  test('Money on a flat of somebody else (Online): Sizes opens, Money and editing stay locked for a visitor, the author\'s prices are kept apart in this browser', () => {
    reset()
    const s = useStore, base = FLATS.find((f) => f.id === s.getState().flatId)
    const oid = storeMod.ONLINE_PREFIX + 'row-1'
    FLATS.push({ ...structuredClone(base), id: oid, name: 'Visited flat' })
    s.getState().switchFlat(oid)
    assert.equal(s.getState().flatId, oid)
    for (const m of ['dims', 'sun']) { s.getState().setMode(m); assert.equal(s.getState().mode, m, m + ' is allowed on a locked flat') }
    s.getState().setMode('view')
    for (const m of ['money', 'furniture', 'move', 'rooms', 'style', 'openings']) { s.getState().setMode(m); assert.equal(s.getState().mode, 'view', m + ' stays locked') }
    const id = s.getState().furniture[0].id
    storeMod.setOnlineEditable(oid, true) // the author
    s.getState().setMode('money')
    assert.equal(s.getState().mode, 'money')
    s.getState().setPrice('furn:' + id, { price: 42, note: 'nice' })
    storeMod.getFlatSave(oid) // writes what is pending
    const om = JSON.parse(localStorage.getItem('planner-online-money-v1'))
    assert.equal(om[oid].prices['furn:' + id].price, 42, 'prices of a visited flat are kept in this browser')
    assert.ok(!(JSON.parse(localStorage.getItem('planner-v2') ?? '{}').flats ?? {})[oid], 'the visited flat itself is still never written')
    s.getState().switchFlat(FLATS.find((f) => f.id !== oid).id)
    assert.deepEqual(s.getState().money, {}, 'another flat does not get them')
    s.getState().switchFlat(oid)
    assert.equal(s.getState().money.prices['furn:' + id].note, 'nice', 'they come back with the flat')
    storeMod.setOnlineEditable(oid, false)
    FLATS.splice(FLATS.findIndex((f) => f.id === oid), 1)
  })

  // ───────── life in the flat
  const lw = await server.ssrLoadModule('/src/lib/lifeWorld.ts'), lf = await server.ssrLoadModule('/src/lib/life.ts')
  const lifeOf = (change) => {
    useStore.getState().switchFlat(FLATS.find((f) => BUILTIN_IDS.has?.(f.id) ?? BUILTIN_IDS.includes(f.id)).id)
    change?.()
    let seed = 7; const st = useStore.getState(), rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const w = lw.buildWorld({ ...st, kind: (id) => st.roomKinds[id] ?? autoMod.defaultKind(planMod.rooms.find((r) => r.id === id)) })
    return { w, sim: new lf.LifeSim(w, lf.defaultHousehold(w, rnd), rnd) }
  }
  const live = (sim, min) => { const end = sim.t + min; while (sim.t < end) sim.step(1 / 30, 5 / 30, 1.6) }
  test('Life: every room can be reached from the entrance, and nobody walks through a wall', () => {
    const { w, sim } = lifeOf()
    assert.ok(w.exit); assert.deepEqual(w.blocked, [])
    for (const r of w.rooms) assert.ok(r.cells.some((c) => w.main[c]), r.name)
    for (let i = 0; i < 9000; i++) { sim.step(1 / 30, 5 / 30, 1.6); for (const b of sim.beings) if (!b.away && b.phase === 'walk') { const free = [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]].some(([x, z]) => { const c = lw.cellAt(w, b.x + x, b.z + z); return c >= 0 && (w.cost[c] !== 0 || w.room[c] < 0) }); assert.ok(free, b.r.name + ' in a wall') } } // a corner may be grazed
  })
  test('Life: people and pets wait for a door and walk around its open leaf', () => {
    const { w, sim } = lifeOf(), side = (b, d) => (b.x - d.x) * d.n[0] + (b.z - d.z) * d.n[1], along = (b, d) => Math.abs((b.x - d.x) * d.n[1] - (b.z - d.z) * d.n[0])
    let through = 0, pets = 0, stuck = 0, far = 0; const hits = []
    sim.invite(2)
    for (let i = 0; i < 26000; i++) {
      const was = new Map(sim.beings.map((b) => [b, { x: b.x, z: b.z, away: b.away }])), pace = i % 3000 < 1500 ? 1.6 : 3; sim.step(1 / 30, 5 / 30, pace)
      const left = sim.doors()
      for (const b of sim.beings) {
        const o = was.get(b); if (!o || o.away || b.away) continue
        const moved = Math.hypot(b.x - o.x, b.z - o.z); if (b.phase === 'walk') { stuck = moved < 1e-4 ? stuck + 1 : 0; far = Math.max(far, stuck) }
        for (const d of w.doors) {
          const open = left.get(d.key) ?? sim.rest(d)
          if (side(o, d) > 0 !== side(b, d) > 0 && along(b, d) < d.w / 2) { through++; if (lf.pet(b)) pets++; assert.ok(open > 0.85, `${b.r.name} through ${d.key}, open ${open} (${b.phase}, ${b.step?.label})`) }
          if ((b.phase === 'walk' || b.phase === 'out') && b.y < 0.05 && (lf.pet(b) ? [0.3, 0, -0.25].some((k) => lw.leafDist(d, open, b.x + Math.sin(b.rot) * k, b.z + Math.cos(b.rot) * k) < 0.06) : lw.leafDist(d, open, b.x, b.z) < 0.2)) hits.push([b.r.name, d.key, open.toFixed(2), b.phase, b.step?.label].join(' ')) // standing or walking, the leaf at rest or moving
        }
      }
    }
    assert.ok(through > 40 && pets > 3, `doors are used: ${through}, by pets ${pets}`)
    assert.deepEqual([...new Set(hits)], [], 'nobody touches the leaf, and it goes through nobody')
    assert.ok(far < 200, 'nobody waits for ever')
  })
  test('Life: a door that pivots around its middle is walked past, not through', () => {
    const { w: w0 } = lifeOf(), had = useStore.getState().doorState
    const { w, sim } = lifeOf(() => { for (const d of w0.doors) if (!d.glazed) useStore.getState().setDoor(d.key, { state: 1, roto: true, slide: false }) }); let hits = 0, walked = 0
    assert.ok(w.doors.some((d) => d.roto))
    sim.step(1 / 30, 5 / 30, 1.6); for (const d of w.doors) if (!d.glazed) assert.ok(sim.doors().has(d.key), 'a door that was left ajar is drawn as the simulation has it')
    for (let i = 0; i < 12000; i++) { sim.step(1 / 30, 5 / 30, 1.6); const left = sim.doors(); for (const b of sim.beings) if (!b.away && b.phase === 'walk') for (const d of w.doors) if (d.roto) { walked++; if (lw.leafDist(d, left.get(d.key) ?? sim.rest(d), b.x, b.z) < (lf.pet(b) ? 0.08 : 0.2)) hits++ } }
    useStore.setState({ doorState: had })
    assert.ok(walked > 100); assert.equal(hits, 0)
  })
  test('Life: two days of eating, sleeping, washing and work, with nobody left starving', () => {
    const { sim } = lifeOf(), seen = new Set(), low = {}
    for (let i = 0; i < 2 * 1440; i++) { live(sim, 1); for (const b of sim.beings) if (!lf.pet(b)) { if (b.phase === 'act') seen.add(b.step.act); for (const k in b.needs) low[k] = Math.min(low[k] ?? 100, b.needs[k]) } }
    for (const a of ['sleep', 'eat', 'toilet', 'work', 'tv', 'commute']) assert.ok(seen.has(a), a)
    assert.ok(seen.has('shower') || seen.has('tub'), 'washes')
    assert.ok(low.hunger > 0 && low.bladder > 0 && low.energy > 0, JSON.stringify(low))
    assert.ok(sim.log.length > 20)
  })
  test('Life: one place is used by one person, orders are carried out, guests come and go', () => {
    const { w, sim } = lifeOf(), who = sim.beings.find((b) => !lf.pet(b)), sofa = [...w.items.values()].find((q) => q.type === 'sofa' || q.type === 'sofaCorner' || w.spots.some((s) => s.item === q.id && s.use === 'seat'))
    live(sim, 30); assert.ok(sim.options(who, sofa.id).includes('read')); assert.ok(sim.order(who.id, 'read', sofa.id))
    let read = false; for (let i = 0; i < 120 && !read; i++) { live(sim, 1); read = who.phase === 'act' && who.step.act === 'read' && who.step.spot.item === sofa.id }
    assert.ok(read, 'reads on the sofa')
    live(sim, 11 * 60); assert.ok(sim.invite(3, true)); live(sim, 30); assert.ok(sim.beings.filter((b) => b.guest).length > 0)
    for (let i = 0; i < 400; i++) { live(sim, 1); const at = sim.beings.filter((b) => !b.away && b.phase === 'act' && !lf.pet(b) && b.step.spot.item).map((b) => b.step.spot.id); assert.equal(new Set(at).size, at.length, 'two people on one seat') }
    live(sim, 6 * 60); assert.equal(sim.beings.filter((b) => b.guest).length, 0, 'guests go home')
  })
} finally {
  await server.close()
}

console.log(`\nUnit tests: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
