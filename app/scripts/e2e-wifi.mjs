// Wi-Fi mode in a real browser: the list of mods, bands, 2D / 3D, the search for the best place, dragging the router, undo, phones.
// SHOTS=<folder> saves pictures; GPU=1 uses the real graphics card and prints the frame rate.
import assert from 'node:assert/strict'
import { launch } from './cdp.mjs'

const URL = process.env.URL ?? 'http://localhost:5173/', SHOTS = process.env.SHOTS
const b = await launch({ port: 9347, width: 1440, height: 900 })
const shot = async (name) => { if (SHOTS) await b.shot(`${SHOTS}/${name}.png`) }
const wifi = () => b.eval('window.__planner.store.getState().wifi'), mode = () => b.eval('window.__planner.store.getState().mode')
const press = (text, root = 'document') => b.eval(`(() => { const e = [...${root}.querySelectorAll('button')].find((q) => q.textContent.trim().startsWith(${JSON.stringify(text)})); if (!e) throw new Error('no button ' + ${JSON.stringify(text)}); e.click() })()`)
const score = () => b.eval("+document.querySelector('.wifi-score').textContent.match(/\\d+/)[0]")
const fps = async () => { await b.eval("window.__planner.ui.getState().setShowFps(true)"); await b.sleep(3000); return b.eval("document.getElementById('fps-meter').textContent") }

try {
  await b.goto(URL + '?help=0&debug=1&theme=dark&menu=0')
  await b.waitFor('!!window.__planner?.three'); await b.sleep(3000)

  // the list of mods: opens, closes on Esc and on a click outside, marks the mode that is on
  await press('Mods', "document.querySelector('.modebar')")
  assert.deepEqual(await b.eval("[...document.querySelectorAll('.mods b')].map((e) => e.textContent)"), ['Sun', 'Utilities', 'Climate', 'Wi-Fi', 'Life', 'Money'])
  await shot('mods')
  await b.key('Escape'); await b.sleep(100)
  assert.equal(await b.eval("!!document.querySelector('.mods')"), false, 'Esc closes the list')
  await press('Mods', "document.querySelector('.modebar')"); await b.click(700, 200); await b.sleep(100)
  assert.equal(await b.eval("!!document.querySelector('.mods')"), false, 'a click outside closes the list')
  for (const [name, id] of [['Sun', 'sun'], ['Utilities', 'utilities'], ['Climate', 'climate'], ['Wi-Fi', 'wifi']]) {
    await b.eval("document.querySelector('.modebar .mgroup .mbtn[aria-haspopup]').click()"); await b.sleep(100); await press(name, "document.querySelector('.mods')"); await b.sleep(400)
    assert.equal(await mode(), id)
    assert.ok((await b.eval("document.querySelector('.modebar .mbtn[aria-haspopup]').textContent")).includes(name), 'the button shows the mode that is on')
  }
  await b.waitFor("[...document.querySelectorAll('.lbl.net')].some((e) => e.textContent.includes('Router'))")
  await b.sleep(2500); await shot('wifi-5-3d')
  if (process.env.GPU) console.log('Wi-Fi:', await fps())

  // the best place is better than where the router was, and one click puts it there; undo brings it back
  const before = await score()
  await press('Find the best place'); await b.waitFor("document.querySelectorAll('.net-line').length > 0")
  await shot('wifi-best')
  await b.eval("document.querySelector('.net-line').click()"); await b.sleep(600)
  assert.ok(await score() >= before, 'the place found is at least as good')
  const best = await wifi(); assert.ok(Number.isFinite(best.x))
  await b.sleep(1500); await shot('wifi-best-3d')
  await b.eval('window.__planner.store.getState().undo()'); await b.sleep(300)
  assert.equal((await wifi()).x, undefined, 'undo takes the router back')

  // bands and 2D
  await press('2.4 GHz'); await b.sleep(1200); await shot('wifi-24-3d')
  await press('2D', "document.querySelector('.side.tools')"); await b.sleep(1800); await shot('wifi-24-2d')
  await press('5 GHz', "document.querySelector('.side.tools')"); await b.sleep(1500); await shot('wifi-5-2d')

  // dragging the router on the plan, as one step of undo
  const at = await b.eval("(() => { const { camera, gl, scene } = window.__planner.three; let o; scene.traverse((q) => { if (q.geometry?.type === 'SphereGeometry' && q.visible === false && q.parent?.children.some((c) => c.geometry?.type === 'BoxGeometry' && c.geometry.parameters.height === 0.035)) o = q }); const p = o.getWorldPosition(camera.position.clone()).project(camera), r = gl.domElement.getBoundingClientRect(); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height] })()")
  const steps = await b.eval('window.__planner.store.getState().past.length')
  const mouse = (type, x, y, buttons) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 })
  await b.move(...at); await b.sleep(100); await mouse('mousePressed', ...at, 1)
  for (let i = 1; i <= 6; i++) { await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at[0] - i * 30, y: at[1] - i * 12, button: 'left', buttons: 1 }); await b.sleep(60) }
  await mouse('mouseReleased', at[0] - 180, at[1] - 72, 0); await b.sleep(500)
  const moved = await wifi()
  assert.ok(Number.isFinite(moved.x) && Number.isFinite(moved.z), 'the router was dragged')
  assert.equal(await b.eval('window.__planner.store.getState().past.length'), steps + 1, 'a drag is one step')

  // the signal under the pointer, and a door that opens with a click
  await b.move(560, 300); await b.sleep(400)
  assert.match(await b.eval("document.querySelector('.wifi-tip')?.textContent ?? ''"), /-\d+ dBm .*Mbit/)
  await b.eval('window.__planner.ui.getState().setOn2d(false)'); await b.sleep(2000)
  const state = () => b.eval("JSON.stringify(window.__planner.store.getState().doorState)"), was = await state()
  const door = await b.eval("(() => { const { camera, gl, scene } = window.__planner.three; let o; scene.traverse((q) => { if (q.isMesh && q.userData.interact?.key === 'w10:0') o = q }); const V = camera.position.constructor, B = { a: new V(1e9, 1e9, 1e9), b: new V(-1e9, -1e9, -1e9) }; o.updateWorldMatrix(true, true); o.traverse((m) => { if (!m.geometry) return; m.geometry.computeBoundingBox(); for (const c of [m.geometry.boundingBox.min, m.geometry.boundingBox.max]) { const w = c.clone().applyMatrix4(m.matrixWorld); B.a.min(w); B.b.max(w) } }); const p = B.a.add(B.b).multiplyScalar(0.5).project(camera), r = gl.domElement.getBoundingClientRect(); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height] })()")
  await b.click(...door); await b.sleep(600)
  assert.notEqual(await state(), was, 'a click on a door opens it')

  // antennas and the other settings
  await press('Lying'); assert.deepEqual((await wifi()).ants, [90, 90, 90, 90])
  await press('2', "[...document.querySelectorAll('.side.tools .sel')].find((e) => e.textContent.includes('Antennas outside'))"); assert.deepEqual((await wifi()).ants, [90, 90])
  await press('Built-in'); assert.deepEqual((await wifi()).ants, [])
  await b.eval("window.__planner.store.getState().setWifi({ ants: [90, 90, 90] }); window.__planner.ui.getState().setOn2d(false)"); await b.sleep(2000); await shot('wifi-lying')
  await b.eval("document.documentElement.dataset.theme; window.__planner.ui.getState().setTheme('light'); window.__planner.store.getState().setWifi({ ants: undefined })"); await b.sleep(2000); await shot('wifi-light')

  // everything is there again after a reload
  await b.eval('window.__planner.store.getState().setWifi({ ants: [10, 20], inner: "concrete" })'); await b.sleep(900)
  await b.goto(URL + '?help=0&debug=1&mode=wifi'); await b.waitFor('!!window.__planner?.store')
  assert.deepEqual([(await wifi()).ants, (await wifi()).inner, await mode()], [[10, 20], 'concrete', 'wifi'])

  // phone: the list stays on the screen, under the bar at the top
  await b.mobile(); await b.goto(URL + '?help=0&debug=1&menu=0&theme=light'); await b.waitFor('!!window.__planner?.three'); await b.sleep(2500)
  await b.eval("document.querySelector('.modebar .mbtn[aria-haspopup]').click()"); await b.sleep(200)
  const box = await b.eval("(() => { const r = document.querySelector('.mods').getBoundingClientRect(), n = document.querySelector('.modebar').getBoundingClientRect(); return { l: r.left, r: innerWidth - r.right, t: r.top - n.bottom, b: innerHeight - r.bottom } })()")
  assert.ok(box.l >= 0 && box.r >= 0 && box.t >= 0 && box.b >= 0, 'the list fits: ' + JSON.stringify(box))
  await shot('phone-mods')
  await press('Wi-Fi', "document.querySelector('.mods')"); await b.sleep(3000); await shot('phone-wifi')
  await b.eval('window.__planner.ui.getState().setMenuOpen(true)'); await b.sleep(1200); await shot('phone-panel')

  assert.deepEqual(b.logs.filter((l) => /EXCEPTION|error:/.test(l) && !/WebGL|GPU|synchronously unmount/.test(l)), [])
  console.log('Wi-Fi e2e: OK')
} catch (e) { console.error(b.logs.slice(0, 10).join('\n')); throw e } finally { b.close() }
