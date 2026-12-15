// Floor heating (Utilities) in a real browser: drawing, changing and removing areas with the mouse, the thermostat, the panel, undo, phones.
// SHOTS=<folder> saves pictures.
import assert from 'node:assert/strict'
import { launch } from './cdp.mjs'

const URL = process.env.URL ?? 'http://localhost:5173/', SHOTS = process.env.SHOTS
const b = await launch({ port: 9348, width: 1440, height: 900 })
const shot = async (name) => { if (SHOTS) await b.shot(`${SHOTS}/${name}.png`) }
const heat = () => b.eval('window.__planner.store.getState().nets.heat ?? []'), text = () => b.eval("document.querySelector('.side.tools').innerText")
const press = (t, root = "document.querySelector('.side.tools')") => b.eval(`(() => { const e = [...${root}.querySelectorAll('button')].find((q) => q.textContent.trim().startsWith(${JSON.stringify(t)})); if (!e) throw new Error('no button ' + ${JSON.stringify(t)}); e.click() })()`)
/** Where a point of the floor (metres) is on the screen. */
const px = (x, z) => b.eval(`(() => { const { camera, gl } = window.__planner.three, p = camera.position.clone().set(${x}, 0.03, ${z}).project(camera), r = gl.domElement.getBoundingClientRect(); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height] })()`)
const mouse = (type, [x, y], buttons) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 })
const drag = async (from, to) => {
  const a = await px(...from), c = await px(...to)
  await b.move(...a); await b.sleep(80); await mouse('mousePressed', a, 1)
  for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', [a[0] + ((c[0] - a[0]) * i) / 8, a[1] + ((c[1] - a[1]) * i) / 8], 1); await b.sleep(30) }
  await mouse('mouseReleased', c, 0); await b.sleep(350)
}
const click = async (x, z) => { await b.click(...(await px(x, z))); await b.sleep(250) }
const near = (a, c) => a.forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - c[i][k]) < 0.08, `${JSON.stringify(a)} is not ${JSON.stringify(c)}`)))

try {
  await b.goto(URL + '?help=0&debug=1&theme=light&menu=0'); await b.waitFor('!!window.__planner?.three'); await b.sleep(3500)
  await b.eval("window.__planner.store.getState().setMode('utilities')"); await b.sleep(800)
  await press('Floor heating', "document.querySelector('.side.tools .side-body > .seg')"); await b.sleep(1800)
  assert.ok(await b.eval('window.__planner.ui.getState().on2d'), 'it opens on the plan')

  // a rectangle in the kitchen-living room
  await drag([9.6, 3], [12, 4.8])
  let z = await heat(); assert.equal(z.length, 1); near(z[0].pts, [[9.6, 3], [12, 3], [12, 4.8], [9.6, 4.8]])
  const t = await text(); assert.match(t, /Thermostat: Kitchen-living/); assert.match(t, /Breaker \d+ in the panel, C16 A, RCD 30 mA/)
  await shot('heat-rect')
  // a corner, a side, the whole area; each is one step of undo
  await drag([12, 4.8], [12.5, 5]); near((await heat())[0].pts, [[9.6, 3], [12.5, 3], [12.5, 5], [9.6, 5]])
  await drag([9.6, 4], [9.9, 4.2]); near((await heat())[0].pts, [[9.9, 3], [12.5, 3], [12.5, 5], [9.9, 5]])
  await drag([10.6, 3.6], [10.8, 3.4]); near((await heat())[0].pts, [[10.1, 2.8], [12.7, 2.8], [12.7, 4.8], [10.1, 4.8]])
  for (let i = 0; i < 3; i++) await b.eval('window.__planner.store.getState().undo()')
  near((await heat())[0].pts, [[9.6, 3], [12, 3], [12, 4.8], [9.6, 4.8]])
  const w0 = (await b.eval("document.querySelector('.lbl.net.heat').textContent")).match(/(\d+) W/)[1]
  await press('150'); await b.sleep(300)
  assert.ok(+(await b.eval("document.querySelector('.lbl.net.heat').textContent")).match(/(\d+) W/)[1] > +w0, 'more W per m² = more power')

  // a shape of six corners in the bedroom, and the whole bathroom
  await press('Shape'); for (const p of [[7.7, 6.9], [10.1, 6.9], [10.1, 7.6], [8.6, 7.6], [8.6, 8.4], [7.7, 8.4]]) await click(...p)
  assert.equal((await heat()).length, 1, 'not finished yet'); await shot('heat-shape'); await click(7.7, 6.9)
  z = await heat(); assert.equal(z.length, 2); assert.equal(z[1].pts.length, 6)
  await press('Room'); await click(13.2, 8.6); z = await heat(); assert.equal(z.length, 3)
  await b.eval("window.__planner.ui.getState().setNet({ zone: null })"); await b.move(700, 40); await b.sleep(900); await shot('heat-2d')
  await press('3D'); await b.sleep(2500); await shot('heat-3d')

  // all of it is in the panel, and in the list of wires and pipes
  const keys = await b.eval("window.__planner.ui.getState().setNet({ edit: null }); [...document.querySelectorAll('.side.tools .net-line b')].length"); assert.ok(keys > 0)
  await b.sleep(400); const list = await text(); for (const r of ['Kitchen-living', 'Bedroom', 'Bathroom']) assert.ok(list.includes('Floor heating: ' + r), r + ' has a circuit')
  assert.match(list, /Thermostats with a floor sensor\s+3/)
  await b.eval("[...document.querySelectorAll('.side.tools .net-line')].find((e) => e.textContent.includes('Floor heating: Bathroom')).click()"); await b.sleep(900); await shot('heat-circuit')
  // the thermostat moves to another wall, then the area goes: so does its breaker
  await b.eval("window.__planner.ui.getState().setNet({ line: null, edit: 'select' }); window.__planner.ui.getState().setOn2d(true)"); await b.sleep(1800)
  await b.eval("[...document.querySelectorAll('.side.tools .sel')].find((e) => e.textContent.startsWith('Thermostat: Bathroom')).querySelector('.btn').click()"); await b.sleep(200); await click(12.6, 9.2)
  assert.ok(await b.eval("Object.keys(window.__planner.store.getState().nets.move ?? {}).some((k) => k.startsWith('thermo:'))"))
  await click(13.3, 8.4); await b.key('Delete'); await b.sleep(400)
  assert.equal((await heat()).length, 2, 'Delete removes the selected area'); assert.ok(!(await text()).includes('Thermostat: Bathroom'))
  // on the wall in the ordinary view
  await b.eval("window.__planner.store.getState().setMode('view'); window.__planner.ui.getState().setOn2d(false)"); await b.sleep(2500); await shot('heat-view')
  // there after a reload
  await b.sleep(600); await b.goto(URL + '?help=0&debug=1'); await b.waitFor('!!window.__planner?.store'); assert.equal((await heat()).length, 2)

  await b.mobile(); await b.goto(URL + '?help=0&debug=1&menu=1&theme=light'); await b.waitFor('!!window.__planner?.three'); await b.sleep(2500)
  await b.eval("window.__planner.store.getState().setMode('utilities')"); await b.sleep(800)
  await press('Floor heating', "document.querySelector('.side .side-body > .seg')"); await b.sleep(2000); await shot('phone-heat')
  assert.deepEqual(b.logs.filter((l) => /EXCEPTION|error:/.test(l) && !/WebGL|GPU|synchronously unmount/.test(l)), [])
  console.log('Floor heating e2e: OK')
} catch (e) { await shot('heat-failed'); console.error(b.logs.slice(0, 10).join('\n')); throw e } finally { b.close() }
