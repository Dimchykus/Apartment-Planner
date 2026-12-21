// Life mode in a real browser: people live by the clock, orders, guests, 2D / Walk, stepping aside for editing, saving, phones.
// SHOTS=<folder> saves pictures; GPU=1 uses the real graphics card and prints the frame rate.
import assert from 'node:assert/strict'
import { launch } from './cdp.mjs'

const URL = process.env.URL ?? 'http://localhost:5173/', SHOTS = process.env.SHOTS
const b = await launch({ port: 9351, width: 1440, height: 900 })
const shot = async (name) => { if (SHOTS) await b.shot(`${SHOTS}/${name}.png`) }
const press = (text, root = 'document') => b.eval(`(() => { const e = [...${root}.querySelectorAll('button')].find((q) => q.textContent.trim().includes(${JSON.stringify(text)})); if (!e) throw new Error('no button ' + ${JSON.stringify(text)}); e.click() })()`)
const clock = () => b.eval("(() => { const [h, m] = document.querySelector('.life-bar .sun-t b').textContent.split(':'); return h * 60 + +m })()")
const side = "document.querySelector('.side.tools')", bar = "document.querySelector('.life-bar')", mode = (m) => b.eval(`window.__planner.store.getState().setMode('${m}')`)
const fps = async () => { await b.eval("window.__planner.ui.getState().setShowFps(true)"); await b.sleep(3000); return b.eval("document.getElementById('fps-meter').textContent") }

try {
  await b.goto(URL + '?help=0&debug=1&theme=dark&menu=0&mode=life')
  await b.waitFor("!!window.__planner?.three && !!document.querySelector('.life-p')"); await b.sleep(3000)

  // the clock runs, and the sun with it
  const t0 = await clock(), sun0 = await b.eval('window.__planner.ui.getState().sunHour'); await b.sleep(3000)
  assert.ok(await clock() > t0, 'time passes')
  assert.ok(await b.eval('window.__planner.ui.getState().sunHour') > sun0, 'the sun moves')
  await press('15×', bar); await b.sleep(4000); await shot('life-3d')
  if (process.env.GPU) console.log('Life 15×:', await fps())
  await b.eval(`${bar}.querySelector('[aria-label=Pause]').click()`); await b.sleep(400); const p = await clock(); await b.sleep(1200)
  assert.equal(await clock(), p, 'pause stops the clock')
  if (process.env.GPU) console.log('Life paused:', await fps())
  await b.eval(`${bar}.querySelector('[aria-label="Go on"]').click()`)

  // guests, the household, the settings of a person
  await press('Party', side); await b.sleep(4000)
  assert.ok(await b.eval("document.querySelectorAll('.life-p em').length") >= 1, 'guests come')
  const n = await b.eval("document.querySelectorAll('.life-p').length")
  await press('+ Child', side); await press('+ Dog', side); await b.sleep(600)
  assert.equal(await b.eval("document.querySelectorAll('.life-p').length"), n + 2)
  assert.equal(await b.eval("Object.values(JSON.parse(localStorage.getItem('planner-life-v1')))[0].length"), 5, 'the household is saved')
  assert.equal(await b.eval("JSON.stringify(window.__planner.store.getState().past.length)"), '0', 'and is no step of undo')
  await b.eval("document.querySelector('.life-h').click()"); await b.sleep(400)
  assert.equal(await b.eval("document.querySelectorAll('.life-needs [role=meter]').length"), 6)
  assert.equal(await b.eval("document.querySelectorAll('.life-lbl.on').length <= 1"), true)
  await shot('life-party')
  if (process.env.GPU) console.log('Life with a party:', await fps())

  // views
  await b.eval("[...document.querySelectorAll('.check')].find((e) => e.textContent.includes('Ways they walk')).querySelector('input').click()")
  await press('2D', side); await b.sleep(1800); await shot('life-2d'); await press('3D', side)

  // Orbit keeps them, editing sends them away for the time, the sun mode ends it
  await mode('view'); await b.sleep(400); assert.ok(await b.eval(`!!${bar}`), 'people stay in Orbit')
  await mode('furniture'); await b.sleep(400); assert.ok(!(await b.eval(`!!${bar}`)), 'they step aside for editing')
  await mode('walk'); await b.sleep(1500); assert.ok(await b.eval(`!!${bar}`), 'and come back'); await shot('life-walk')
  await mode('sun'); await b.sleep(500); assert.ok(!(await b.eval(`!!${bar}`))); assert.equal(await b.eval("document.querySelectorAll('.sunbar').length"), 1, 'the bar of the sun')
  await mode('life'); await b.sleep(500); await b.eval(`${bar}.querySelector('[aria-label^=Close]').click()`); await b.sleep(400)
  assert.equal(await b.eval('window.__planner.store.getState().mode'), 'view'); assert.ok(!(await b.eval(`!!${bar}`)), 'closed')
  if (process.env.GPU) console.log('Without people:', await fps())

  // the family is there after a reload; phones
  await b.mobile(); await b.goto(URL + '?help=0&debug=1&menu=1&theme=light&mode=life'); await b.waitFor("!!window.__planner?.three && !!document.querySelector('.life-bar')"); await b.sleep(3000)
  await shot('life-phone')
  assert.ok(await b.eval('document.documentElement.scrollWidth <= innerWidth'), 'no sideways scrolling')
  const r = await b.eval(`(() => { const q = ${bar}.getBoundingClientRect(); return [q.left, q.right, innerWidth] })()`); assert.ok(r[0] >= 0 && r[1] <= r[2], 'the bar fits: ' + r)
  assert.equal(await b.eval("Object.values(JSON.parse(localStorage.getItem('planner-life-v1')))[0].length"), 5)
  assert.deepEqual(b.logs.filter((l) => /EXCEPTION|error:/.test(l) && !/WebGL|GPU|synchronously unmount/.test(l)), [])
  console.log('Life e2e: ok')
} finally { b.close() }
