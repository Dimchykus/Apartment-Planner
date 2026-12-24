import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore, type Mode } from '../store'
import { useUI, isTouch, aiAllowed } from './uiStore'
import { Icon } from './Icon'
import { FLATS } from '../flats'
import { resetTouchInput } from './touch'
import { MODS } from './mods'
import { useLocked } from '../lib/online'
import { FEEDBACK_URL } from '../lib/feedback'

export function takeScreenshot() {
  const c = document.querySelector('canvas')
  if (!c) return
  c.toBlob((b) => {
    if (!b) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(b)
    a.download = 'flat-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.png'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }, 'image/png')
}

/** The button for the extra modes (sun, utilities, Wi-Fi …) and the list it opens. The button takes the icon and the name of the mode that is on. */
function Mods() {
  const mode = useStore((s) => s.mode), cur = MODS.find((q) => q.id === mode), locked = useLocked()
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number } | null>(null), btn = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null)
  const close = (back = false) => { setAt(null); if (back) btn.current?.focus() }
  const toggle = () => {
    if (at) return close()
    const b = btn.current!.getBoundingClientRect(), w = Math.min(300, innerWidth - 16), left = Math.max(8, Math.min(innerWidth - w - 8, b.left + b.width / 2 - w / 2))
    setAt(b.top > innerHeight / 2 ? { left, bottom: innerHeight - b.top + 12 } : { left, top: b.bottom + 10 }) // phones have the bar at the top
  }
  useEffect(() => {
    if (!at) return
    ;(list.current?.querySelector<HTMLElement>('.on') ?? list.current?.querySelector('button'))?.focus()
    const out = (e: PointerEvent) => { const t = e.target as Node; if (!list.current?.contains(t) && !btn.current?.contains(t)) setAt(null) }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setAt(null); btn.current?.focus() }
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      if (step && list.current) { e.preventDefault(); const all = [...list.current.querySelectorAll('button')], i = all.indexOf(document.activeElement as HTMLButtonElement); all[(i + step + all.length) % all.length].focus() }
    }
    const gone = () => setAt(null)
    addEventListener('pointerdown', out, true); addEventListener('keydown', key, true); addEventListener('resize', gone)
    return () => { removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true); removeEventListener('resize', gone) }
  }, [at])
  const go = (id: Mode) => {
    document.exitPointerLock?.(); resetTouchInput()
    useStore.getState().setMode(id); close(true)
  }
  return (<>
    <button ref={btn} className={'mbtn' + (cur ? ' on' : '')} onClick={toggle} aria-haspopup="menu" aria-expanded={!!at} title={cur ? `${cur.label}: choose another mod` : 'More modes: ' + MODS.map((q) => q.label).join(', ')}>
      <Icon n={cur?.icon ?? 'grid'} size={19} /><span>{cur?.label ?? 'Mods'}<Icon n="down" size={10} /></span>
    </button>
    {at && createPortal(
      <div ref={list} className="mods" role="menu" aria-label="Mods" style={at}>
        {MODS.filter((q) => !(locked && (q.id === 'utilities' || q.id === 'money'))).map((q) => (
          <button key={q.id} role="menuitemradio" aria-checked={mode === q.id} className={mode === q.id ? 'on' : ''} onClick={() => go(q.id)}>
            <i><Icon n={q.icon} size={20} /></i><span><b>{q.label}</b><small>{q.text}</small></span>
          </button>
        ))}
      </div>, document.body)}
  </>)
}

type Item = { id: string; label: string; icon: string; active: boolean; go: () => void }

export function ModeBar() {
  const mode = useStore((s) => s.mode)
  const stage = useStore((s) => s.stage)
  const locked = useLocked() // somebody's flat that cannot be changed: no editing modes
  const setMode = useStore((s) => s.setMode)
  const on2d = useUI((s) => s.on2d)
  const setOn2d = useUI((s) => s.setOn2d)
  const setMenuOpen = useUI((s) => s.setMenuOpen)
  const exitLock = () => document.exitPointerLock?.()
  const view2d = on2d && mode !== 'walk' && mode !== 'fly'
  const set = (m: Mode, two = false) => () => {
    exitLock(); resetTouchInput(); setOn2d(two); setMode(m)
    if ((m === 'walk' || m === 'fly') && window.innerWidth < 760) setMenuOpen(false) // phones: give the whole screen to the view
  }
  const sizes: Item = { id: 'dims', label: 'Sizes', icon: 'ruler', active: mode === 'dims', go: () => { exitLock(); setMode('dims') } }
  const groups: { name: string; items: Item[] }[] = [
    { name: 'View', items: [
      { id: 'orbit', label: 'Orbit', icon: 'orbit', active: mode === 'view' && !view2d, go: set('view') },
      { id: '2d', label: '2D', icon: 'plan', active: view2d && mode === 'view', go: () => { exitLock(); setOn2d(true); if (mode === 'walk' || mode === 'fly') setMode('view') } },
      { id: 'walk', label: 'Walk', icon: 'walk', active: mode === 'walk', go: set('walk') },
      { id: 'fly', label: 'Fly', icon: 'fly', active: mode === 'fly', go: set('fly') },
      ...(locked ? [sizes] : []), // somebody else's flat: measuring is still allowed, the rest of "Edit" is hidden
    ] },
    { name: 'Edit', items: [
      { id: 'openings', label: 'Openings', icon: 'door', active: mode === 'openings', go: () => { exitLock(); setMode('openings') } }, // doors and windows (walls are set in the plan tracer)
      { id: 'furniture', label: 'Furniture', icon: 'box', active: mode === 'furniture', go: () => { exitLock(); setMode('furniture') } },
      { id: 'move', label: 'Move', icon: 'move', active: mode === 'move', go: () => { exitLock(); setMode('move') } },
      { id: 'rooms', label: 'Rooms', icon: 'rooms', active: mode === 'rooms', go: () => { exitLock(); setMode('rooms') } },
      { id: 'style', label: 'Style', icon: 'palette', active: mode === 'style', go: () => { exitLock(); setMode('style') } },
      sizes,
    ] },
    ...(aiAllowed ? [{ name: 'AI', items: [ // everything that needs the local AI lives in its own tab
      { id: 'ai', label: 'AI', icon: 'sparkles', active: mode === 'ai', go: () => { exitLock(); setMode('ai') } },
    ] }] : []),
  ]
  return (
    <nav className="modebar" aria-label="Modes">
      {groups.filter((g) => !(locked && g.name !== 'View')).map((g) => (
        <div key={g.name} className="mgroup">
          {g.items.map((i) => (
            <button key={i.id} className={'mbtn' + (i.active ? ' on' : '')} onClick={i.go} disabled={stage === 'setup' && ['furniture', 'move', 'ai'].includes(i.id)} title={stage === 'setup' && ['furniture', 'move', 'ai'].includes(i.id) ? 'Finish the flat setup first' : i.label} aria-pressed={i.active}>
              <Icon n={i.icon} size={19} /><span>{i.label}</span>
            </button>
          ))}
          {g.name === 'View' && <Mods />}
        </div>
      ))}
    </nav>
  )
}

export function TopBar() {
  const flatId = useStore((s) => s.flatId)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const menuOpen = useUI((s) => s.menuOpen)
  const setMenuOpen = useUI((s) => s.setMenuOpen)
  const theme = useUI((s) => s.theme)
  const setTheme = useUI((s) => s.setTheme)
  const setHelp = useUI((s) => s.setHelp)
  useUI((x) => x.flatsVersion)
  const locked = useLocked()
  const name = FLATS.find((f) => f.id === flatId)?.name.replace(/ · .*$/, '') ?? ''
  const fs = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.() }
  useEffect(() => {
    const shot = () => takeScreenshot()
    document.addEventListener('planner-screenshot', shot)
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return
      if (useUI.getState().tracer || useUI.getState().page) return
      if (e.code === 'KeyH' && !e.ctrlKey && !e.metaKey) { const u = useUI.getState(); if (window.innerWidth < 760) setMenuOpen(!u.menuOpen); else u.setToolsOpen(!u.toolsOpen) }
      if (e.key === '?') setHelp(true)
      if (e.key === '0' && !e.ctrlKey && !e.metaKey && !e.altKey) useUI.getState().resetView()
    }
    addEventListener('keydown', key)
    return () => { document.removeEventListener('planner-screenshot', shot); removeEventListener('keydown', key) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {!menuOpen && window.innerWidth < 760 && (
        <button className="fab-menu" onClick={() => setMenuOpen(true)} aria-label="Show menu" title="Show menu (H)">
          <Icon n="sliders" size={20} /><span>{name}</span>
        </button>
      )}
      <div className="topbar">
        {!locked && <><button className="ibtn glass" disabled={!canUndo} onClick={undo} title="Undo (Ctrl+Z)"><Icon n="undo" /></button>
        <button className="ibtn glass" disabled={!canRedo} onClick={redo} title="Redo (Ctrl+Y)"><Icon n="redo" /></button>
        <span className="sep" /></>}
        <button className="ibtn glass" onClick={() => useUI.getState().resetView()} title="Reset view (0)" aria-label="Reset view"><Icon n="home" /></button>
        <button className="ibtn glass" onClick={takeScreenshot} title="Save a picture"><Icon n="camera" /></button>
        {!isTouch && <button className="ibtn glass" onClick={fs} title="Full screen"><Icon n="full" /></button>}
        <button className="ibtn glass" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="Light / dark"><Icon n={theme === 'dark' ? 'sun' : 'moon'} /></button>
        <button className="ibtn glass" onClick={() => setHelp(true)} title="Help (?)"><Icon n="help" /></button>
      </div>
    </>
  )
}

export function Toast() {
  const t = useUI((s) => s.toast)
  return t ? <div className="toast" role="status">{t}</div> : null
}

export function Help() {
  const u = useUI()
  if (!u.helpOpen) return null
  const touch = isTouch
  return (
    <div className="modal" onClick={() => u.setHelp(false)}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Help">
        <button className="ibtn modal-x" onClick={() => u.setHelp(false)} aria-label="Close"><Icon n="x" /></button>
        <h2>Welcome to Flat Planner</h2>
        <p className="lead">See your flat in 3D before you move in: walk through it, try furniture, plan wiring and budget.</p>
        <div className="steps3">
          <div><b>1</b><h4>Your plan</h4><p>Upload a picture of your floor plan. The app finds the walls, you check them.</p></div>
          <div><b>2</b><h4>Furnish</h4><p>Open <b>Furniture</b> and press <b>Auto-furnish</b>, then move things as you like.</p></div>
          <div><b>3</b><h4>Look around</h4><p>{touch ? 'One finger turns, two zoom.' : 'Drag to turn, wheel to zoom, right-drag to move.'} <b>Walk</b> takes you inside.</p></div>
        </div>
        {!touch && (
          <details className="keys">
            <summary>Keyboard shortcuts</summary>
            <dl>
              <dt><kbd>H</kbd></dt><dd>show / hide the settings panel</dd>
              <dt><kbd>0</kbd></dt><dd>reset the camera view</dd>
              <dt><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Y</kbd></dt><dd>undo / redo</dd>
              <dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>walk / fly · <kbd>Shift</kbd> faster · <kbd>Space</kbd> / <kbd>C</kbd> jump / crouch (walk), up / down (fly) · <kbd>E</kbd> use</dd>
              <dt><kbd>R</kbd> <kbd>Q</kbd> <kbd>E</kbd> <kbd>Del</kbd></dt><dd>rotate / remove the selected furniture</dd>
              <dt><kbd>Esc</kbd></dt><dd>release the mouse · cancel</dd>
            </dl>
          </details>
        )}
        <div className="modal-f">
          <small>Saved in this browser.{location.protocol !== 'file:' && <> <a href="/privacy.html" target="_blank" rel="noopener">Privacy</a> · <a href="/about.html" target="_blank" rel="noopener">About</a></>} · <a href={FEEDBACK_URL} target="_blank" rel="noopener">Send feedback</a></small>
          <button className="btn" onClick={() => u.setHelp(false)}>Look at the example</button>
          <button className="btn primary" onClick={() => { u.setHelp(false); u.openTracer(null) }}><Icon n="upload" size={15} /> Upload my plan</button>
        </div>
      </div>
    </div>
  )
}
