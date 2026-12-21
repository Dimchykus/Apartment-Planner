// The smaller jobs of the AI tab: wall colours and floors for a mood, and questions about the flat.
import { create } from 'zustand'
import { describeRooms } from '../autofurnish'
import { CATALOG, sizeOf } from '../catalog'
import { FLOORS, floorInfo, type FloorId, type WallFinish } from '../materials'
import { roomSize } from '../Dims'
import { CEILING, insetRoom, rooms as planRooms, roomAreas, totalArea } from '../plan'
import { ops } from '../lib/mcpBridge'
import { useStore, type Snap } from '../store'
import { chatJSON, chatStream, explainError, parseJSON, type ChatMsg } from './ollama'
import { CHAT_TOOLS, runTool } from './chatTools'
import { useAI } from './aiStore'

const FINISHES: WallFinish[] = ['plaster', 'smooth', 'brick', 'tile']
const WET_FLOORS: FloorId[] = ['tile', 'tileWarm', 'marble', 'stone']

export type StyleRow = { room: string; name: string; wall: string; floor: FloorId; finish: WallFinish }
/** A line of the chat: what was said, what the assistant changed, and the undo step that takes it back. */
export type ChatLine = { role: 'user' | 'assistant'; content: string; done?: string[]; undo?: Snap }
type State = {
  busy: 'style' | 'ask' | 'chat' | null
  chat: { flatId: string; messages: ChatLine[] } | null  // kept until cleared or the page is closed
  send: (text: string, call?: string) => Promise<void>      // call = the language of the voice call it was said in
  clearChat: () => void
  style: { flatId: string; idea: string; rows: StyleRow[] } | null
  answer: { flatId: string; question: string; text: string } | null
  error: string
  suggestStyle: (mood: string) => Promise<void>
  ask: (question: string) => Promise<void>
  cancel: () => void
}

let ctl: AbortController | null = null

function rooms() {
  const s = useStore.getState()
  const areas = Object.fromEntries(roomAreas(s.nodes, s.customWalls).map((a) => [a.room.id, a.area]))
  return describeRooms(s.nodes, s.customWalls, s.roomKinds).map((g) => ({ ...g, area: areas[g.id] as number | undefined }))
}
const line = (g: ReturnType<typeof rooms>[number]) => `${g.id}: ${g.name}, ${g.kind}${g.area ? `, ${g.area.toFixed(1)} m²` : ''}`

/** What the model is told about the open flat: sizes and counts are worked out here, small models are bad at arithmetic. */
function flatFacts() {
  const s = useStore.getState(), list = rooms(), total = totalArea(s.nodes, s.customWalls)
  const size = (id: string) => {
    const r = planRooms.find((x) => x.id === id)
    if (!r) return ''
    const poly = insetRoom(r, s.nodes), { w, d } = roomSize(poly)
    return `, ${w.toFixed(2)} m wide (east-west) × ${d.toFixed(2)} m long (north-south)`
  }
  const items = s.furniture.map((f) => {
    const sz = sizeOf(f)
    return `${f.id}: ${CATALOG[f.type].label} (${f.type}) at x=${f.x.toFixed(2)} z=${f.z.toFixed(2)}, rotation ${Math.round((f.rot * 180) / Math.PI)}, size ${sz.w.toFixed(2)}×${sz.d.toFixed(2)}×${sz.h.toFixed(2)} m`
  })
  const openings = (ops.get_flat({}) as { doors_and_windows: { kind: string; x: number; z: number; width: number }[] }).doors_and_windows
  return `Flat: total area ${total.living.toFixed(2)} m² (loggia counted half), ${total.gross.toFixed(2)} m² with the full loggia. Ceiling ${CEILING} m. ${list.length} rooms, ${s.furniture.length} furniture items.
Rooms:
${list.map((g) => line(g) + size(g.id)).join('\n')}
Doors and windows:
${openings.map((o) => `${o.kind} ${o.width} m wide at x=${o.x} z=${o.z}`).join('\n') || 'none'}
Furniture:
${items.join('\n') || 'none'}
Floors: ${list.map((g) => `${g.id} ${floorInfo(s.roomStyle[g.id]?.floor ?? 'parquet').label}`).join(', ')}`
}

/** Small models drift into English because the facts are English, so the reply language is said last and by name. */
const REPLY: Record<string, string> = { uk: 'Відповідай українською мовою.', ru: 'Отвечай по-русски.', pl: 'Odpowiadaj po polsku.', de: 'Antworte auf Deutsch.', en: 'Reply in English.' }
/** A call says its language; typed Cyrillic is told apart by its own letters, and counts as Ukrainian for someone who has Ukrainian in the browser. */
function replyIn(q: string, call?: string) {
  const typed = /[іїєґ]/i.test(q) ? 'uk' : /[ыэъё]/i.test(q) ? 'ru' : /[а-я]/i.test(q) && navigator.languages.some((l) => l.startsWith('uk')) ? 'uk' : ''
  return REPLY[call?.slice(0, 2) ?? typed] ?? 'Reply in the language of the user\'s last message.'
}

export const useAssist = create<State>((set, get) => {
  /** One request at a time; a stopped or failed one leaves the last result alone. */
  const job = async (kind: 'style' | 'ask' | 'chat', work: (signal: AbortSignal) => Promise<void>) => {
    if (get().busy || useAI.getState().busy) return
    ctl = new AbortController()
    set({ busy: kind, error: '' })
    try { await work(ctl.signal) } catch (e) { set({ error: explainError(e, useAI.getState().settings.url) }) }
    set({ busy: null })
  }
  return {
    busy: null, style: null, answer: null, chat: null, error: '',
    clearChat: () => { if (get().busy === 'chat') ctl?.abort(); set({ chat: null, error: '' }) },
    send: (text, call) => job('chat', async (signal) => {
      const flatId = useStore.getState().flatId
      const old = get().chat
      const asked: ChatLine[] = [...(old?.flatId === flatId ? old.messages : []), { role: 'user', content: text }]
      const reply: ChatLine = { role: 'assistant', content: '' }
      set({ chat: { flatId, messages: asked } })
      // the answer grows in place; a chat that was cleared meanwhile stays cleared
      const alive = () => get().chat?.messages[asked.length - 1] === asked[asked.length - 1]
      const show = () => { if (alive()) set({ chat: { flatId, messages: [...asked, { ...reply }] } }) }

      const system: ChatMsg = { role: 'system', content: `You are the assistant inside a flat planner. Answer in the language of the user, briefly, in plain text. When the user asks to move, turn, add or remove furniture, repaint walls or change a floor, do it by calling the tools, then say what you did. Never say something changed unless a tool result says so. Do not change anything that was not asked for. ${call ? 'This is a voice call and your answer is read aloud: one to three short sentences, no lists, no ids, no colour codes. ' : ''}Walls cannot be moved. North is smaller z, east is larger x, rotation 0 faces south. Facts about the flat now:\n${flatFacts()}\n\n${replyIn(text, call)}` }
      const messages: ChatMsg[] = [system, ...asked.slice(-12).map((q): ChatMsg => ({ role: q.role, content: q.done?.length ? `${q.content}\n(changes made: ${q.done.join('; ')})` : q.content }))]
      let tools: unknown[] | undefined = CHAT_TOOLS
      // all the changes of one answer are one undo step, unless the user edited something by hand in between
      let before = useStore.getState().past, ours = before

      try {
        for (let round = 0; round < 6; round++) {
          const said = reply.content
          let got = '', calls
          try {
            calls = await chatStream(useAI.getState().settings, messages, (t) => { got = t; reply.content = [said, t].filter(Boolean).join('\n'); if (reply.content) show() }, signal, tools)
          } catch (e) {
            if (!tools || !/does not support tools/i.test(e instanceof Error ? e.message : '')) throw e
            tools = undefined
            set({ error: useAI.getState().settings.model + ' cannot make changes, it can only talk. Pick a Qwen model for editing.' })
            continue
          }
          if (!calls.length || signal.aborted || !alive() || useStore.getState().flatId !== flatId) break
          messages.push({ role: 'assistant', content: got, tool_calls: calls })
          if (useStore.getState().past !== ours) before = useStore.getState().past
          for (const c of calls) {
            const r = runTool(c.function.name, c.function.arguments ?? {})
            if (r.summary) reply.done = [...(reply.done ?? []), r.summary]
            messages.push({ role: 'tool', tool_name: c.function.name, content: JSON.stringify(r.result) })
          }
          const past = useStore.getState().past, known = new Set(before), first = past.findIndex((p) => !known.has(p))
          if (first >= 0) { useStore.setState({ past: past.slice(0, first + 1) }); reply.undo = past[first] }
          ours = useStore.getState().past
          show()
        }
        if (!reply.content && !reply.done) reply.content = 'No answer. Try to say it another way.'
        show()
      } catch (e) {
        if (!reply.content && !reply.done && alive()) set({ chat: { flatId, messages: asked.slice(0, -1) } }) // nothing came: the question goes back
        if (!(e instanceof DOMException && e.name === 'AbortError')) throw e
      }
    }),
    cancel: () => ctl?.abort(),
    suggestStyle: (mood) => job('style', async (signal) => {
      const flatId = useStore.getState().flatId, list = rooms()
      const system = 'You are an interior designer. Answer with ONE JSON object: {"idea": string, "rooms": [{"id": string, "wall": "#rrggbb", "floor": string, "finish": string}]}. '
        + `floor is one of: ${FLOORS.map((f) => f.id).join(', ')}. finish is one of: ${FINISHES.join(', ')}. Give every room once. Keep one palette across the flat.`
      const r = await chatJSON(useAI.getState().settings, system, `Wanted mood: ${mood}\nRooms:\n${list.map(line).join('\n')}`, signal)
      const d = parseJSON(r.text) as { idea?: unknown; rooms?: { id?: unknown; wall?: unknown; floor?: unknown; finish?: unknown }[] }
      if (useStore.getState().flatId !== flatId) return
      const rows: StyleRow[] = []
      for (const q of Array.isArray(d?.rooms) ? d.rooms : []) {
        const g = list.find((x) => x.id === q.id)
        if (!g || rows.some((x) => x.room === g.id) || typeof q.wall !== 'string' || !/^#[0-9a-f]{6}$/i.test(q.wall)) continue
        const wet = g.kind === 'bath'
        let floor = FLOORS.some((f) => f.id === q.floor) ? (q.floor as FloorId) : 'parquet'
        if (wet && !WET_FLOORS.includes(floor)) floor = 'tile'
        rows.push({ room: g.id, name: g.name, wall: q.wall, floor, finish: FINISHES.includes(q.finish as WallFinish) ? (q.finish as WallFinish) : 'plaster' })
      }
      if (!rows.length) throw new Error('The model gave no usable colours. Try again.')
      // one store change, so Undo takes the whole suggestion back
      const next = { ...useStore.getState().roomStyle }
      for (const x of rows) next[x.room] = { ...next[x.room], wall: x.wall, floor: x.floor, finish: x.finish }
      useStore.setState({ roomStyle: next })
      set({ style: { flatId, idea: typeof d.idea === 'string' ? d.idea : '', rows } })
    }),
    ask: (question) => job('ask', async (signal) => {
      const s = useStore.getState()
      const context = flatFacts()
      const r = await chatJSON(useAI.getState().settings, 'You advise on the layout of a flat. Answer in the language of the question, in at most 8 short sentences of plain text. Use only the facts given.', `${context}\n\nQuestion: ${question}`, signal, false)
      if (useStore.getState().flatId !== s.flatId) return
      set({ answer: { flatId: s.flatId, question, text: r.text.replace(/<think>[\s\S]*?<\/think>/g, '').trim() } })
    }),
  }
})
