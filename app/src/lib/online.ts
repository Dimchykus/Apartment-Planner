// Online mod: publish flats to Supabase and look at the flats other people made public.
// The supabase client is loaded on first use, so the app does not carry it until the mod is opened.
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { FLATS } from '../flats'
import { getFlatSave, putFlatSave, type FlatSave } from '../store'
import { useStore, ONLINE_PREFIX } from '../store'
import { useUI } from '../ui/uiStore'
import { buildFlat, newFlatId, type UserFlat } from './library'
import { getUserFlat, saveUserFlat } from './libraryActions'

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const onlineConfigured = !!(URL && KEY)

export type Listed = { id: string; owner: string; owner_name: string; title: string; rooms: number; area: number; is_public: boolean; allow_copy: boolean; created_at: string }
const COLS = 'id,owner,owner_name,title,rooms,area,is_public,allow_copy,created_at'

let client: Promise<SupabaseClient> | null = null
export function db(): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then((m) => m.createClient(URL!, KEY!, { auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: true } }))
  return client
}

// ───────── account (a link or a code by e-mail; nothing to remember) ─────────
export async function currentUser(): Promise<User | null> {
  if (!onlineConfigured) return null
  return (await (await db()).auth.getUser()).data.user ?? null
}
export async function onUser(cb: (u: User | null) => void): Promise<() => void> {
  if (!onlineConfigured) return () => {}
  const c = await db()
  const { data } = c.auth.onAuthStateChange((_e, s) => cb(s?.user ?? null))
  currentUser().then(cb)
  return () => data.subscription.unsubscribe()
}
export async function sendLink(email: string): Promise<string | null> {
  const { error } = await (await db()).auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } })
  return error?.message ?? null
}
export async function checkCode(email: string, token: string): Promise<string | null> {
  const { error } = await (await db()).auth.verifyOtp({ email, token, type: 'email' })
  return error?.message ?? null
}
export async function signOut() { await (await db()).auth.signOut() }

// ───────── the gallery ─────────
export async function listPublic(): Promise<Listed[]> {
  const { data, error } = await (await db()).from('flats').select(COLS).eq('is_public', true).order('created_at', { ascending: false }).limit(100)
  if (error) throw new Error(error.message)
  return data as Listed[]
}
export async function listMine(): Promise<Listed[]> {
  const u = await currentUser()
  if (!u) return []
  const { data, error } = await (await db()).from('flats').select(COLS).eq('owner', u.id).order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return data as Listed[]
}

// ───────── publishing ─────────
const MAP = 'planner-online'
const readMap = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(MAP) ?? '{}') } catch { return {} } }
/** The row a flat of this browser was published as, if any. */
export const publishedAs = (flatId: string) => readMap()[flatId] ?? null

/** Publish (or update) one of "My flats". The plan, the doors and windows, the furniture and the settings go along; the plan image too. */
export async function publish(flatId: string, o: { title: string; author: string; isPublic: boolean; allowCopy: boolean }): Promise<string | null> {
  const rec = getUserFlat(flatId), def = FLATS.find((f) => f.id === flatId)
  if (!rec || !def) return 'Only your own flats can be published.'
  const u = await currentUser()
  if (!u) return 'Sign in first.'
  const sv = getFlatSave(flatId) ?? {}
  const row = {
    owner_name: o.author.trim().slice(0, 40) || 'Anonymous', title: o.title.trim().slice(0, 80) || def.name,
    rooms: def.rooms.filter((r) => !r.skip).length, area: def.statedTotal ?? 0, is_public: o.isPublic, allow_copy: o.allowCopy,
    data: { rec, save: sv }, updated_at: new Date().toISOString(),
  }
  const c = await db(), id = publishedAs(flatId)
  if (id) {
    const { data, error } = await c.from('flats').update(row).eq('id', id).select('id')
    if (error) return error.message
    if (data?.length) return null // else it was deleted online: publish anew
  }
  const { data, error } = await c.from('flats').insert(row).select('id').single()
  if (error) return error.message
  localStorage.setItem(MAP, JSON.stringify({ ...readMap(), [flatId]: data.id }))
  return null
}
export async function setAccess(id: string, p: { is_public?: boolean; allow_copy?: boolean }): Promise<string | null> {
  const { error } = await (await db()).from('flats').update({ ...p, updated_at: new Date().toISOString() }).eq('id', id)
  return error?.message ?? null
}
export async function unpublish(id: string): Promise<string | null> {
  const { error } = await (await db()).from('flats').delete().eq('id', id)
  if (error) return error.message
  const m = readMap()
  for (const k of Object.keys(m)) if (m[k] === id) delete m[k]
  localStorage.setItem(MAP, JSON.stringify(m))
  return null
}

// ───────── looking at someone's flat ─────────
type Payload = { rec: UserFlat; save: FlatSave }
async function fetchPayload(id: string): Promise<{ row: Listed; data: Payload }> {
  const { data, error } = await (await db()).from('flats').select(COLS + ',data').eq('id', id).single()
  if (error) throw new Error(error.message)
  return { row: data as unknown as Listed, data: (data as unknown as { data: Payload }).data }
}

/** Open it for looking only: it lives in memory, is never written to this browser and cannot be edited. */
export async function openOnline(id: string): Promise<string | null> {
  try {
    const { row, data } = await fetchPayload(id)
    const fid = ONLINE_PREFIX + id
    const built = buildFlat({ ...data.rec, id: fid, name: row.title })
    if ('error' in built) return built.error
    const def = { ...built.def, name: row.title + ' · ' + row.owner_name }
    const j = FLATS.findIndex((f) => f.id === fid)
    if (j >= 0) FLATS[j] = def; else FLATS.push(def)
    putFlatSave(fid, data.save)
    useStore.getState().switchFlat(fid)
    useUI.getState().bumpFlats()
    return null
  } catch (e) { return e instanceof Error ? e.message : 'Could not open it.' }
}
/** Leave the flat that is being looked at. */
export function closeOnline(back?: string) {
  const s = useStore.getState()
  const target = FLATS.find((f) => f.id === back && !f.id.startsWith(ONLINE_PREFIX)) ?? FLATS.find((f) => !f.id.startsWith(ONLINE_PREFIX))
  if (target) s.switchFlat(target.id)
  for (let i = FLATS.length - 1; i >= 0; i--) if (FLATS[i].id.startsWith(ONLINE_PREFIX)) FLATS.splice(i, 1)
  useUI.getState().bumpFlats()
}
/** Copy a flat whose author allows it into "My flats". */
export async function copyOnline(id: string): Promise<string | null> {
  try {
    const { row, data } = await fetchPayload(id)
    if (!row.allow_copy) return 'The author does not allow copying.'
    const nid = newFlatId()
    putFlatSave(nid, data.save)
    const err = saveUserFlat({ ...data.rec, id: nid, name: row.title + ' (copy)', created: Date.now(), updated: Date.now() }, { switchTo: false, keepLayout: true })
    if (err) return err
    useUI.getState().bumpFlats()
    return null
  } catch (e) { return e instanceof Error ? e.message : 'Could not copy it.' }
}
