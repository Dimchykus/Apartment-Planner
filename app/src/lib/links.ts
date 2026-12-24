// Only flats that are online have a link: ?online=<row>&mode=…&view=2d. A flat that is only in this browser has none,
// its address stays plain. The address follows the app without reloading the page, and Back / Forward follow the address.
// (?flat= and ?mode= are still read on start, for tests.)
import { FLATS } from '../flats'
import { isOnlineFlat, useStore, type Mode } from '../store'
import { useUI } from '../ui/uiStore'
import { followLetter, initAuth, onlineConfigured, openOnline, publishedAs, useOnline } from './online'

let started = false
let busy = false // the app is being brought to the address: do not write the address meanwhile

/** The row of the flat on the screen, if it is online: somebody else's, or one of your own that was published. */
function onlineRow(): string | null {
  const { flatId } = useStore.getState()
  return isOnlineFlat(flatId) ? useOnline.getState().meta[flatId]?.row ?? null : publishedAs(flatId)
}

function address(): URL {
  const u = new URL(location.href), { mode } = useStore.getState(), row = onlineRow()
  for (const k of ['flat', 'online', 'mode', 'view']) u.searchParams.delete(k)
  if (u.hash.startsWith('#s=')) u.hash = ''
  if (!row) return u
  u.searchParams.set('online', row)
  if (mode !== 'view') u.searchParams.set('mode', mode)
  if (useUI.getState().on2d) u.searchParams.set('view', '2d')
  return u
}

/** The link to send to somebody: the flat on the screen in this mode, or null when it is not online. */
export function onlineLink(): string | null {
  if (!onlineRow()) return null
  const u = address()
  const q = new URLSearchParams([...u.searchParams].filter(([k]) => ['online', 'mode', 'view'].includes(k)))
  return u.origin + u.pathname + '?' + q
}

function write(push: boolean) {
  if (busy) return
  const u = address()
  if (u.href !== location.href) history[push ? 'pushState' : 'replaceState'](null, '', u)
}

/** Bring the app to what the address says. */
async function follow() {
  const q = new URLSearchParams(location.search), row = q.get('online'), flat = q.get('flat')
  const toast = useUI.getState().showToast
  busy = true
  try {
    if (row && onlineConfigured) {
      if (useOnline.getState().meta[useStore.getState().flatId]?.row !== row) {
        await initAuth()
        const e = await openOnline(row)
        if (e) toast(e)
      }
    } else if (flat && flat !== useStore.getState().flatId) {
      if (FLATS.some((f) => f.id === flat)) useStore.getState().switchFlat(flat)
      else toast('That flat is not in this browser.')
    }
    useUI.getState().setOn2d(q.get('view') === '2d')
    const mode = (q.get('mode') ?? 'view') as Mode
    if (mode !== useStore.getState().mode) useStore.getState().setMode(mode)
  } finally { busy = false }
}

/** Once, when the app is on the screen. */
export async function startLinks() {
  if (started) return
  started = true
  useStore.subscribe((s, prev) => { if (s.flatId !== prev.flatId || s.mode !== prev.mode) write(true) })
  useUI.subscribe((s, prev) => { if (s.on2d !== prev.on2d || s.flatsVersion !== prev.flatsVersion) write(false) }) // flatsVersion: published or taken offline
  addEventListener('popstate', () => { void follow().then(() => write(false)) })
  await followLetter()
  await follow()
  write(false)
}
