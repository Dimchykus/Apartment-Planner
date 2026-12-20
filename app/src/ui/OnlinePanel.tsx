import { useCallback, useEffect, useState } from 'react'
import { FLATS } from '../flats'
import { isOnlineFlat, useStore } from '../store'
import { useUI } from './uiStore'
import { Icon } from './Icon'
import { isUserFlat } from '../lib/libraryActions'
import { canEdit, closeOnline, copyOnline, initAuth, listMine, listPublic, onlineConfigured, openOnline, publish, publishedAs, saveToServer, setAccess, setPassword, signIn, signOut, signUp, unlockOnline, unpublish, useOnline, type Listed } from '../lib/online'

const when = (iso: string) => new Date(iso).toLocaleDateString()
const useUser = () => { useEffect(() => { initAuth() }, []); return useOnline((s) => s.user) }

/** Sign in or create an account with an e-mail and a password: no letters to wait for. */
export function AuthForm() {
  const toast = useUI((u) => u.showToast)
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [create, setCreate] = useState(false), [busy, setBusy] = useState(false)
  const ok = /.+@.+\..+/.test(email) && pw.length >= 6
  const go = async () => {
    setBusy(true)
    const e = create ? await signUp(email.trim(), pw) : await signIn(email.trim(), pw)
    setBusy(false)
    if (e) toast(e)
  }
  return (
    <div className="on-form">
      <small className="muted">To publish a flat you need an account. Looking at public flats needs none.</small>
      <input type="email" autoComplete="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input type="password" autoComplete={create ? 'new-password' : 'current-password'} placeholder="Password (6+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok && go()} />
      <button className="btn primary wide" disabled={busy || !ok} onClick={go}>{create ? 'Create account' : 'Sign in'}</button>
      <small className="muted">{create ? 'Have an account? ' : 'New here? '}<a href="#" onClick={(e) => { e.preventDefault(); setCreate(!create) }}>{create ? 'Sign in' : 'Create an account'}</a></small>
    </div>
  )
}

/** Publish a flat of "My flats" (the current one first), with an optional password for editing. */
export function Publish({ onDone, flat }: { onDone: () => void; flat?: string }) {
  const toast = useUI((u) => u.showToast)
  const user = useOnline((s) => s.user)
  const flatId = useStore((s) => s.flatId)
  const mine = FLATS.filter((f) => isUserFlat(f.id))
  const [id, setId] = useState(mine.some((f) => f.id === (flat ?? flatId)) ? flat ?? flatId : mine[0]?.id ?? '')
  const [title, setTitle] = useState(''), [author, setAuthor] = useState(() => localStorage.getItem('planner-author') ?? (user?.email ?? '').split('@')[0])
  const [pub, setPub] = useState(true), [copy, setCopy] = useState(true), [pw, setPw] = useState(''), [busy, setBusy] = useState(false)
  const def = FLATS.find((f) => f.id === id)
  const again = !!publishedAs(id)
  const go = async () => {
    setBusy(true); localStorage.setItem('planner-author', author)
    const e = await publish(id, { title: title || def?.name.replace(/ · .*$/, '') || 'Flat', author, isPublic: pub, allowCopy: copy, password: pw })
    setBusy(false)
    if (e) toast(e); else { toast(again ? 'Updated online.' : 'Published.'); onDone() }
  }
  return (
    <div className="on-form">
      <select value={id} onChange={(e) => setId(e.target.value)} aria-label="Flat to publish">{mine.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
      <input type="text" placeholder={'Title (' + (def?.name.replace(/ · .*$/, '') ?? '') + ')'} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
      <input type="text" placeholder="Your name shown to others" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={40} />
      <label className="chk"><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} /> Show in Public flats</label>
      <label className="chk"><input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} /> Others may make their own copy</label>
      <input type="password" autoComplete="new-password" placeholder={again ? 'Editing password (empty = keep as is)' : 'Editing password (optional)'} value={pw} onChange={(e) => setPw(e.target.value)} />
      <small className="muted">Everybody can look at it. Only you, or somebody who knows the password, can change it. Layouts go along with the flat. The plan image is uploaded too: do not publish a plan that shows your address.</small>
      <button className="btn primary wide" disabled={busy || !id} onClick={go}><Icon n="upload" size={15} /> {again ? 'Update online' : 'Publish'}</button>
    </div>
  )
}

/** Mods → Online: the account and what you have published. The flats of others are in the menu, under "Public flats". */
export function OnlinePanel() {
  const toast = useUI((u) => u.showToast)
  const user = useUser()
  const [mine, setMine] = useState<Listed[]>([]), [publishing, setPublishing] = useState(false)
  const refresh = useCallback(async () => { try { setMine(await listMine()) } catch (e) { toast(e instanceof Error ? e.message : 'Could not load.') } }, [toast])
  useEffect(() => { if (onlineConfigured && user) refresh() }, [refresh, user])

  if (!onlineConfigured) return <p className="hint">Online is not set up: put <b>VITE_SUPABASE_URL</b> and <b>VITE_SUPABASE_ANON_KEY</b> in <b>app/.env.local</b> and restart (see <b>supabase/schema.sql</b>).</p>
  const act = async (e: string | null, ok?: string) => { if (e) toast(e); else { if (ok) toast(ok); refresh() } }
  return (<>
    <p className="hint">Flats other people made public are in the menu, in <b>Public flats</b>.</p>
    <div className="sel">
      <b>My published flats</b>
      {!user ? <AuthForm /> : (<>
        <small className="muted">{user.email} · <a href="#" onClick={(e) => { e.preventDefault(); signOut() }}>Sign out</a></small>
        <div className="on-list">
          {mine.map((g) => (
            <div key={g.id} className="on-item">
              <b>{g.title}</b>
              <small>{g.is_public ? 'In Public flats' : 'Hidden'}{g.allow_copy ? ' · copying allowed' : ''}{g.has_password ? ' · password set' : ''}</small>
              <div className="on-act">
                <button className="ibtn" title={g.is_public ? 'Hide from Public flats' : 'Show in Public flats'} onClick={async () => act(await setAccess(g.id, { is_public: !g.is_public }))}><Icon n={g.is_public ? 'globe' : 'lock'} size={15} /></button>
                <button className="ibtn" title={g.allow_copy ? 'Forbid copying' : 'Allow copying'} onClick={async () => act(await setAccess(g.id, { allow_copy: !g.allow_copy }))}><Icon n="copy" size={15} /></button>
                <button className="ibtn" title="Set, change or remove the editing password" onClick={async () => { const p = prompt('Editing password for "' + g.title + '" (at least 4 characters; empty = remove):'); if (p !== null) act(await setPassword(g.id, p), p ? 'Password saved.' : 'Password removed.') }}><Icon n="key" size={15} /></button>
                <button className="ibtn danger" title="Remove from online" onClick={async () => { if (confirm('Remove "' + g.title + '" from online? Your own copy stays.')) act(await unpublish(g.id)) }}><Icon n="trash" size={15} /></button>
              </div>
            </div>
          ))}
        </div>
        {publishing ? <Publish onDone={() => { setPublishing(false); refresh() }} /> : <button className="btn primary wide" onClick={() => setPublishing(true)}><Icon n="upload" size={15} /> Publish a flat</button>}
      </>)}
    </div>
  </>)
}

/** The menu folder with the flats everybody made public. */
export function PublicFlats() {
  const toast = useUI((u) => u.showToast)
  const user = useUser(), busy = useOnline((s) => s.busy)
  const [list, setList] = useState<Listed[] | null>(null), [q, setQ] = useState('')
  const load = useCallback(async () => { try { setList(await listPublic()) } catch (e) { toast(e instanceof Error ? e.message : 'Could not load Public flats.'); setList([]) } }, [toast])
  useEffect(() => { load() }, [load])
  const shown = (list ?? []).filter((g) => (g.title + ' ' + g.owner_name).toLowerCase().includes(q.trim().toLowerCase()))
  return (<>
    <input type="text" placeholder="Search by title or author" value={q} onChange={(e) => setQ(e.target.value)} />
    {list === null && <small className="muted">Loading…</small>}
    {list && !shown.length && <small className="muted">{list.length ? 'Nothing found.' : 'Nobody has published a flat yet. Mods → Online to publish yours.'}</small>}
    <div className="on-list">
      {shown.map((g) => (
        <div key={g.id} className="on-item">
          <b>{g.title}{g.owner === user?.id && <em className="pill"> yours</em>}</b>
          <small>{g.owner_name} · {g.rooms} rooms{g.area ? ' · ' + g.area + ' m²' : ''} · {when(g.created_at)}{g.has_password ? ' · 🔑' : ''}</small>
          <div className="on-act">
            <button className="btn sm" disabled={busy} onClick={async () => { const e = await openOnline(g.id); if (e) toast(e) }}>Open</button>
            {g.allow_copy && <button className="btn sm" title="Make your own copy that you can edit" onClick={async () => { const e = await copyOnline(g.id, true); toast(e ?? 'Copied to My flats: it is yours now.') }}>Copy</button>}
          </div>
        </div>
      ))}
    </div>
    <button className="btn wide" onClick={load}>Refresh</button>
  </>)
}

/** Under the flat picker: tells that a flat is somebody's, how to edit it, and holds "Save to server" for published flats. */
export function OnlineBar() {
  const toast = useUI((u) => u.showToast)
  const flatId = useStore((s) => s.flatId)
  const online = isOnlineFlat(flatId)
  const user = useUser()
  const meta = useOnline((s) => s.meta[flatId]), dirty = !!useOnline((s) => s.dirty[flatId]), busy = useOnline((s) => s.busy)
  const [asking, setAsking] = useState(false), [pw, setPw] = useState('')
  useOnline((s) => s.meta) // the password may have been entered
  const own = !online && isUserFlat(flatId), mineOnline = own && !!publishedAs(flatId)
  const [form, setForm] = useState(false)
  if (!onlineConfigured || (!online && !own)) return null
  const editable = online ? canEdit(flatId) : !!user
  const save = async () => {
    let e = await saveToServer(flatId)
    if (e === 'conflict') {
      if (!confirm('Somebody changed this flat online after you opened it. Overwrite their changes with yours?')) return
      e = await saveToServer(flatId, true)
    }
    toast(e ?? 'Saved to the server.')
  }
  const unlock = async () => { const e = await unlockOnline(flatId, pw); if (e) toast(e); else { setAsking(false); setPw(''); toast('Unlocked: you can edit this flat. Use "Save to server" to keep the changes.') } }
  return (
    <div className="online-view">
      <div className="ov-t">
        {own && !mineOnline ? 'Only on this computer' : online ? (editable ? (dirty ? 'Somebody\'s flat · changes not saved yet' : 'Somebody\'s flat · you can edit it') : 'Somebody\'s flat · view only') : (dirty ? 'Published · changes not saved yet' : 'Published online')}
        {online && !editable && !meta?.hasPassword && ' · only the author can edit'}
      </div>
      <div className="ov-b">
        {editable && (online || mineOnline) && <button className="btn sm primary" disabled={busy || !dirty} onClick={save} title={dirty ? 'Put your changes on the server' : 'No changes since the last save'}>Save to server</button>}
        {online && !editable && meta?.allowCopy && <button className="btn sm primary" title="Make your own copy in My flats and edit it" onClick={async () => { const e = await copyOnline(meta.row, true); toast(e ?? 'Copied to My flats: it is yours now.') }}><Icon n="copy" size={14} /> Make a copy</button>}
        {online && !editable && meta?.hasPassword && !asking && <button className="btn sm" onClick={() => setAsking(true)}><Icon n="key" size={14} /> Edit with password</button>}
        {own && <button className={'btn sm' + (mineOnline ? '' : ' primary')} onClick={() => setForm(!form)} title={mineOnline ? 'Change how it is shown, the password, or remove it' : 'Show this flat to everybody'}><Icon n="globe" size={14} /> {mineOnline ? 'Public settings' : 'Make public'}</button>}
        {online && <button className="btn sm" onClick={() => closeOnline()}>Close</button>}
      </div>
      {own && form && (user ? <Publish flat={flatId} onDone={() => setForm(false)} /> : <AuthForm />)}
      {asking && <div className="ov-pw"><input type="password" autoFocus placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && unlock()} /><button className="btn sm primary" disabled={!pw} onClick={unlock}>Unlock</button></div>}
    </div>
  )
}
