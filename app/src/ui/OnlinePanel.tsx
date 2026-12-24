import { useCallback, useEffect, useState } from 'react'
import type * as React from 'react'
import { FLATS } from '../flats'
import { isOnlineFlat, useStore } from '../store'
import { useUI } from './uiStore'
import { Icon } from './Icon'
import { isUserFlat } from '../lib/libraryActions'
import { canEdit, closeOnline, copyOnline, deleteAccount, discardChanges, explain, initAuth, listMine, listPublic, onlineConfigured, openOnline, publish, publishedAs, refreshOnline, renameOnline, reportFlat, saveToServer, setAccess, signIn, signOut, signUp, unpublish, useOnline, type Listed } from '../lib/online'

const when = (iso: string) => new Date(iso).toLocaleDateString()
const useUser = () => { useEffect(() => { initAuth() }, []); return useOnline((s) => s.user) }

/** Sign in or create an account with an e-mail and a password: no letters to wait for. */
export function AuthForm() {
  const toast = useUI((u) => u.showToast)
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [create, setCreate] = useState(false), [busy, setBusy] = useState(false)
  const ok = /.+@.+\..+/.test(email) && pw.length >= (create ? 8 : 6) // accounts made earlier may have 6
  const go = async () => {
    setBusy(true)
    const e = create ? await signUp(email.trim(), pw) : await signIn(email.trim(), pw)
    setBusy(false)
    if (e) toast(e)
  }
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && ok && !busy) go() }
  return (
    <div className="on-form">
      <small className="muted">To publish a flat you need an account. Looking at public flats needs none.</small>
      <input type="email" autoComplete="email" placeholder="E-mail" aria-label="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={enter} />
      <input type="password" autoComplete={create ? 'new-password' : 'current-password'} placeholder={create ? 'Password (8+ characters)' : 'Password'} aria-label="Password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={enter} />
      {create && <small className="muted">Keep the password safe: we send no letters, so it cannot be restored.</small>}
      <button className="btn primary wide" disabled={busy || !ok} onClick={go}>{create ? 'Create account' : 'Sign in'}</button>
      <small className="muted">{create ? 'Have an account? ' : 'New here? '}<a href="#" onClick={(e) => { e.preventDefault(); setCreate(!create) }}>{create ? 'Sign in' : 'Create an account'}</a></small>
    </div>
  )
}

/** Publish a flat of "My flats" (the current one first). */
export function Publish({ onDone, flat }: { onDone: () => void; flat?: string }) {
  const toast = useUI((u) => u.showToast)
  const user = useOnline((s) => s.user)
  const flatId = useStore((s) => s.flatId)
  const mine = FLATS.filter((f) => isUserFlat(f.id))
  const [id, setId] = useState(mine.some((f) => f.id === (flat ?? flatId)) ? flat ?? flatId : mine[0]?.id ?? '')
  const [title, setTitle] = useState(''), [author, setAuthor] = useState(() => localStorage.getItem('planner-author') ?? (user?.email ?? '').split('@')[0])
  const [pub, setPub] = useState(true), [copy, setCopy] = useState(true), [busy, setBusy] = useState(false)
  const def = FLATS.find((f) => f.id === id)
  const again = !!publishedAs(id)
  const go = async () => {
    setBusy(true); try { localStorage.setItem('planner-author', author) } catch { /* typed again next time */ }
    const e = await publish(id, { title: title || def?.name.replace(/ · .*$/, '') || 'Flat', author, isPublic: pub, allowCopy: copy }).catch(explain)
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
      <small className="muted">Everybody can look at it. Only you, signed in, can change it. Layouts go along with the flat. The plan image is uploaded too: do not publish a plan that shows your address.</small>
      <button className="btn primary wide" disabled={busy || !id} onClick={go}><Icon n="upload" size={15} /> {again ? 'Update online' : 'Publish'}</button>
    </div>
  )
}

/** Online popup, tab "My account": sign in and the flats you published. */
export function OnlinePanel() {
  const toast = useUI((u) => u.showToast)
  const user = useUser()
  const [mine, setMine] = useState<Listed[]>([]), [publishing, setPublishing] = useState(false)
  const refresh = useCallback(async () => { try { setMine(await listMine()) } catch (e) { toast(explain(e)) } }, [toast])
  useEffect(() => { if (onlineConfigured && user) refresh() }, [refresh, user])

  if (!onlineConfigured) return <p className="hint">Online is not set up: put <b>VITE_SUPABASE_URL</b> and <b>VITE_SUPABASE_ANON_KEY</b> in <b>app/.env.local</b> and restart (see <b>supabase/schema.sql</b>).</p>
  const act = async (e: string | null, ok?: string) => { if (e) toast(e); else { if (ok) toast(ok); refresh() } }
  return (<>
    <div className="sel">
      <b>My published flats</b>
      {!user ? <AuthForm /> : (<>
        <small className="muted">{user.email} · <a href="#" onClick={(e) => { e.preventDefault(); signOut() }}>Sign out</a></small>
        <div className="on-list">
          {mine.map((g) => (
            <div key={g.id} className="on-item">
              <b>{g.title}</b>
              <small>{g.is_public ? 'In Public flats' : 'Hidden'}{g.allow_copy ? ' · copying allowed' : ''}</small>
              <div className="on-act">
                <button className="ibtn" title="Rename" onClick={async () => { const n = prompt('Flat name', g.title); if (n?.trim() && n.trim() !== g.title) act(await renameOnline(g.id, n), 'Renamed.') }}><Icon n="edit" size={15} /></button>
                <button className="ibtn" title={g.is_public ? 'Hide from Public flats' : 'Show in Public flats'} onClick={async () => act(await setAccess(g.id, { is_public: !g.is_public }))}><Icon n={g.is_public ? 'globe' : 'lock'} size={15} /></button>
                <button className="ibtn" title={g.allow_copy ? 'Forbid copying' : 'Allow copying'} onClick={async () => act(await setAccess(g.id, { allow_copy: !g.allow_copy }))}><Icon n="copy" size={15} /></button>
                <button className="ibtn danger" title="Remove from online" onClick={async () => { if (confirm('Remove "' + g.title + '" from online? Your own copy stays.')) act(await unpublish(g.id)) }}><Icon n="trash" size={15} /></button>
              </div>
            </div>
          ))}
        </div>
        {publishing ? <Publish onDone={() => { setPublishing(false); refresh() }} /> : <button className="btn primary wide" onClick={() => setPublishing(true)}><Icon n="upload" size={15} /> Publish a flat</button>}
        <small className="muted"><a href="#" onClick={async (e) => {
          e.preventDefault()
          if (!confirm('Delete the account ' + user.email + ' and everything published with it? The flats in this browser stay. This cannot be undone.')) return
          toast(await deleteAccount() ?? 'The account is deleted.')
        }}>Delete my account</a></small>
      </>)}
    </div>
  </>)
}

/** The menu folder with the flats everybody made public. */
export function PublicFlats() {
  const toast = useUI((u) => u.showToast)
  const user = useUser(), busy = useOnline((s) => s.busy), opened = useOnline((s) => s.meta)
  const [list, setList] = useState<Listed[] | null>(null), [q, setQ] = useState('')
  const load = useCallback(async () => { try { setList(await listPublic()) } catch (e) { toast(explain(e)); setList([]) } }, [toast])
  useEffect(() => { load() }, [load])
  const shown = (list ?? []).filter((g) => (g.title + ' ' + g.owner_name).toLowerCase().includes(q.trim().toLowerCase()))
  return (<>
    <input type="text" placeholder="Search by title or author" value={q} onChange={(e) => setQ(e.target.value)} />
    {list === null && <small className="muted">Loading…</small>}
    {list && !shown.length && <small className="muted">{list.length ? 'Nothing found.' : 'Nobody has published a flat yet.'}</small>}
    <div className="on-list">
      {shown.map((g) => (
        <div key={g.id} className="on-item">
          <b>{g.title}{g.owner === user?.id && <em className="pill"> yours</em>}</b>
          <small>{g.owner_name} · {g.rooms} rooms{g.area ? ' · ' + g.area + ' m²' : ''} · {when(g.created_at)}</small>
          <div className="on-act">
            <button className="btn sm" disabled={busy} onClick={async () => { const e = await openOnline(g.id); if (e) toast(e); else useUI.getState().setPopup(null) }}>Open</button>
            {Object.entries(opened).filter(([, m]) => m.row === g.id).map(([fid]) => (
              <button key={fid} className="btn sm" disabled={busy} title="Load the author's latest version" onClick={async () => { const r = await refreshOnline(fid); toast(typeof r === 'object' ? r.error : r === 'updated' ? 'Updated to the latest version.' : 'You have the latest version.') }}>Update</button>
            ))}
            {g.allow_copy && <button className="btn sm" title="Make your own copy that you can edit" onClick={async () => { const e = await copyOnline(g.id, true); toast(e ?? 'Copied to My flats: it is yours now.') }}>Copy</button>}
            {g.owner !== user?.id && <button className="btn sm" title="Tell us that this flat should not be here" onClick={async () => { const why = prompt('What is wrong with "' + g.title + '"?'); if (why?.trim()) toast(await reportFlat(g.id, why) ?? 'Thank you, we will look at it.') }}>Report</button>}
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
  const meta = useOnline((s) => s.meta[flatId]), dirty = !!useOnline((s) => s.dirty[flatId])
  const own = !online && isUserFlat(flatId), mineOnline = own && !!publishedAs(flatId)
  const [form, setForm] = useState(false)
  if (!onlineConfigured || (!online && !own)) return null
  const editable = online ? canEdit(flatId) : !!user
  return (
    <div className="online-view">
      <div className="ov-t">
        {own && !mineOnline ? 'Only on this computer' : online ? (editable ? (dirty ? 'Somebody\'s flat · changes not saved yet' : 'Somebody\'s flat · you can edit it') : 'Somebody\'s flat · view only') : (dirty ? 'Published · changes not saved yet' : 'Published online')}
        {online && !editable && ' · only the author can edit it'}
      </div>
      <div className="ov-b">
                {online && !editable && meta?.allowCopy && <button className="btn sm primary" title="Make your own copy in My flats and edit it" onClick={async () => { const e = await copyOnline(meta.row, true); toast(e ?? 'Copied to My flats: it is yours now.') }}><Icon n="copy" size={14} /> Make a copy</button>}
        {own && <button className={'btn sm' + (mineOnline ? '' : ' primary')} onClick={() => setForm(!form)} title={mineOnline ? 'Change how it is shown, the password, or remove it' : 'Show this flat to everybody'}><Icon n="globe" size={14} /> {mineOnline ? 'Public settings' : 'Make public'}</button>}
        {online && <button className="btn sm" onClick={() => closeOnline()}>Close</button>}
      </div>
      {own && form && (user ? <Publish flat={flatId} onDone={() => setForm(false)} /> : <AuthForm />)}
    </div>
  )
}

async function saveFlat(flatId: string, toast: (t: string) => void) {
  const e = await saveToServer(flatId)
  if (e === 'conflict') { useUI.getState().setConflict(flatId); return } // the merge window asks what to keep
  toast(e ?? 'Saved to the server.')
}

/** Floating button on the main screen: shown for a flat that lives on the server and that you may change. Small, top centre, never covers the flat. While there are unsaved changes, "Discard" stands next to it. */
export function SaveToServer() {
  const toast = useUI((u) => u.showToast)
  const flatId = useStore((s) => s.flatId)
  const user = useUser()
  const dirty = !!useOnline((s) => s.dirty[flatId]), busy = useOnline((s) => s.busy)
  const online = isOnlineFlat(flatId)
  if (!onlineConfigured || !(online ? canEdit(flatId) : isUserFlat(flatId) && !!user && !!publishedAs(flatId))) return null
  const discard = async () => {
    if (!confirm('Discard the changes that are not saved? The flat goes back to the version on the server. This cannot be undone.')) return
    const e = await discardChanges(flatId)
    toast(e ?? 'Changes discarded.')
  }
  return (
    <div className="save-bar">
      <button className={'save-fab' + (dirty ? ' dirty' : '')} disabled={busy || !dirty} onClick={() => saveFlat(flatId, toast)} title={dirty ? 'Put your changes on the server' : 'No changes since the last save'}>
        <Icon n={dirty ? 'upload' : 'check'} size={15} /> {busy && dirty ? 'Saving…' : dirty ? 'Save to server' : 'Saved'}
      </button>
      {dirty && <button className="save-fab discard" disabled={busy} onClick={discard} title="Discard unsaved changes: back to the version on the server" aria-label="Discard unsaved changes">
        <Icon n="x" size={15} /> <span>Discard</span>
      </button>}
    </div>
  )
}
