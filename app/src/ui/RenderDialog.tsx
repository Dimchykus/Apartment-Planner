import { useEffect, useRef, useState } from 'react'
import { useUI, isTouch } from './uiStore'
import { useStore } from '../store'
import { Icon } from './Icon'
import { rooms } from '../plan'
import { buildRenderData, renderFile, type Lighting, type RenderOptions } from '../lib/renderExport'

const HELPER = 'http://127.0.0.1:7392'
const KEY = 'planner-render-v1'
const SIZES = [
  { id: '1280x720', label: '1280 × 720 (quick)' },
  { id: '1920x1080', label: '1920 × 1080 (Full HD)' },
  { id: '2560x1440', label: '2560 × 1440' },
  { id: '3840x2160', label: '3840 × 2160 (4K)' },
  { id: '2048x1536', label: '2048 × 1536 (4:3)' },
  { id: '1600x1600', label: '1600 × 1600 (square)' },
]
const QUALITY = [
  { samples: 48, label: 'Draft' },
  { samples: 160, label: 'Good' },
  { samples: 500, label: 'Best (slow)' },
]
type Saved = Omit<RenderOptions, 'rooms' | 'width' | 'height'> & { size: string; skipped: string[] }
const DEFAULTS: Saved = { angles: 3, size: '1920x1080', samples: 160, lighting: 'day', lamps: 'auto', overview: true, outDir: '~/Pictures/FlatPlanner', skipped: [] }
const load = (): Saved => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULTS } }

type Job = { state: 'idle' | 'building' | 'saved' | 'rendering' | 'done' | 'error' | 'cancelled'; done: number; total: number; current: string; images: { file: string; room: string }[]; out?: string; error?: string }
type Helper = { blender: string | null } | null | undefined // undefined = still looking, null = not running

const call = async <T,>(path: string, body?: unknown): Promise<T> => {
  const r = await fetch(HELPER + path, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error ?? 'The render helper refused the request.')
  return j as T
}
const running = (j: Job | null) => !!j && (j.state === 'building' || j.state === 'saved' || j.state === 'rendering')

export function RenderDialog() {
  const close = () => useUI.getState().setRenderOpen(false)
  const flatId = useStore((s) => s.flatId)
  const [o, setO] = useState(load)
  const [helper, setHelper] = useState<Helper>(isTouch ? null : undefined)
  const [job, setJob] = useState<Job | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const alive = useRef(true)
  const list = rooms.filter((r) => !r.skip)
  const chosen = list.filter((r) => !o.skipped.includes(r.id))
  const count = chosen.length * o.angles + (o.overview ? 1 : 0)
  const set = (p: Partial<Saved>) => setO((v) => { const n = { ...v, ...p }; try { localStorage.setItem(KEY, JSON.stringify(n)) } catch { /* private mode */ } return n })

  useEffect(() => {
    alive.current = true
    let timer: ReturnType<typeof setTimeout>
    // phones cannot run Blender, so do not look for the helper (the browser would ask about local network access)
    const poll = async () => {
      try {
        const status = await call<{ blender: string | null }>('/status')
        const j = await call<Job>('/job')
        if (!alive.current) return
        setHelper(status)
        setJob(j.state === 'idle' ? null : j)
        timer = setTimeout(poll, running(j) ? 1000 : 3000)
      } catch {
        if (!alive.current) return
        setHelper(null)
        timer = setTimeout(poll, 4000)
      }
    }
    if (!isTouch) poll()
    return () => { alive.current = false; clearTimeout(timer) }
  }, [])

  const data = async () => {
    // the plan overlay makes furniture see-through: switch it off and let the scene catch up
    if (useUI.getState().overlay) { useUI.getState().setOverlay(false); await new Promise((r) => setTimeout(r, 200)) }
    const [width, height] = o.size.split('x').map(Number)
    return buildRenderData({ rooms: chosen.map((r) => r.id), angles: o.angles, width, height, samples: o.samples, lighting: o.lighting, lamps: o.lamps, overview: o.overview, outDir: o.outDir })
  }
  const run = async (fn: () => Promise<void>) => {
    setError(''); setSaved('')
    try { await fn() } catch (e) { setError((e as Error).message) }
  }
  const render = () => run(async () => setJob(await call<Job>('/render', await data())))
  const download = () => run(async () => {
    const d = await data()
    const name = `render-${d.name.replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'flat'}.py`
    // the output folder belongs to this computer's helper; the file picks its own default wherever it runs
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([renderFile({ ...d, options: { ...d.options, outDir: '' } })], { type: 'text/x-python' }))
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    setSaved(name)
  })

  const busy = running(job)
  const ready = !!helper?.blender
  return (
    <div className="modal" onClick={close}>
      <div className="modal-card render" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Render in Blender">
        <button className="ibtn modal-x" onClick={close} aria-label="Close"><Icon n="x" /></button>
        <h2>Render in Blender</h2>
        <p className="lead">The whole flat goes to Blender with detailed furniture and real materials, and every room is rendered from several angles.</p>

        <fieldset disabled={busy} key={flatId}>
          <h4>Rooms</h4>
          <div className="chips">
            {list.map((r) => {
              const on = !o.skipped.includes(r.id)
              return <button key={r.id} className={on ? 'on' : ''} aria-pressed={on} onClick={() => set({ skipped: on ? [...o.skipped, r.id] : o.skipped.filter((x) => x !== r.id) })}>{r.name}</button>
            })}
          </div>
          <div className="render-grid">
            <label>Angles per room
              <select value={o.angles} onChange={(e) => set({ angles: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select>
            </label>
            <label>Resolution
              <select value={o.size} onChange={(e) => set({ size: e.target.value })}>{SIZES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
            </label>
            <label>Quality
              <select value={o.samples} onChange={(e) => set({ samples: Number(e.target.value) })}>{QUALITY.map((q) => <option key={q.samples} value={q.samples}>{q.label}: {q.samples} samples</option>)}</select>
            </label>
            <label>Lighting
              <select value={o.lighting} onChange={(e) => set({ lighting: e.target.value as Lighting })}><option value="day">Day</option><option value="sunset">Sunset</option><option value="night">Night</option></select>
            </label>
            <label>Lamps
              <select value={o.lamps} onChange={(e) => set({ lamps: e.target.value as Saved['lamps'] })}><option value="auto">Automatic</option><option value="on">All on</option><option value="off">All off</option></select>
            </label>
            <label className="check"><input type="checkbox" checked={o.overview} onChange={(e) => set({ overview: e.target.checked })} /> Also one view of the whole flat from above</label>
            {helper && <label className="wide">Output folder (inside your home folder)
              <input type="text" value={o.outDir} onChange={(e) => set({ outDir: e.target.value })} spellCheck={false} />
            </label>}
          </div>
        </fieldset>

        {job && (
          <div className="render-job" role="status">
            <progress value={job.done} max={job.total || 1} />
            <small>
              {job.state === 'done' ? `Done: ${job.images.length} images in ${job.out}`
                : job.state === 'error' ? `Blender failed: ${job.error}`
                : job.state === 'cancelled' ? 'Cancelled.'
                : job.state === 'rendering' ? `Rendering ${job.current} (${job.done + 1} of ${job.total})`
                : 'Building the flat in Blender…'}
            </small>
            {job.images.length > 0 && <div className="render-shots">{job.images.map((i) => (
              <a key={i.file} href={`${HELPER}/image?file=${encodeURIComponent(i.file)}`} target="_blank" rel="noreferrer" title={i.file}>
                <img src={`${HELPER}/image?file=${encodeURIComponent(i.file)}&v=${encodeURIComponent(job.out ?? '')}`} alt={i.room} loading="lazy" /><span>{i.room}</span>
              </a>))}</div>}
            {job.state !== 'building' && <div className="row2">
              <button className="btn" onClick={() => run(async () => { await call('/open', { what: 'folder' }) })}>Open folder</button>
              <button className="btn" onClick={() => run(async () => { await call('/open', { what: 'blend' }) })}>Open in Blender</button>
            </div>}
          </div>
        )}

        {helper === null && !isTouch && <p className="render-note">To render straight from here, run <code>npm run render-helper</code> in the project's <code>app</code> folder and keep it open. Or download the render file and run it yourself.</p>}
        {helper === null && isTouch && <p className="render-note">A phone cannot run Blender. Download the render file, send it to a computer with Blender and run it there.</p>}
        {helper && !helper.blender && <p className="render-note">The helper is running but cannot find Blender. Install it (blender.org or Steam) and reopen this window.</p>}
        {saved && <p className="render-note">Saved <b>{saved}</b>. On a computer with Blender run:<br /><code>blender -b -P {saved}</code><br />On a Mac the program is <code>/Applications/Blender.app/Contents/MacOS/Blender</code>. Images appear in Pictures/FlatPlanner.</p>}
        {error && <p className="render-note error" role="alert">{error}</p>}

        <div className="modal-f">
          <small>{count} image{count === 1 ? '' : 's'} · Draft takes seconds each, Good a few minutes</small>
          <div className="render-actions">
            <button className={'btn' + (ready ? '' : ' primary')} disabled={!count || busy} onClick={download}><Icon n="download" size={15} /> Download render file</button>
            {busy
              ? <button className="btn danger" onClick={() => run(async () => setJob(await call<Job>('/cancel', {})))}>Cancel</button>
              : ready && <button className="btn primary" disabled={!count} onClick={render}><Icon n="camera" size={15} /> Render</button>}
          </div>
        </div>
      </div>
    </div>
  )
}
