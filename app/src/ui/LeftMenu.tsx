import { useEffect, useState, type ReactNode } from 'react'
import { useUI, type Popup } from './uiStore'
import { Icon } from './Icon'
import { useStore } from '../store'
import { FLATS } from '../flats'
import { onlineConfigured, useOnline } from '../lib/online'
import { OnlineBar, OnlinePanel, PublicFlats } from './OnlinePanel'
import { StageBanner, VersionsPanel } from './VersionsCard'
import { Card, Library, Overview, Scene, Share } from './Sidebar'

const ITEMS: { id: Popup; label: string; icon: string }[] = [
  { id: 'flats', label: 'Flats', icon: 'home' },
  { id: 'layouts', label: 'Layouts', icon: 'layers' },
  { id: 'online', label: 'Online', icon: 'globe' },
  { id: 'share', label: 'Share', icon: 'share' },
  { id: 'settings', label: 'Settings', icon: 'sliders' },
]

/** Flat picker with its online state, the list of my flats and the overview. */
function FlatsPopup() {
  return (<>
    <OnlineBar />
    <Library />
    <Card id="overview" title="Overview" icon="home" dflt={false}><Overview /></Card>
  </>)
}

function OnlinePopup() {
  const user = useOnline((s) => s.user), letter = useOnline((s) => s.letter)
  const [tab, setTab] = useState<'public' | 'mine'>(letter ? 'mine' : 'public')
  if (!onlineConfigured) return <p className="hint">Online is not set up: put <b>VITE_SUPABASE_URL</b> and <b>VITE_SUPABASE_ANON_KEY</b> in <b>app/.env.local</b> and restart (see <b>supabase/schema.sql</b>).</p>
  return (<>
    <div className="seg">
      <button className={tab === 'public' ? 'on' : ''} onClick={() => setTab('public')}>Public flats</button>
      <button className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>{user ? 'My account' : 'Sign in'}</button>
    </div>
    {tab === 'public' ? <PublicFlats /> : <OnlinePanel />}
  </>)
}

const BODY: Record<Popup, { title: string; body: () => ReactNode }> = {
  flats: { title: 'Flats', body: () => <FlatsPopup /> },
  layouts: { title: 'Furniture layouts', body: () => <><StageBanner /><VersionsPanel /></> },
  online: { title: 'Online', body: () => <OnlinePopup /> },
  share: { title: 'Share & backup', body: () => <Share /> },
  settings: { title: 'Settings', body: () => <Scene /> },
}

/** Slim icon rail on the left; each button opens a window beside it. */
export function LeftMenu() {
  const popup = useUI((s) => s.popup)
  const setPopup = useUI((s) => s.setPopup)
  const [open, setOpen] = useState(false) // phones: the rail is one button that unfolds
  const verCount = useStore((s) => s.versions.length)
  const flatName = useStore((s) => FLATS.find((f) => f.id === s.flatId)?.name.replace(/ · .*$/, '') ?? '')
  useUI((x) => x.flatsVersion)
  useEffect(() => {
    if (!popup) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setPopup(null) }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [popup, setPopup])
  const items = ITEMS.filter((i) => i.id !== 'online' || onlineConfigured)
  return (<>
    <nav className={'rail' + (open ? ' open' : '')} aria-label="Menu">
      <button className="rail-b rail-toggle" onClick={() => setOpen(!open)} aria-label="Menu"><Icon n={open ? 'x' : 'menu'} size={20} /></button>
      {items.map((i) => (
        <button key={i.id} className={'rail-b' + (popup === i.id ? ' on' : '')} aria-pressed={popup === i.id} title={i.id === 'flats' ? flatName || i.label : i.label} onClick={() => { setPopup(popup === i.id ? null : i.id); setOpen(false) }}>
          <Icon n={i.icon} size={19} /><span>{i.label}</span>{i.id === 'layouts' && verCount > 1 && <em className="pill">{verCount}</em>}
        </button>
      ))}
    </nav>
    {popup && (
      <div className="pop-back" onPointerDown={() => setPopup(null)}>
        <section className="pop" role="dialog" aria-label={BODY[popup].title} onPointerDown={(e) => e.stopPropagation()}>
          <header className="side-h">
            <div className="side-t"><b>{BODY[popup].title}</b>{popup === 'flats' && <small>{flatName}</small>}</div>
            <button className="ibtn" onClick={() => setPopup(null)} aria-label="Close"><Icon n="x" /></button>
          </header>
          <div className="side-body">{BODY[popup].body()}</div>
        </section>
      </div>
    )}
  </>)
}
