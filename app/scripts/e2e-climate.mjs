// Climate mode in a real browser: the wanted temperature, the temperature under the pointer, cooling and heating, moving and adding units, undo, phones.
// SHOTS=<folder> saves pictures; GPU=1 uses the real graphics card and prints the frame rate.
import assert from 'node:assert/strict'
import { launch } from './cdp.mjs'

const URL = process.env.URL ?? 'http://localhost:5173/', SHOTS = process.env.SHOTS
const b = await launch({ port: 9353, width: 1440, height: 900 }), shot = async (n) => { if (SHOTS) await b.shot(`${SHOTS}/${n}.png`) }
const S = 'window.__planner.store.getState()', U = 'window.__planner.ui.getState()', T = "document.querySelector('.side.tools')"
const press = (t, root = T) => b.eval(`(() => { const e = [...${root}.querySelectorAll('button')].find((q) => (q.getAttribute('aria-label') ?? q.textContent).trim().startsWith(${JSON.stringify(t)})); if (!e) throw new Error('no button ' + ${JSON.stringify(t)}); e.click() })()`)
const px = (x, z) => b.eval(`(() => { const { camera, gl } = window.__planner.three, p = camera.position.clone().set(${x}, 0.02, ${z}).project(camera), r = gl.domElement.getBoundingClientRect(); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height] })()`)
const tip = async (x, z) => { await b.move(...(await px(x, z))); await b.sleep(350); return b.eval("document.querySelector('.wifi-tip')?.textContent ?? ''") }
const room = (n) => b.eval(`(() => { const e = [...document.querySelectorAll('.wifi-rooms > div')].find((q) => q.querySelector('b').textContent === ${JSON.stringify(n)}); return parseFloat(e.querySelector('em').textContent) })()`)
const ahead = async () => { await press('+30 min'); await b.sleep(300); await b.waitFor(`![...${T}.querySelectorAll('button')].some((e) => e.textContent === 'Working…')`, 60000); await b.sleep(300) }

try {
  await b.goto(URL + '?help=0&debug=1&theme=dark&menu=0'); await b.waitFor('!!window.__planner?.three?.controls'); await b.sleep(3000)
  await b.eval("document.querySelector('.modebar .mbtn[aria-haspopup]').click()"); await b.sleep(150); await press('Climate', "document.querySelector('.mods')"); await b.sleep(5000)
  await shot('climate-start'); assert.ok(await room('Kitchen-living') < 29, 'it cools while one watches')
  if (process.env.GPU) { await b.eval(U + '.setShowFps(true)'); await b.sleep(3000); console.log('Climate:', await b.eval("document.getElementById('fps-meter').textContent")) }
  await ahead(); assert.ok(Math.abs(await room('Kitchen-living') - 24) < 0.7); assert.ok(await room('Bedroom') > 25.5); await b.sleep(2500); await shot('climate-cool')

  // the wanted temperature
  for (let i = 0; i < 3; i++) await press('Cooler')
  const id = await b.eval(S + ".furniture.find((f) => f.type === 'ac').id"); assert.equal(await b.eval(`${S}.climate.units['${id}'].target`), 21)
  await ahead(); await ahead(); assert.ok(Math.abs(await room('Kitchen-living') - 21) < 0.9, 'it follows: ' + await room('Kitchen-living'))

  // where the heat goes
  assert.match(await b.eval("document.querySelector('.clim-heat-of summary').textContent"), /^(Steady|↑ Warms|↓ Cools)/); await b.eval("[...document.querySelectorAll('.wifi-rooms > div')].find((q) => q.querySelector('b').textContent === 'Kitchen-living').querySelector('details').open = true"); await b.sleep(300)
  assert.match(await b.eval("[...document.querySelectorAll('.clim-heat-of[open] li')].map((e) => e.textContent).join('|')"), /Air conditioner−[\d.]+ k?W/); await b.eval("document.querySelector('.clim-heat-of[open]').scrollIntoView({ block: 'center' })"); await b.sleep(400); await shot('climate-balance')

  // the weather: the street slider, the clock that runs with the simulation, the sun of the Sun mode
  const slide = (label, v) => b.eval(`(() => { const e = document.querySelector('.side.tools input[aria-label="${label}"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${v}); e.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await slide('Street temperature', 40); await b.sleep(300); assert.equal(await b.eval(S + '.climate.out'), 40); assert.ok((await b.eval(T + '.innerText')).includes('40 °C'))
  await b.eval(S + '.setNorth(0)'); await slide('Time of day', 17); await b.sleep(600); assert.match(await b.eval(T + '.innerText'), /17:0\d[\s\S]*Sun in the (west|south-west)/); assert.ok(await b.eval("!!document.querySelector('.clim-sun')")); await b.sleep(1500); await shot('climate-sun')
  await slide('Street temperature', 33); await slide('Time of day', 14); await b.sleep(400)

  // the temperature at any point, on the plan
  await b.eval(U + '.setClimateView({ play: false })'); await press('2D'); await b.sleep(2000); await shot('climate-2d')
  const near = parseFloat(await tip(10.5, 4)), bed = parseFloat(await tip(8, 8)), street = await tip(7.2, 3.6); assert.ok(near < bed - 2, `${near} by the unit, ${bed} in the bedroom`); assert.match(street, /33\.0°C · street/)
  await tip(9.6, 4.2); await shot('climate-tip')

  // moving the unit to another wall, adding one in the bedroom, removing it
  const before = await b.eval(`${S}.furniture.find((f) => f.id === '${id}')`)
  await press('Move'); await b.click(...(await px(12.6, 2.6))); await b.sleep(500); const moved = await b.eval(`${S}.furniture.find((f) => f.id === '${id}')`); assert.ok(Math.hypot(moved.x - before.x, moved.z - before.z) > 1.5 && moved.z < 2.6, 'hangs on the wall that was pointed at')
  await b.eval(S + '.undo()'); assert.equal((await b.eval(`${S}.furniture.find((f) => f.id === '${id}')`)).x, before.x)
  await press('Add an air'); await b.click(...(await px(9.4, 6.6))); await b.sleep(600); assert.equal(await b.eval(S + ".furniture.filter((f) => f.type === 'ac').length"), 2)
  assert.match(await b.eval(T + '.innerText'), /Air conditioner 2, Bedroom/); await ahead(); assert.ok(await room('Bedroom') < 25, 'now the bedroom is cool too'); await shot('climate-two')
  await b.eval(S + '.undo()')

  // heating, first with the air conditioner, then with radiators and a warm floor only
  await press('3D'); await press('Heating'); await b.sleep(600); await b.eval(U + '.setClimateView({ play: true })'); await ahead(); assert.ok(await room('Kitchen-living') > 20); await b.sleep(2500); await shot('climate-heat')
  const card = (t) => `[...document.querySelectorAll('.side.tools .sel')].find((e) => e.querySelector('b')?.textContent.startsWith('${t}'))`
  await b.eval(`${card('Air conditioner')}.querySelector('input[type=checkbox]').click()`); assert.equal(await b.eval(`${S}.climate.units['${id}'].off`), true)
  assert.match(await b.eval(card('Electric radiators') + '.innerText'), /Bedroom[\s\S]*1\.25 kW/); await b.eval(`(() => { const pts = [[11.9, 7.75], [14.4, 7.75], [14.4, 9.4], [11.9, 9.4]]; ${S}.setNets({ heat: [{ id: 'z1', pts, w: 150 }] }) })()`); await b.sleep(700)
  assert.match(await b.eval(card('Floor heating') + '.innerText'), /Bathroom/)
  await press('Start again'); await ahead(); await ahead(); const warmBed = await room('Bedroom'), warmBath = await room('Bathroom'); assert.ok(warmBed > 17.5 && warmBath > 17, `${warmBed} ${warmBath}`)
  await press('Add a radiator'); await b.click(...(await px(12.5, 2.5))); await b.sleep(600); assert.equal(await b.eval(S + ".furniture.filter((f) => f.type === 'radiator').length"), 2, 'a second radiator'); await ahead(); await b.sleep(1500); await shot('climate-warm')

  // a window opens with a click in the picture, and from the panel; the street comes in
  const win = await b.eval("(() => { const { camera, gl, scene } = window.__planner.three; let o; scene.traverse((q) => { if (q.isMesh && q.userData.interact?.type === 'window' && q.userData.interact.key === 'w1:0') o = q }); const p = o.getWorldPosition(camera.position.clone()).project(camera), r = gl.domElement.getBoundingClientRect(); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height] })()")
  const was = await room('Bedroom'); await b.click(...win); await b.sleep(500); assert.equal(await b.eval(S + ".doorState['w1:0']?.state"), 1, 'tilted'); await b.click(...win); await b.sleep(500); assert.equal(await b.eval(S + ".doorState['w1:0'].state"), 2, 'open')
  await ahead(); assert.ok(await room('Bedroom') < was - 3, 'it gets cold'); await b.sleep(1500); await shot('climate-window')
  assert.match(await b.eval(card('Windows') + '.innerText'), /air −/); await press('Close all'); await b.sleep(400); assert.equal(await b.eval(S + ".doorState['w1:0'].state"), 0)
  await b.eval(card('Windows') + '.scrollIntoView()'); await b.sleep(300); await shot('climate-panel')
  await b.eval(U + ".setTheme('light')"); await b.sleep(1200); await shot('climate-light')

  await b.mobile(); await b.goto(URL + '?help=0&debug=1&menu=1&theme=light'); await b.waitFor('!!window.__planner?.three?.controls'); await b.sleep(2500)
  assert.equal(await b.eval(S + '.climate.mode'), 'heat', 'saved with the flat')
  await b.eval(S + ".setMode('climate')"); await b.sleep(5000); await shot('phone-climate')
  assert.deepEqual(b.logs.filter((l) => /EXCEPTION|error:/.test(l) && !/WebGL|GPU|synchronously unmount/.test(l)), [])
  console.log('Climate e2e: OK')
} catch (e) { await shot('climate-failed'); console.error(b.logs.slice(0, 6).join('\n').slice(0, 1500)); throw e } finally { b.close() }
