import { useEffect, useState } from 'react'
import { useAI, chosenModels } from '../ai/aiStore'
import { useAssist } from '../ai/assist'
import { isVisionModel } from '../ai/visionPlan'
import { fmtSize } from '../ai/ollama'
import { floorInfo } from '../materials'
import { CriteriaPanel } from './Panels'
import { Icon } from './Icon'
import { useStore } from '../store'
import { useUI } from './uiStore'
import { AiConnectButton } from './AiConnect'

const pct = (v: number) => Math.round(v * 100) + '%'

const copy = (t: string) => { navigator.clipboard?.writeText(t); useUI.getState().showToast('Copied: ' + t.split(String.fromCharCode(10))[0]) }

/** What is missing, in plain language with commands to copy (so a friend on another computer can get it running). */
function SetupSteps() {
  const d = useAI((s) => s.diag)
  if (!d) return null
  const icon = (ok: boolean | null) => (ok === true ? '✓' : ok === false ? '✕' : '•')
  return (
    <ol className="steps-list">
      {d.steps.map((s, k) => (
        <li key={s.id} className={s.ok === true ? 'ok' : s.ok === false ? 'bad' : ''}>
          <b>{icon(s.ok)} {k + 1}. {s.title}</b>
          {s.detail && <p>{s.detail}</p>}
          {s.commands?.map((c) => (
            <div key={c.text} className="cmd"><small>{c.label}</small><code>{c.text}</code><button className="btn sm" onClick={() => copy(c.text)}><Icon n="copy" size={13} /> Copy</button></div>
          ))}
          {s.link && <a className="btn sm" href={s.link.href} target="_blank" rel="noreferrer">{s.link.text} ↗</a>}
        </li>
      ))}
    </ol>
  )
}

/** Installed models with tick boxes: furnishing runs every ticked one, the other tools use the first. */
function ModelList() {
  const ai = useAI()
  const text = ai.models.filter((m) => !isVisionModel(m))
  const list = text.length ? text : ai.models
  if (!list.length) return null
  const on = chosenModels(ai.settings, ai.models)
  return (<>
    <div className="lbl-row"><span>Models ({on.length} of {list.length} chosen)</span></div>
    <div className="ai-pick">
      {list.map((m) => (
        <label key={m} className={'ai-model' + (on.includes(m) ? ' on' : '')}>
          <input type="checkbox" checked={on.includes(m)} disabled={ai.checking || !!ai.busy || (on.length === 1 && on[0] === m)} onChange={() => ai.toggleModel(m)} />
          <div><b>{m}</b><small>{[ai.sizes[m] ? fmtSize(ai.sizes[m]) : '', m === 'qwen2.5:14b' ? 'recommended' : ''].filter(Boolean).join(' · ')}</small></div>
        </label>
      ))}
    </div>
    <small className="muted">Tick several to compare their layouts. Qwen models plan best.</small>
  </>)
}

/** Top of the tab: is the local AI there, and which models does it use. */
function Connection() {
  const ai = useAI()
  const [open, setOpen] = useState(false)
  const d = ai.diag, ready = !!d?.ready
  const on = d ? chosenModels(ai.settings, ai.models) : []
  const show = !ready || open
  return (
    <div className="ai-setup">
      <div className={'ai-status ai-head ' + (ready ? 'ok' : d ? 'bad' : '')}>
        <i />
        <span>
          <b>{ready ? 'Everything works' : d ? 'Local AI is not connected' : 'Checking Ollama…'}</b>
          {ready && <small>Ollama{d.version ? ' ' + d.version : ''} · {on.length > 1 ? on.length + ' models' : on[0]}</small>}
        </span>
        {ready && <button className="btn sm" onClick={() => { useAssist.getState().cancel(); ai.stopModels() }} title="Stop the running model and free its memory. To quit Ollama itself, use its menu bar icon.">Stop model</button>}
        {ready
          ? <button className="btn sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Done' : 'Change'}</button>
          : d && <button className="btn sm" onClick={() => ai.refreshModels()} disabled={ai.checking}><Icon n="redo" size={14} /> {ai.checking ? 'Checking…' : 'Check again'}</button>}
      </div>
      {show && d && (
        <div className="ai-conn">
          {!ready && <SetupSteps />}
          <ModelList />
          <label className="slider">Ollama address
            <input type="text" value={ai.settings.url} onChange={(e) => ai.patch({ url: e.target.value })} onBlur={() => ai.refreshModels()} />
          </label>
          <div className="row2">
            {ready && <button className="btn sm" onClick={() => ai.testModel()} disabled={ai.checking}>{ai.checking ? 'Testing…' : 'Test the model'}</button>}
            <AiConnectButton label="Download models…" />
          </div>
          {d.answerMs && ready ? <small className="muted">Answered in {(d.answerMs / 1000).toFixed(1)} s</small> : null}
        </div>
      )}
    </div>
  )
}

function FurnishTab() {
  const ai = useAI()
  const assisting = useAssist((s) => !!s.busy)
  const saveAsVersion = useStore((s) => s.saveAsVersion)
  const [open, setOpen] = useState<string | null>(null)
  const cur = ai.variants.find((v) => v.id === ai.applied)
  const best = ai.variants[0]
  const count = ai.settings.variants * chosenModels(ai.settings, ai.models).length
  return (<>
    <p className="hint">The model plans each room, then the app checks every piece against the real walls, doors and windows.</p>
    {ai.busy ? (
      <div className="ai-busy">
        <div className="bar"><i style={{ width: Math.round(((ai.busy.i + 0.5) / ai.busy.n) * 100) + '%' }} /></div>
        <small>Variant {ai.busy.i + 1} of {ai.busy.n} · {ai.busy.note}</small>
        <button className="btn sm" onClick={ai.cancel}>Stop</button>
      </div>
    ) : (
      <button className="btn primary wide ai-go" onClick={ai.run} disabled={assisting}>
        <Icon n="sparkles" size={16} /> Furnish with AI · {count} variant{count > 1 ? 's' : ''}
      </button>
    )}
    {ai.error && <div className="warn">⚠ {ai.error}</div>}

    {ai.variants.length > 0 && (<>
      <div className="lbl-row"><span>Layouts ({ai.variants.length})</span><button className="btn sm" onClick={ai.clear}>Clear</button></div>
      <div className="variants">
        {ai.variants.map((v, i) => (
          <button key={v.id} className={'variant' + (ai.applied === v.id ? ' on' : '')} onClick={() => ai.apply(v.id)} title={[v.model, v.idea].filter(Boolean).join(' · ')}>
            <b>{i === 0 ? '★ ' : ''}{pct(v.match)}</b>
            <small>{v.furniture.length} items{v.filled ? ` · ${v.filled} by rules` : ''}</small>
          </button>
        ))}
      </div>
      {cur && (
        <div className="sel">
          <b>{cur === best ? '★ Best match' : 'Selected layout'} · {pct(cur.match)}</b>
          {cur.model && <small>Made by {cur.model}</small>}
          {cur.idea && <small>“{cur.idea}”</small>}
          <small>Model placed {cur.placed} items{cur.dropped ? `, ${cur.dropped} did not fit` : ''}{cur.filled ? `, ${cur.filled} essential added by rules` : ''} · {(cur.ms / 1000).toFixed(0)} s</small>
          {cur.blocked.length > 0 && <small className="conf">Narrow passage in: {cur.blocked.join(', ')}</small>}
          {cur.log.length > 0 && <button className="btn sm" onClick={() => setOpen(open === cur.id ? null : cur.id)}>{open === cur.id ? 'Hide' : 'Show'} what was adjusted ({cur.log.length})</button>}
          {open === cur.id && <ul className="ai-log">{cur.log.map((l, i) => <li key={i}>{l}</li>)}</ul>}
          <button className="btn sm" onClick={() => saveAsVersion(cur.furniture, 'AI layout ' + pct(cur.match))}>Keep as a layout version</button>
        </div>
      )}
    </>)}

    <details className="more">
      <summary>Wishes: what the layout should be good at</summary>
      <CriteriaPanel />
    </details>
    <details className="more">
      <summary>Generation settings</summary>
      <label className="slider">Variants per model: {ai.settings.variants}
        <input type="range" min={1} max={6} step={1} value={ai.settings.variants} onChange={(e) => ai.patch({ variants: +e.target.value })} />
      </label>
      <label className="slider">Creativity {ai.settings.temperature.toFixed(1)} <small>(higher = more different)</small>
        <input type="range" min={20} max={130} step={5} value={Math.round(ai.settings.temperature * 100)} onChange={(e) => ai.patch({ temperature: +e.target.value / 100 })} />
      </label>
      <label className="check"><input type="checkbox" checked={ai.settings.fillEssentials} onChange={(e) => ai.patch({ fillEssentials: e.target.checked })} /> add essentials the model forgot (bed, sofa, TV …)</label>
    </details>
  </>)
}

const MOODS = ['Scandinavian, light and calm', 'Warm and cosy', 'Loft with brick and dark wood', 'Bright and playful']

function StyleTab() {
  const a = useAssist()
  const busy = useAI((s) => !!s.busy) || !!a.busy
  const flatId = useStore((s) => s.flatId)
  const undo = useStore((s) => s.undo)
  const [mood, setMood] = useState(MOODS[0])
  const res = a.style?.flatId === flatId ? a.style : null
  return (<>
    <p className="hint">Describe a mood: the model picks wall colours, wall finishes and floors for every room.</p>
    <div className="ai-chips">{MOODS.map((m) => <button key={m} className={'btn sm' + (mood === m ? ' on' : '')} onClick={() => setMood(m)}>{m}</button>)}</div>
    <textarea className="ai-text" rows={2} value={mood} onChange={(e) => setMood(e.target.value)} aria-label="Mood" />
    {a.busy === 'style'
      ? <button className="btn wide" onClick={a.cancel}>Choosing colours… Stop</button>
      : <button className="btn primary wide ai-go" onClick={() => a.suggestStyle(mood.trim())} disabled={busy || !mood.trim()}><Icon n="palette" size={16} /> Suggest colours & floors</button>}
    {a.error && <div className="warn">⚠ {a.error}</div>}
    {res && (
      <div className="sel">
        <b>Applied to the flat</b>
        {res.idea && <small>“{res.idea}”</small>}
        {res.rows.map((r) => <small key={r.room} className="ai-swatch"><i style={{ background: r.wall }} />{r.name} · {r.finish} · {floorInfo(r.floor).label}</small>)}
        <button className="btn sm" onClick={() => { undo(); useAssist.setState({ style: null }) }}><Icon n="undo" size={14} /> Undo</button>
      </div>
    )}
  </>)
}

const QUESTIONS = ['Review my layout: what would you change?', 'How can the flat feel bigger?', 'Where can I add storage?']

function AskTab() {
  const a = useAssist()
  const busy = useAI((s) => !!s.busy) || !!a.busy
  const flatId = useStore((s) => s.flatId)
  const [q, setQ] = useState('')
  const res = a.answer?.flatId === flatId ? a.answer : null
  return (<>
    <p className="hint">Ask about this flat: the model sees its rooms, floors and furniture. It can be wrong, so check what it says.</p>
    <div className="ai-chips">{QUESTIONS.map((x) => <button key={x} className="btn sm" disabled={busy} onClick={() => { setQ(x); a.ask(x) }}>{x}</button>)}</div>
    <textarea className="ai-text" rows={3} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Your own question…" aria-label="Question" />
    {a.busy === 'ask'
      ? <button className="btn wide" onClick={a.cancel}>Thinking… Stop</button>
      : <button className="btn primary wide ai-go" onClick={() => a.ask(q.trim())} disabled={busy || !q.trim()}><Icon n="sparkles" size={16} /> Ask</button>}
    {a.error && <div className="warn">⚠ {a.error}</div>}
    {res && <div className="sel"><b>{res.question}</b><p className="ai-answer">{res.text}</p></div>}
  </>)
}

const TABS = [{ id: 'furnish', label: 'Furnish' }, { id: 'style', label: 'Style' }, { id: 'ask', label: 'Ask' }] as const

export function AiPanel() {
  const ready = useAI((s) => !!s.diag?.ready)
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('furnish')
  useEffect(() => { if (useAI.getState().diag === null) useAI.getState().refreshModels() }, [])
  return (<>
    <Connection />
    {ready && (<>
      <div className="seg" role="tablist">{TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => { useAssist.setState({ error: '' }); setTab(t.id) }}>{t.label}</button>)}</div>
      {tab === 'furnish' && <FurnishTab />}
      {tab === 'style' && <StyleTab />}
      {tab === 'ask' && <AskTab />}
    </>)}
  </>)
}
