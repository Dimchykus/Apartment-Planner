// Local render helper: the web app cannot start Blender itself, this small server does it.
//   npm run render-helper                      (from app/)
//   npm run render-helper -- --allow https://my-flat.vercel.app
// Listens on 127.0.0.1 only. It takes flat data (never code) from the app and runs blender/render_flat.py on it.
import http from 'node:http'
import { spawn, execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir, platform } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PORT = Number(process.env.RENDER_PORT ?? 7392)
const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'render_flat.py')
const allowed = process.argv.flatMap((a, i, all) => (a === '--allow' ? [all[i + 1]?.replace(/\/$/, '')] : [])).filter(Boolean)
const originOk = (o) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) || allowed.includes(o)

function findBlender() {
  const home = homedir()
  const list = [
    process.env.BLENDER,
    '/Applications/Blender.app/Contents/MacOS/Blender',
    path.join(home, 'Applications/Blender.app/Contents/MacOS/Blender'),
    path.join(home, 'Library/Application Support/Steam/steamapps/common/Blender/Blender.app/Contents/MacOS/Blender'),
    'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Blender\\blender.exe',
    path.join(home, '.steam/steam/steamapps/common/Blender/blender'),
    '/usr/bin/blender', '/opt/homebrew/bin/blender', '/snap/bin/blender',
    ...[5.3, 5.2, 5.1, 5.0, 4.5, 4.4, 4.2].map((v) => `C:\\Program Files\\Blender Foundation\\Blender ${v.toFixed(1)}\\blender.exe`),
  ]
  return list.find((p) => p && existsSync(p)) ?? null
}

/** The output folder must be inside the home folder. */
function outputDir(asked, name) {
  const home = homedir()
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
  const base = asked?.trim() ? asked.trim().replace(/^~(?=$|\/)/, home) : path.join(home, 'Pictures', 'FlatPlanner')
  const full = path.resolve(home, base)
  if (full !== home && !full.startsWith(home + path.sep)) throw new Error('The output folder must be inside your home folder.')
  return path.join(full, `${String(name).replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'flat'}-${stamp}`)
}

let job = null // { child, out, log, error, cancelled }

const readStatus = () => {
  try { return JSON.parse(readFileSync(path.join(job.out, 'status.json'), 'utf8')) } catch { return { state: 'building', done: 0, total: 0, current: '', images: [] } }
}

function jobState() {
  if (!job) return { state: 'idle' }
  const s = readStatus()
  if (job.cancelled) s.state = 'cancelled'
  else if (job.error) { s.state = 'error'; s.error = job.error }
  return { ...s, out: job.out }
}

function start(data) {
  const blender = findBlender()
  if (!blender) throw new Error('Blender was not found. Install it, or set the BLENDER variable to its program file.')
  if (job?.child) throw new Error('A render is already running.')
  if (data?.version !== 1 || !Array.isArray(data.furniture) || !Array.isArray(data.rooms)) throw new Error('This is not a flat export.')
  const out = outputDir(data.options?.outDir, data.name)
  mkdirSync(out, { recursive: true })
  const tmp = mkdtempSync(path.join(tmpdir(), 'flat-render-'))
  const file = path.join(tmp, 'flat.json')
  writeFileSync(file, JSON.stringify(data))
  const child = spawn(blender, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', SCRIPT, '--', '--data', file, '--out', out], { stdio: ['ignore', 'pipe', 'pipe'] })
  job = { child, out, log: '', error: null, cancelled: false }
  const mine = job
  const keep = (d) => { mine.log = (mine.log + d).slice(-20000); for (const line of String(d).split('\n')) if (line.startsWith('PROGRESS')) console.log(line) }
  child.stdout.on('data', keep)
  child.stderr.on('data', keep)
  child.on('error', (e) => { mine.error = e.message; mine.child = null })
  child.on('exit', (code) => {
    mine.child = null
    rmSync(tmp, { recursive: true, force: true })
    writeFileSync(path.join(out, 'blender.log'), mine.log)
    if (code !== 0 && !mine.cancelled) mine.error = mine.log.trim().split('\n').slice(-6).join('\n') || `Blender stopped with code ${code}`
    console.log(code === 0 ? `Done: ${out}` : `Blender stopped (${code})`)
  })
  console.log('Rendering into', out)
}

const openPath = (p) => execFile(platform() === 'darwin' ? 'open' : platform() === 'win32' ? 'explorer' : 'xdg-open', [p])

http.createServer((req, res) => {
  const origin = req.headers.origin
  const send = (code, body, type = 'application/json') => {
    res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...(origin && originOk(origin) ? { 'access-control-allow-origin': origin, vary: 'origin' } : {}) })
    res.end(type === 'application/json' ? JSON.stringify(body) : body)
  }
  // only the app may talk to us: known origins, and no other host name pointed at this machine
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '') || (origin && !originOk(origin))) return send(403, { error: 'Not allowed' })
  const url = new URL(req.url, 'http://localhost')
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'access-control-allow-origin': origin ?? '', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST', 'access-control-allow-private-network': 'true' })
    return res.end()
  }
  if (req.method === 'GET') {
    if (url.pathname === '/status') return send(200, { ok: true, blender: findBlender() })
    if (url.pathname === '/job') return send(200, jobState())
    if (url.pathname === '/image' && job) {
      const name = url.searchParams.get('file') ?? ''
      const file = readStatus().images.find((i) => i.file === name) && path.join(job.out, name)
      return file && existsSync(file) ? send(200, readFileSync(file), 'image/png') : send(404, { error: 'No such image' })
    }
    return send(404, { error: 'Unknown request' })
  }
  if (req.method !== 'POST' || !origin || req.headers['content-type'] !== 'application/json') return send(403, { error: 'Not allowed' })
  const chunks = []
  let size = 0
  req.on('data', (d) => { size += d.length; if (size > 30e6) req.destroy(); else chunks.push(d) })
  req.on('end', () => {
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString() || '{}')
      if (url.pathname === '/render') { start(body); return send(200, jobState()) }
      if (url.pathname === '/cancel') { if (job?.child) { job.cancelled = true; job.child.kill() } return send(200, jobState()) }
      if (url.pathname === '/open' && job) { openPath(body.what === 'blend' && readStatus().blend ? readStatus().blend : job.out); return send(200, { ok: true }) }
      send(404, { error: 'Unknown request' })
    } catch (e) {
      send(400, { error: e.message })
    }
  })
}).listen(PORT, '127.0.0.1', () => {
  const b = findBlender()
  console.log(`Flat Planner render helper on http://127.0.0.1:${PORT}`)
  console.log(b ? `Blender: ${b}` : 'Blender NOT found: install it or set BLENDER=/path/to/blender')
  console.log('Keep this window open and use "Render in Blender" in the app.')
})
process.on('SIGINT', () => { job?.child?.kill(); process.exit(0) })
