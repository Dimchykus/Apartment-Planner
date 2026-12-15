// Kitchen light in a real browser: the switches work with a click, each turns on its own lamps. SHOTS=<folder> saves pictures.
import assert from 'node:assert/strict'
import { launch } from './cdp.mjs'

const URL = process.env.URL ?? 'http://localhost:5173/', SHOTS = process.env.SHOTS
const b = await launch({ port: 9349, width: 1440, height: 900 }), shot = async (n) => { if (SHOTS) await b.shot(`${SHOTS}/${n}.png`) }
const S = 'window.__planner.store.getState()', lamps = () => b.eval("(() => { let spot = 0, point = 0; window.__planner.three.scene.traverse((o) => { if (o.isSpotLight && o.intensity) spot++; if (o.isPointLight && o.distance < 2 && o.intensity) point++ }); return { spot, point } })()")
/** Camera in front of the kitchen of flat 48. */
const look = async () => { await b.eval("(() => { const t = window.__planner.three, c = t.controls; t.camera.position.set(10.9, 1.75, 4.4); c.target.set(14.2, 1.3, 3.7); c.update(); t.invalidate() })()"); await b.sleep(1500) }
const at = (group) => b.eval(`(() => { const { camera, gl, scene } = window.__planner.three; let o; scene.traverse((q) => { if (q.isMesh && q.visible && q.userData.interact?.type === 'switch' && q.userData.interact.group === '${group}') o = q }); const p = o.getWorldPosition(camera.position.clone()).project(camera), r = gl.domElement.getBoundingClientRect(); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height] })()`)
try {
  for (const env of ['off', 'night']) {
    await b.goto(URL + `?help=0&debug=1&menu=0&theme=light&env=${env}`); await b.waitFor('!!window.__planner?.three?.controls'); await b.sleep(3500)
    await b.eval(S + '.setLightsAll(false)'); await look(); await shot(`kitchen-${env}-off`)
    assert.deepEqual(await lamps(), { spot: 0, point: 0 })
    if (env === 'off') { await b.click(...(await at('counter'))); await b.sleep(1200) } else { await b.eval(S + ".toggleLight('r4', 'counter')"); await b.sleep(1200) }
    let l = await lamps(); assert.ok(l.point >= 2 && !l.spot, 'the click turns on the worktop only: ' + JSON.stringify(l)); await shot(`kitchen-${env}-counter`)
    await b.eval(S + ".toggleLight('r4', 'kitchen')"); await b.sleep(1200); l = await lamps(); assert.ok(l.point >= 2 && l.spot >= 2); await shot(`kitchen-${env}-both`)
  }
  await b.eval(S + '.setLightsAll(true)'); await b.eval('window.__planner.ui.getState().resetView()'); await b.sleep(1500); await shot('kitchen-flat')
  await b.eval(S + ".setMode('utilities')"); await b.sleep(400); await b.eval("window.__planner.ui.getState().setNet({ line: window.__planner.store.getState() && [...document.querySelectorAll('.side.tools .net-line')].length ? 'c-light:r4' : null })"); await b.sleep(1200); await shot('kitchen-circuit')
  assert.deepEqual(b.logs.filter((l) => /EXCEPTION|error:/.test(l) && !/WebGL|GPU|synchronously unmount/.test(l)), [])
  console.log('Kitchen light e2e: OK')
} catch (e) { await shot('kitchen-failed'); throw e } finally { b.close() }
