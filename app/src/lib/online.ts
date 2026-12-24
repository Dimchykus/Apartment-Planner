// Online mod: publish flats to Supabase, look at the public ones, and edit your own (signed in as the author).
// The supabase client is loaded on first use, so the app does not carry it until the mod is opened.
// Nothing is saved online by itself: changes stay local until "Save to server" (saveToServer).
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { create } from 'zustand'
import { FLATS } from '../flats'
import { getFlatSave, putFlatSave, setOnlineEditable, useStore, ONLINE_PREFIX, isOnlineFlat, type FlatSave } from '../store'
import { useUI } from '../ui/uiStore'
import { buildFlat, newFlatId, type UserFlat } from './library'
import { ensureLocalFlat, getUserFlat, renameUserFlat, saveUserFlat } from './libraryActions'

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const onlineConfigured = !!(URL && KEY)

export type Listed = { id: string; owner: string; owner_name: string; title: string; rooms: number; area: number; is_public: boolean; allow_copy: boolean; has_password: boolean; created_at: string; updated_at: string }
const COLS = 'id,owner,owner_name,title,rooms,area,is_public,allow_copy,has_password,created_at,updated_at'

let client: Promise<SupabaseClient> | null = null
export function db(): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then(
    (m) => m.createClient(URL!, KEY!, { auth: { persistSession: true, detectSessionInUrl: true } }), // true: the links in the letters (confirm the e-mail, new password) lead back here
    () => { client = null; throw new Error('Could not load the online part. Check the connection and reload the page.') }, // the next click tries again
  )
  return client
}

/** What a user is told instead of the words of the database or the browser. */
export function explain(e: unknown): string {
  const { code, message = '' } = (e ?? {}) as { code?: string; message?: string }
  if (code === 'PGRST116' || code === '22P02') return 'This flat is not online any more, or its author has hidden it.'
  if (code === 'PGRST202') return 'This does not work on the server yet. Please write to us with "Send feedback".'
  if (/failed to fetch|networkerror|load failed/i.test(message)) return 'No connection to the server. Check the internet and try again.'
  if (message === 'too many flats') return 'You have reached the limit of published flats. Remove one you do not need.'
  if (code === 'email_not_confirmed') return 'Confirm your e-mail first: open the link in the letter we sent you.'
  if (code === 'invalid_credentials') return 'Wrong e-mail or password.'
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') return 'Too many tries. Wait a few minutes and try again.'
  return message || 'Something went wrong. Try again.'
}

/** What the app knows about flats that are online. `meta` is for flats of other people that are open; `dirty` = changed here since they were opened / saved. */
export type Meta = { row: string; owner: string; title: string; allowCopy: boolean; base: string; rec: UserFlat }
export const useOnline = create<{ user: User | null; meta: Record<string, Meta>; dirty: Record<string, boolean>; busy: boolean; letter: boolean /* opened from a letter: show the account, not the public flats */; recovering: boolean /* came from a "new password" letter */ }>(() => ({ user: null, meta: {}, dirty: {}, busy: false, letter: false, recovering: false }))
const patch = (p: Partial<ReturnType<typeof useOnline.getState>>) => useOnline.setState(p)
const setDirty = (id: string, v: boolean) => {
  if (!!useOnline.getState().dirty[id] === v) return
  patch({ dirty: { ...useOnline.getState().dirty, [id]: v } })
  const m = readMap(), link = m[id] // your own flat keeps the mark over a reload, so the changes can still be saved or discarded
  if (link) writeMap({ ...m, [id]: { ...link, dirty: v || undefined } })
}

// ───────── account (e-mail and password; the address is confirmed by a letter) ─────────
let authStarted = false
/** Start following the signed-in user (once). */
export async function initAuth() {
  if (!onlineConfigured || authStarted) return
  authStarted = true
  let c: SupabaseClient
  try { c = await db() } catch { authStarted = false; return } // offline: the next panel that needs it tries again
  c.auth.onAuthStateChange((_e, s) => patch({ user: s?.user ?? null }))
  const { data, error } = await c.auth.getUser()
  if (error && error.name === 'AuthRetryableFetchError') patch({ user: (await c.auth.getSession()).data.session?.user ?? null }) // no connection: stay signed in
  else if (error) { await c.auth.signOut({ scope: 'local' }); patch({ user: null }) } // the account is gone or the session is stale: start clean
  else patch({ user: data.user ?? null })
}
/** Sign in with e-mail and password. Returns an error text or null. */
export async function signIn(email: string, password: string): Promise<string | null> {
  try {
    const { error } = await (await db()).auth.signInWithPassword({ email, password })
    return error ? explain(error) : null
  } catch (e) { return explain(e) }
}
/** Where the links in the letters lead: the app itself, without the flat or the mode that is open. */
const home = () => location.origin + location.pathname
/** Create an account. 'confirm' = a letter with a link was sent; null = signed in at once (e-mail confirmation is off on the server). */
export async function signUp(email: string, password: string): Promise<'confirm' | { error: string } | null> {
  try {
    const { data, error } = await (await db()).auth.signUp({ email, password, options: { emailRedirectTo: home() } })
    if (error) return { error: explain(error) }
    return data.session ? null : 'confirm' // the same answer for an address that has an account: it is nobody's business who has one
  } catch (e) { return { error: explain(e) } }
}
/** Send a letter with a link that lets the user choose a new password. */
export async function sendReset(email: string): Promise<string | null> {
  try {
    const { error } = await (await db()).auth.resetPasswordForEmail(email, { redirectTo: home() })
    return error ? explain(error) : null
  } catch (e) { return explain(e) }
}
export async function setPassword(password: string): Promise<string | null> {
  try {
    const { error } = await (await db()).auth.updateUser({ password })
    if (error) return explain(error)
    patch({ recovering: false })
    return null
  } catch (e) { return explain(e) }
}
/** Remove the account and everything published with it. The flats in this browser stay. */
export async function deleteAccount(): Promise<string | null> {
  try {
    const c = await db(), { error } = await c.rpc('delete_my_account')
    if (error) return explain(error)
    await c.auth.signOut({ scope: 'local' })
    writeMap({}); patch({ user: null, dirty: {} })
    useUI.getState().bumpFlats()
    return null
  } catch (e) { return explain(e) }
}
/** The page was opened from a letter: finish signing in and say what happened. Call it before the address is rewritten. */
export async function followLetter() {
  const h = new URLSearchParams(location.hash.slice(1))
  if (!onlineConfigured || !(h.has('access_token') || h.has('error_code'))) return
  patch({ letter: true })
  if (h.has('error_code')) {
    history.replaceState(null, '', location.pathname + location.search)
    useUI.getState().showToast('This link is out of date or was used already. Ask for a new one.')
  } else {
    const recovering = h.get('type') === 'recovery'
    await initAuth()
    if (!useOnline.getState().user) { useUI.getState().showToast('Could not sign you in with this link. Ask for a new one.'); return }
    if (recovering) patch({ recovering })
    else useUI.getState().showToast('Your e-mail is confirmed, you are signed in.')
  }
  useUI.getState().setPopup('online')
}
/** Tell the owner of the site that a public flat should not be there. */
export async function reportFlat(id: string, reason: string): Promise<string | null> {
  try {
    const { error } = await (await db()).rpc('report_flat', { p_id: id, p_reason: reason.trim().slice(0, 500) })
    return error ? explain(error) : null
  } catch (e) { return explain(e) }
}
export async function signOut() { await (await db()).auth.signOut() }

// ───────── lists ─────────
export async function listPublic(): Promise<Listed[]> {
  const { data, error } = await (await db()).from('flats').select(COLS).eq('is_public', true).order('created_at', { ascending: false }).limit(200)
  if (error) throw new Error(explain(error))
  return data as Listed[]
}
export async function listMine(): Promise<Listed[]> {
  const u = useOnline.getState().user
  if (!u) return []
  const { data, error } = await (await db()).from('flats').select(COLS).eq('owner', u.id).order('created_at', { ascending: false })
  if (error) throw new Error(explain(error))
  return data as Listed[]
}

// ───────── which of my flats is which row ─────────
const MAP = 'planner-online'
type Link = { id: string; base?: string; dirty?: boolean }
const readMap = (): Record<string, Link> => { try { const m = JSON.parse(localStorage.getItem(MAP) ?? '{}'); return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === 'string' ? { id: v } : (v as Link)])) } catch { return {} } }
const writeMap = (m: Record<string, Link>) => { try { localStorage.setItem(MAP, JSON.stringify(m)) } catch { useUI.setState({ saveFailed: true }) } }
if (typeof localStorage !== 'undefined') patch({ dirty: Object.fromEntries(Object.entries(readMap()).filter(([, v]) => v.dirty).map(([k]) => [k, true])) })
/** The row a flat of this browser was published as, if any. */
export const publishedAs = (flatId: string) => readMap()[flatId]?.id ?? null
const localOf = (row: string) => Object.entries(readMap()).find(([, v]) => v.id === row)?.[0] ?? null

const WHY: Record<string, string> = {
  wrong: 'You are not the author of this flat.', locked: 'Too many tries. Try again later.', missing: 'This flat is not online any more.',
  toobig: 'The flat is too big to save online (4 MB).', conflict: 'conflict',
}

/** What goes to the server: the flat without the prices, links and comments of Money mode, which stay in this browser. */
function publicSave(fid: string): FlatSave { const { money: _money, ...rest } = getFlatSave(fid) ?? {}; return rest }

// ───────── publishing (the owner) ─────────
/** Publish one of "My flats" (or update what is online: plan, doors and windows, furniture, layouts, settings, the plan image). */
export async function publish(flatId: string, o: { title: string; author: string; isPublic: boolean; allowCopy: boolean }): Promise<string | null> {
  const rec = getUserFlat(flatId), def = FLATS.find((f) => f.id === flatId)
  if (!rec || !def) return 'Only your own flats can be published.'
  if (!useOnline.getState().user) return 'Sign in first.'
  const c = await db(), link = readMap()[flatId]
  const meta = {
    owner_name: o.author.trim().slice(0, 40) || 'Anonymous', title: o.title.trim().slice(0, 80) || def.name,
    rooms: def.rooms.filter((r) => !r.skip).length, area: def.statedTotal || def.netTotal || 0, is_public: o.isPublic, allow_copy: o.allowCopy,
  }
  const data = { rec, save: publicSave(flatId) }
  let row: string | null = link?.id ?? null
  if (row) {
    const { data: ok, error } = await c.from('flats').update(meta).eq('id', row).select('id')
    if (error) return explain(error)
    if (!ok?.length) row = null // it was removed online: publish anew
  }
  if (row) {
    const r = await c.rpc('edit_flat', { p_id: row, p_password: null, p_data: data, p_base: null })
    if (r.error) return explain(r.error)
    if (!r.data.ok) return WHY[r.data.error] ?? r.data.error
    writeMap({ ...readMap(), [flatId]: { id: row!, base: r.data.updated_at } })
  } else {
    const { data: ins, error } = await c.from('flats').insert({ ...meta, data }).select('id,updated_at').single()
    if (error) return explain(error)
    row = ins.id
    writeMap({ ...readMap(), [flatId]: { id: ins.id, base: ins.updated_at } })
  }
  setDirty(flatId, false)
  useUI.getState().bumpFlats()
  return null
}
export async function setAccess(id: string, p: { is_public?: boolean; allow_copy?: boolean }): Promise<string | null> {
  const { error } = await (await db()).from('flats').update(p).eq('id', id)
  return error ? explain(error) : null
}
/** A new name for a published flat: what others see, and your own copy in "My flats". */
export async function renameOnline(id: string, name: string): Promise<string | null> {
  const title = name.trim().slice(0, 80)
  if (!title) return null
  const { data, error } = await (await db()).from('flats').update({ title }).eq('id', id).select('id')
  if (error) return explain(error)
  if (!data?.length) return WHY.missing
  const local = localOf(id)
  if (local) renameUserFlat(local, title)
  useUI.getState().bumpFlats()
  return null
}
export async function unpublish(id: string): Promise<string | null> {
  const { error } = await (await db()).from('flats').delete().eq('id', id)
  if (error) return explain(error)
  const m = readMap()
  for (const k of Object.keys(m)) if (m[k].id === id) delete m[k]
  writeMap(m)
  useUI.getState().bumpFlats()
  return null
}

// ───────── looking at a flat, unlocking it, saving ─────────
export type Payload = { rec: UserFlat; save: FlatSave }
async function fetchRow(id: string): Promise<{ row: Listed; data: Payload }> {
  const { data, error } = await (await db()).from('flats').select(COLS + ',data').eq('id', id).single()
  if (error) throw new Error(explain(error))
  return { row: data as unknown as Listed, data: (data as unknown as { data: Payload }).data }
}

/** Put your own online flat into "My flats", linked to its row, so it stays in this browser and "Save to server" updates it. */
function adopt(row: Listed, data: Payload): string | null {
  const nid = newFlatId(), seen = ONLINE_PREFIX + row.id
  let money: FlatSave['money']
  try { money = JSON.parse(localStorage.getItem('planner-online-money-v1') ?? '{}')[seen] } catch { /* no prices were typed */ }
  putFlatSave(nid, { ...data.save, money })
  const err = saveUserFlat({ ...data.rec, id: nid, name: row.title, updated: Date.now() }, { switchTo: false, keepLayout: true })
  if (err) return err
  writeMap({ ...Object.fromEntries(Object.entries(readMap()).filter(([, v]) => v.id !== row.id)), [nid]: { id: row.id, base: row.updated_at } })
  useStore.getState().switchFlat(nid)
  const j = FLATS.findIndex((f) => f.id === seen) // it may have been open for looking, before signing in
  if (j >= 0) FLATS.splice(j, 1)
  const meta = { ...useOnline.getState().meta }, dirty = { ...useOnline.getState().dirty }
  delete meta[seen]; delete dirty[seen]; setOnlineEditable(seen, false)
  patch({ meta, dirty })
  useUI.getState().bumpFlats()
  return null
}

/** Open a public flat. Your own flat opens as the copy you have in "My flats" (and is put there if this browser has none); anybody else's is view only. */
export async function openOnline(id: string): Promise<string | null> {
  const local = localOf(id)
  if (local && FLATS.some((f) => f.id === local)) { useStore.getState().switchFlat(local); return null }
  if (useOnline.getState().meta[ONLINE_PREFIX + id]) getFlatSave(ONLINE_PREFIX + id) // open already: write what is waiting before it is replaced
  patch({ busy: true })
  try {
    const { row, data } = await fetchRow(id)
    if (useOnline.getState().user?.id === row.owner) return adopt(row, data)
    const fid = ONLINE_PREFIX + id
    const built = buildFlat({ ...data.rec, id: fid, name: row.title })
    if ('error' in built) return built.error
    const def = { ...built.def, name: row.title + ' · ' + row.owner_name }
    const j = FLATS.findIndex((f) => f.id === fid)
    if (j >= 0) FLATS[j] = def; else FLATS.push(def)
    putFlatSave(fid, data.save)
    const me = useOnline.getState().user
    patch({ meta: { ...useOnline.getState().meta, [fid]: { row: id, owner: row.owner, title: row.title, allowCopy: row.allow_copy, base: row.updated_at, rec: data.rec } } })
    setOnlineEditable(fid, !!me && me.id === row.owner)
    setDirty(fid, false)
    useStore.getState().switchFlat(fid)
    useUI.getState().bumpFlats()
    return null
  } catch (e) { return explain(e) } finally { patch({ busy: false }) }
}
/** Can this open flat be changed? Only by its author, signed in. */
export const canEdit = (fid: string): boolean => {
  const m = useOnline.getState().meta[fid], me = useOnline.getState().user
  return !!m && !!me && me.id === m.owner
}
/** Where a flat is saved to: the row, its plan record and the server time this browser last saw. */
function target(fid: string): { row: string; rec: UserFlat | null; base: string | null; online: boolean } | string {
  const me = useOnline.getState().meta[fid]
  if (me) return { row: me.row, rec: me.rec, base: me.base ?? null, online: true }
  const link = readMap()[fid]
  if (!link) return 'This flat is not published.'
  return { row: link.id, rec: getUserFlat(fid), base: link.base ?? null, online: false }
}
async function put(fid: string, row: string, data: Payload, base: string | null): Promise<string | null> {
  const c = await db()
  patch({ busy: true })
  try {
    const { data: r, error } = await c.rpc('edit_flat', { p_id: row, p_password: null, p_data: data, p_base: base })
    if (error) return explain(error)
    if (!r.ok) return WHY[r.error] ?? r.error
    const me = useOnline.getState().meta[fid]
    if (me) patch({ meta: { ...useOnline.getState().meta, [fid]: { ...me, base: r.updated_at, rec: data.rec } } })
    else writeMap({ ...readMap(), [fid]: { id: row, base: r.updated_at } })
    setDirty(fid, false)
    return null
  } finally { patch({ busy: false }) }
}
/** Put the changes made here onto the server. Returns an error text, 'conflict' when somebody saved in between, or null. */
export async function saveToServer(fid: string, force = false): Promise<string | null> {
  const t = target(fid)
  if (typeof t === 'string') return t
  if (!t.rec) return 'Flat not found.'
  return put(fid, t.row, { rec: t.rec, save: publicSave(fid) }, force ? null : t.base)
}

/** Put what is on the server in place of the flat that is here. Prices and comments of Money mode stay. */
function replace(fid: string, rowId: string, row: Listed, data: Payload): string | null {
  const money = getFlatSave(fid)?.money // (also writes a change still waiting to be saved, so it cannot land on top of the new data)
  const meta = useOnline.getState().meta[fid]
  if (meta) {
    const built = buildFlat({ ...data.rec, id: fid, name: row.title })
    if ('error' in built) return built.error
    const j = FLATS.findIndex((f) => f.id === fid)
    if (j >= 0) FLATS[j] = { ...built.def, name: row.title + ' · ' + row.owner_name }
    patch({ meta: { ...useOnline.getState().meta, [fid]: { ...meta, title: row.title, allowCopy: row.allow_copy, base: row.updated_at, rec: data.rec } } })
  } else {
    const err = saveUserFlat({ ...data.rec, id: fid, name: getUserFlat(fid)?.name ?? row.title }, { switchTo: false, keepLayout: true })
    if (err) return err
    writeMap({ ...readMap(), [fid]: { ...readMap()[fid], id: rowId, base: row.updated_at } })
  }
  putFlatSave(fid, { ...data.save, money })
  const s = useStore.getState()
  if (s.flatId === fid) { const { mode } = s; s.switchFlat(fid); useStore.getState().setMode(mode) } // reload what is shown, stay in the same mode
  setDirty(fid, false) // last: reloading the flat counts as a change
  useUI.getState().bumpFlats()
  return null
}
/** Throw away what was changed here and not saved: the flat goes back to what is on the server. */
export async function discardChanges(fid: string): Promise<string | null> {
  const t = target(fid)
  if (typeof t === 'string') return t
  patch({ busy: true })
  try {
    const { row, data } = await fetchRow(t.row)
    return replace(fid, t.row, row, data)
  } catch (e) { return explain(e) } finally { patch({ busy: false }) }
}

// ───────── somebody else's open flat follows its author ─────────
/** Load the author's newer version of an open flat, if there is one. Your own unsaved changes are never overwritten. */
export async function refreshOnline(fid: string): Promise<'updated' | 'same' | { error: string }> {
  const meta = useOnline.getState().meta[fid]
  if (!meta || useOnline.getState().dirty[fid]) return 'same'
  try {
    const { data: head, error } = await (await db()).from('flats').select('updated_at,title').eq('id', meta.row).maybeSingle()
    if (error) return { error: explain(error) }
    if (!head) return { error: WHY.missing }
    if (head.updated_at === meta.base && head.title === meta.title) return 'same'
    const { row, data } = await fetchRow(meta.row)
    if (useOnline.getState().dirty[fid] || !useOnline.getState().meta[fid]) return 'same' // changed or closed while loading
    const e = replace(fid, meta.row, row, data)
    return e ? { error: e } : 'updated'
  } catch (e) { return { error: explain(e) } }
}
const CHECK_EVERY = 60_000
let checking = false
/** Every minute, and on coming back to the tab. Only the flat on the screen, and only its time stamp unless it has changed. */
async function follow() {
  if (checking || document.visibilityState !== 'visible') return
  checking = true
  const fid = useStore.getState().flatId
  try { if (await refreshOnline(fid) === 'updated') useUI.getState().showToast('The author updated this flat.') } finally { checking = false }
}
if (typeof document !== 'undefined') {
  setInterval(() => void follow(), CHECK_EVERY)
  document.addEventListener('visibilitychange', () => void follow())
}

/** What a conflict is about: this browser's version and the one on the server now. */
export type Conflict = { fid: string; row: string; at: string; mine: Payload; theirs: Payload }
export async function loadConflict(fid: string): Promise<Conflict | string> {
  const t = target(fid)
  if (typeof t === 'string') return t
  if (!t.rec) return 'Flat not found.'
  try {
    const { row, data } = await fetchRow(t.row)
    return { fid, row: t.row, at: row.updated_at, mine: { rec: t.rec, save: publicSave(fid) }, theirs: data }
  } catch (e) { return explain(e) }
}
/** Save the merged flat (based on the server version that was looked at, so a third change is noticed) and make it the one open here. */
export async function saveMerged(c: Conflict, merged: Payload, planChanged: boolean): Promise<string | null> {
  const e = await put(c.fid, c.row, merged, c.at)
  if (e) return e
  const fid = c.fid
  if (useOnline.getState().meta[fid]) {
    const built = buildFlat({ ...merged.rec, id: fid, name: useOnline.getState().meta[fid].title })
    if (planChanged && !('error' in built)) {
      const j = FLATS.findIndex((f) => f.id === fid)
      if (j >= 0) FLATS[j] = { ...built.def, name: FLATS[j].name }
    }
  } else if (planChanged) {
    const err = saveUserFlat({ ...merged.rec, id: fid, name: getUserFlat(fid)?.name ?? merged.rec.name }, { switchTo: false, keepLayout: true })
    if (err) return err
  }
  putFlatSave(fid, { ...merged.save, money: getFlatSave(fid)?.money }) // prices never travel to the server, so the merge must not wipe them
  if (useStore.getState().flatId === fid) useStore.getState().switchFlat(fid) // reload what is shown
  useUI.getState().bumpFlats()
  return null
}
/** Leave the flat of somebody else that is open. */
export function closeOnline() {
  const s = useStore.getState(), fid = s.flatId
  if (useOnline.getState().dirty[fid] && !confirm('You have changes that are not saved to the server. Close anyway?')) return
  ensureLocalFlat()
  const target = FLATS.find((f) => !isOnlineFlat(f.id))
  if (target) s.switchFlat(target.id)
  for (let i = FLATS.length - 1; i >= 0; i--) if (isOnlineFlat(FLATS[i].id)) FLATS.splice(i, 1)
  const meta = { ...useOnline.getState().meta }, dirty = { ...useOnline.getState().dirty }
  for (const k of Object.keys(meta)) { delete meta[k]; delete dirty[k]; setOnlineEditable(k, false) }
  patch({ meta, dirty })
  useUI.getState().bumpFlats()
}
/** Copy a flat whose author allows it into "My flats" (with its layouts). */
export async function copyOnline(id: string, thenOpen = false): Promise<string | null> {
  try {
    const { row, data } = await fetchRow(id)
    if (!row.allow_copy) return 'The author does not allow copying.'
    const nid = newFlatId()
    putFlatSave(nid, data.save)
    const err = saveUserFlat({ ...data.rec, id: nid, name: row.title + ' (copy)', created: Date.now(), updated: Date.now() }, { switchTo: false, keepLayout: true })
    if (err) return err
    useUI.getState().bumpFlats()
    if (thenOpen) { const cur = useOnline.getState().meta[useStore.getState().flatId]; if (cur) closeOnline(); useStore.getState().switchFlat(nid) } // carry on with the copy, which is yours
    return null
  } catch (e) { return explain(e) }
}

// ───────── "changed here, not saved online yet" ─────────
const WATCH = ['nodes', 'furniture', 'customWalls', 'roomKinds', 'hintOv', 'criteria', 'openings', 'doorState', 'roomStyle', 'lightOv', 'nets', 'wifi', 'climate', 'north', 'versions', 'activeVer'] as const
useStore.subscribe((s, prev) => {
  if (s.flatId !== prev.flatId || !WATCH.some((k) => s[k] !== prev[k])) return
  const tracked = useOnline.getState().meta[s.flatId] ? canEdit(s.flatId) : !!readMap()[s.flatId]
  if (tracked) setDirty(s.flatId, true)
})
if (typeof addEventListener === 'function') addEventListener('beforeunload', (e) => { if (Object.values(useOnline.getState().dirty).some(Boolean)) e.preventDefault() })

/** A flat of somebody else that this user cannot change (not the author): the editing buttons are hidden. */
export function useLocked(): boolean {
  const flatId = useStore((s) => s.flatId)
  useOnline((s) => s.meta); useOnline((s) => s.user)
  return isOnlineFlat(flatId) && !canEdit(flatId)
}
// signing in changes what may be edited in the flats that are open
useOnline.subscribe((s, prev) => {
  if (s.user === prev.user && s.meta === prev.meta) return
  for (const fid of Object.keys(s.meta)) setOnlineEditable(fid, canEdit(fid))
  useUI.getState().bumpFlats()
})
