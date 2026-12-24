import { create } from 'zustand'
import { useStore } from '../store'
import { useUI } from '../ui/uiStore'
import { DEFAULT_AI, deleteModel, diagnose, explainError, listModelInfo, pickModel, pullModel, unloadModels, type AISettings, type Diagnosis } from './ollama'
import { aiFurnish, type Variant } from './run'

const KEY = 'planner-ai-v1'
function load(): AISettings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    // settings saved before "auto" existed: forget the model so the best installed one is chosen again
    if (s.auto === undefined) { s.auto = true; delete s.model }
    return { ...DEFAULT_AI, ...s }
  } catch { return { ...DEFAULT_AI } }
}

/** Has the local AI ever worked here? Only then may the app look for it by itself: browsers ask the visitor for permission when a site calls localhost. */
const USED = 'planner-ai-used'
export const aiKnown = (): boolean => { try { return localStorage.getItem(USED) === '1' } catch { return false } }

type AIState = {
  settings: AISettings
  models: string[]
  sizes: Record<string, number>        // installed model -> bytes
  pulling: { name: string; status: string; pct: number | null } | null
  pull: (name: string) => Promise<void>
  cancelPull: () => void
  remove: (name: string) => Promise<void>
  modelError: string
  connected: boolean | null            // null = not checked yet (true = Ollama reachable and allowed)
  diag: Diagnosis | null
  checking: boolean
  testModel: () => Promise<void>
  busy: { i: number; n: number; note: string } | null
  toggleModel: (name: string) => void
  stopModels: () => Promise<void>       // cancels a generation and frees the memory the models take
  variants: Variant[]                  // every layout the model produced (best first), kept until cleared
  applied: string | null
  error: string
  patch: (p: Partial<AISettings>) => void
  refreshModels: () => Promise<void>
  run: () => Promise<void>
  cancel: () => void
  apply: (id: string) => void
  clear: () => void
}

/** The models a generation runs with: the ticked ones that are installed, else the best one. */
export const chosenModels = (s: AISettings, installed: string[]) => {
  const picked = s.picked.filter((m) => installed.includes(m))
  return picked.length ? picked : [s.model]
}

let ctl: AbortController | null = null
let pullCtl: AbortController | null = null
export const useAI = create<AIState>((set, get) => ({
  settings: load(), models: [], sizes: {}, pulling: null, modelError: '', connected: null, diag: null, checking: false, busy: null, variants: [], applied: null, error: '',
  patch: (p) => { set((s) => ({ settings: { ...s.settings, ...p, ...(p.model !== undefined && p.auto === undefined ? { auto: false } : {}) } })); try { localStorage.setItem(KEY, JSON.stringify(get().settings)) } catch { /* ignore */ } },
  refreshModels: async () => {
    if (get().checking) return
    set({ checking: true })
    let d = await diagnose(get().settings)
    // the ticked models that are still installed come first; with none, keep the best installed one
    const picked = get().settings.picked.filter((m) => d.models.includes(m))
    if (picked.length && picked[0] !== get().settings.model) { get().patch({ model: picked[0], auto: false }); d = await diagnose(get().settings) }
    if (!picked.length && d.models.length && (get().settings.auto || !d.models.includes(get().settings.model))) {
      const best = pickModel(d.models)
      if (best !== get().settings.model) { get().patch({ model: best, auto: true }); d = await diagnose(get().settings) }
    }
    if (d.ready) { try { localStorage.setItem(USED, '1') } catch { /* asked again next time */ } }
    set({ diag: d, models: d.models, connected: d.running && d.steps[1].ok === true, checking: false, error: '' })
    if (d.running && d.steps[1].ok === true) { try { set({ sizes: Object.fromEntries((await listModelInfo(get().settings.url)).map((m) => [m.name, m.size])) }) } catch { /* sizes are optional */ } }
  },
  toggleModel: (name) => {
    const { settings, models } = get()
    const cur = chosenModels(settings, models)
    const picked = cur.includes(name) ? cur.filter((m) => m !== name) : [...cur, name]
    if (!picked.length) return // one model always stays
    get().patch({ picked, model: picked[0], auto: false })
    get().refreshModels()
  },
  stopModels: async () => {
    ctl?.abort()
    try {
      const names = await unloadModels(get().settings.url)
      useUI.getState().showToast(names.length ? 'Stopped ' + names.join(', ') + ': memory is free' : 'No model is running')
    } catch (e) { set({ error: explainError(e, get().settings.url) }); useUI.getState().showToast(explainError(e, get().settings.url)) }
  },
  testModel: async () => {
    if (get().checking) return
    set({ checking: true })
    const d = await diagnose(get().settings, { test: true })
    set({ diag: d, models: d.models, connected: d.running && d.steps[1].ok === true, checking: false })
  },
  run: async () => {
    const st = get()
    if (st.busy) return
    if (!st.diag?.ready) { await st.refreshModels(); if (!get().diag?.ready) { set({ error: 'AI is not ready yet: follow the steps above.' }); return } }
    const main = useStore.getState()
    ctl = new AbortController()
    set({ busy: { i: 0, n: get().settings.variants, note: 'starting…' }, error: '' })
    try {
      const models = chosenModels(get().settings, get().models), per = get().settings.variants, total = per * models.length
      const variants: Variant[] = [], errors: string[] = []
      for (const [k, model] of models.entries()) {
        const tag = models.length > 1 ? model + ' · ' : ''
        try {
          const r = await aiFurnish({
            settings: { ...get().settings, model }, nodes: main.nodes, customWalls: main.customWalls, roomKinds: main.roomKinds, criteria: main.criteria, pins: main.hintOv, signal: ctl.signal,
            onProgress: (i, _n, note) => set({ busy: { i: k * per + i, n: total, note: tag + note } }),
          })
          variants.push(...r.variants.map((v) => ({ ...v, id: v.id + '-' + k, model })))
          errors.push(...r.errors.map((e) => tag + e))
        } catch (e) {
          if ((e instanceof DOMException && e.name === 'AbortError') || models.length === 1) throw e
          errors.push(tag + explainError(e, get().settings.url)) // one broken model must not lose the others' layouts
        }
      }
      if (!variants.length) { set({ error: errors[0] ?? 'The model gave no usable layout.', busy: null }); return }
      variants.sort((a, b) => b.match - a.match)
      const all = [...variants, ...get().variants].sort((a, b) => b.match - a.match).slice(0, 18)
      set({ variants: all, busy: null, error: errors.length ? errors.join(' · ') : '' })
      get().apply(variants[0].id) // show the best new one right away
      useUI.getState().showToast(`AI made ${variants.length} layout${variants.length > 1 ? 's' : ''}: showing the best (${Math.round(variants[0].match * 100)}% match).`)
    } catch (e) {
      set({ busy: null, error: explainError(e, get().settings.url) })
    }
  },
  cancel: () => { ctl?.abort() },
  apply: (id) => {
    const v = get().variants.find((q) => q.id === id)
    if (!v) return
    useStore.setState({ furniture: v.furniture.map((f) => ({ ...f })), selected: null })
    set({ applied: id })
  },
  clear: () => set({ variants: [], applied: null }),
  pull: async (name) => {
    if (get().pulling) return
    pullCtl = new AbortController()
    set({ pulling: { name, status: 'starting…', pct: null }, modelError: '' })
    try {
      await pullModel(get().settings.url, name, (status, pct) => set({ pulling: { name, status, pct } }), pullCtl.signal)
      useUI.getState().showToast('Installed ' + name)
    } catch (e) { set({ modelError: explainError(e, get().settings.url) }) }
    set({ pulling: null })
    await get().refreshModels()
  },
  cancelPull: () => { pullCtl?.abort() },
  remove: async (name) => {
    set({ modelError: '' })
    try { await deleteModel(get().settings.url, name); useUI.getState().showToast('Deleted ' + name) } catch (e) { set({ modelError: explainError(e, get().settings.url) }) }
    await get().refreshModels()
  },
}))
