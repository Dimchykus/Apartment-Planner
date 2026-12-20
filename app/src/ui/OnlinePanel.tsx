import { useCallback, useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { FLATS } from '../flats'
import { isOnlineFlat, useStore } from '../store'
import { useUI } from './uiStore'
import { Icon } from './Icon'
import { isUserFlat } from '../lib/libraryActions'
import { checkCode, closeOnline, copyOnline, listMine, listPublic, onUser, onlineConfigured, openOnline, publish, publishedAs, sendLink, setAccess, signOut, unpublish, type Listed } from '../lib/online'

const when = (iso: string) => new Date(iso).toLocaleDateString()

function SignIn() {
  const toast = useUI((u) => u.showToast)
  const [email, setEmail] = useState(''), [sent, setSent] = useState(false), [code, setCode] = useState(''), [busy, setBusy] = useState(false)
  const send = async () => { setBusy(true); const e = await sendLink(email.trim()); setBusy(false); if (e) toast(e); else setSent(true) }
  const check = async () => { setBusy(true); const e = await checkCode(email.trim(), code.trim()); setBusy(false); if (e) toast(e) }
  return (
    <div className="on-form">
      <small className="muted">Looking at flats needs no account. To publish yours, sign in with your e-mail: no password, we send a link.</small>
      <input type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      <button className="btn primary wide" disabled={busy || !/.+@.+\..+/.test(email)} onClick={send}>{sent ? 'Send again' : 'Send me a link'}</button>
      {sent && (<>
        <small className="muted">Open the link in the e-mail, or type the code from it (if there is one).</small>
        <div className="row2"><input type="text" inputMode="numeric" placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)} /><button className="btn" disabled={busy || !code.trim()} onClick={check}>Enter</button></div>
      </>)}
    </div>
  )
}

function Publish({ user, onDone }: { user: User; onDone: () => void }) {
  const toast = useUI((u) => u.showToast)
  const flatId = useStore((s) => s.flatId)
  const mine = FLATS.filter((f) => isUserFlat(f.id) && !isOnlineFlat(f.id))
  const [id, setId] = useState(mine.some((f) => f.id === flatId) ? flatId : mine[0]?.id ?? '')
  const [title, setTitle] = useState(''), [author, setAuthor] = useState(() => localStorage.getItem('planner-author') ?? (user.email ?? '').split('@')[0])
  const [pub, setPub] = useState(true), [copy, setCopy] = useState(false), [busy, setBusy] = useState(false)
  const def = FLATS.find((f) => f.id === id)
  const again = !!publishedAs(id)
  const go = async () => {
    setBusy(true); localStorage.setItem('planner-author', author)
    const e = await publish(id, { title: title || def?.name.replace(/ · .*$/, '') || 'Flat', author, isPublic: pub, allowCopy: copy })
    setBusy(false)
    if (e) toast(e); else { toast(again ? 'Updated online.' : 'Published.'); onDone() }
  }
  return (
    <div className="on-form">
      <select value={id} onChange={(e) => setId(e.target.value)} aria-label="Flat to publish">{mine.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
      <input type="text" placeholder={'Title (' + (def?.name.replace(/ · .*$/, '') ?? '') + ')'} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
      <input type="text" placeholder="Your name shown to others" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={40} />
      <label className="chk"><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} /> Show in the public gallery</label>
      <label className="chk"><input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} /> Others may copy it into their flats</label>
      <small className="muted">The plan image, walls, furniture and settings are uploaded. Do not publish a plan that shows your address.</small>
      <button className="btn primary wide" disabled={busy || !id} onClick={go}><Icon n="upload" size={15} /> {again ? 'Update online' : 'Publish'}</button>
    </div>
  )
}

export function OnlinePanel() {
  const toast = useUI((u) => u.showToast)
  const flatId = useStore((s) => s.flatId)
  const [user, setUser] = useState<User | null>(null)
  const [gallery, setGallery] = useState<Listed[] | null>(null), [mine, setMine] = useState<Listed[]>([]), [busy, setBusy] = useState(false)
  const [publishing, setPublishing] = useState(false)
  useEffect(() => { let off = () => {}; onUser(setUser).then((f) => { off = f }); return () => off() }, [])
  const refresh = useCallback(async () => {
    try { const [g, m] = await Promise.all([listPublic(), listMine()]); setGallery(g); setMine(m) } catch (e) { toast(e instanceof Error ? e.message : 'Could not load the gallery.'); setGallery([]) }
  }, [toast])
  useEffect(() => { if (onlineConfigured) refresh() }, [refresh, user?.id])

  if (!onlineConfigured) return <p className="hint">Online is not set up: put <b>VITE_SUPABASE_URL</b> and <b>VITE_SUPABASE_ANON_KEY</b> in <b>app/.env.local</b> and restart (see <b>supabase/schema.sql</b>).</p>

  const look = async (id: string) => { setBusy(true); const e = await openOnline(id); setBusy(false); if (e) toast(e) }
  const copy = async (id: string) => { const e = await copyOnline(id); toast(e ?? 'Copied to My flats.') }
  const access = async (r: Listed, p: { is_public?: boolean; allow_copy?: boolean }) => { const e = await setAccess(r.id, p); if (e) toast(e); else refresh() }
  const remove = async (r: Listed) => { if (!confirm('Remove "' + r.title + '" from online? Your own copy stays.')) return; const e = await unpublish(r.id); if (e) toast(e); else refresh() }
  const others = (gallery ?? []).filter((g) => g.owner !== user?.id)

  return (<>
    {isOnlineFlat(flatId) && <div className="online-view"><span>Looking at somebody's flat</span><button className="btn sm" onClick={() => closeOnline()}>Close</button></div>}
    <div className="sel">
      <b>Gallery</b>
      {gallery === null && <small className="muted">Loading…</small>}
      {gallery && !others.length && <small className="muted">Nobody has published a flat yet.</small>}
      <div className="on-list">
        {others.map((g) => (
          <div key={g.id} className="on-item">
            <b>{g.title}</b>
            <small>{g.owner_name} · {g.rooms} rooms{g.area ? ' · ' + g.area + ' m²' : ''} · {when(g.created_at)}</small>
            <div className="on-act">
              <button className="btn sm" disabled={busy} onClick={() => look(g.id)}>View</button>
              {g.allow_copy && <button className="ibtn" title="Copy into My flats" onClick={() => copy(g.id)}><Icon n="copy" size={15} /></button>}
            </div>
          </div>
        ))}
      </div>
      <button className="btn wide" onClick={refresh}>Refresh</button>
    </div>
    <div className="sel">
      <b>My published flats</b>
      {!user ? <SignIn /> : (<>
        <small className="muted">{user.email} · <a href="#" onClick={(e) => { e.preventDefault(); signOut() }}>Sign out</a></small>
        <div className="on-list">
          {mine.map((g) => (
            <div key={g.id} className="on-item">
              <b>{g.title}</b>
              <small>{g.is_public ? 'In the gallery' : 'Hidden'}{g.allow_copy ? ' · copying allowed' : ''}</small>
              <div className="on-act">
                <button className="ibtn" title={g.is_public ? 'Hide from the gallery' : 'Show in the gallery'} onClick={() => access(g, { is_public: !g.is_public })}><Icon n={g.is_public ? 'globe' : 'lock'} size={15} /></button>
                <button className="ibtn" title={g.allow_copy ? 'Forbid copying' : 'Allow copying'} onClick={() => access(g, { allow_copy: !g.allow_copy })}><Icon n="copy" size={15} /></button>
                <button className="ibtn danger" title="Remove from online" onClick={() => remove(g)}><Icon n="trash" size={15} /></button>
              </div>
            </div>
          ))}
        </div>
        {publishing ? <Publish user={user} onDone={() => { setPublishing(false); refresh() }} /> : <button className="btn primary wide" onClick={() => setPublishing(true)}><Icon n="upload" size={15} /> Publish a flat</button>}
      </>)}
    </div>
  </>)
}
