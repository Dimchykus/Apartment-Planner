// What the chat of the AI tab may change: furniture (move, turn, add, remove) and the walls / floor of a room.
// The furniture edits are the same ones the MCP server uses (lib/mcpBridge.ts), so no server is needed here.
import { misplacedReason } from '../autofurnish'
import { CATALOG, type FType } from '../catalog'
import { ops } from '../lib/mcpBridge'
import { FLOORS, floorInfo, type FloorId, type WallFinish } from '../materials'
import { rooms } from '../plan'
import { kindInfo } from '../roomkinds'
import { useStore } from '../store'

const FINISHES: WallFinish[] = ['plaster', 'smooth', 'brick', 'tile']
const SIDES = ['north', 'south', 'east', 'west']

const tool = (name: string, description: string, properties: Record<string, unknown>, required: string[]) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } })
const text = (description: string, list?: string[]) => ({ type: 'string', description, ...(list ? { enum: list } : {}) })
const number = (description: string) => ({ type: 'number', description })
const place = {
  x: number('metres, east'), z: number('metres, south'), rotation_deg: number('absolute rotation, 0 faces south, 90 east, 180 north, 270 west'),
  room: text('room id'), against_wall: text('put the back against this side of the room (needs room)', SIDES),
}

export const CHAT_TOOLS = [
  tool('move_furniture', 'Move and/or turn an item', { id: text('furniture id'), ...place }, ['id']),
  tool('add_furniture', 'Add a new item', { type: text('furniture type', Object.keys(CATALOG)), ...place, color: text('#rrggbb') }, ['type']),
  tool('remove_furniture', 'Remove an item', { id: text('furniture id') }, ['id']),
  tool('set_room_style', 'Repaint the walls and/or change the floor of a room', { room: text('room id, or "all"'), wall_color: text('#rrggbb'), wall_finish: text('wall covering', FINISHES), floor: text('floor', FLOORS.map((f) => f.id)) }, ['room']),
]

const roomLabel = (id: string) => { const k = useStore.getState().roomKinds[id]; return k ? kindInfo(k).label : (rooms.find((r) => r.id === id)?.name ?? id) }
const roomId = (v: unknown) => {
  if (v === undefined || v === '') return undefined
  const q = String(v).toLowerCase(), r = rooms.find((x) => x.id.toLowerCase() === q || roomLabel(x.id).toLowerCase() === q)
  if (!r) throw new Error(`Unknown room "${v}". Room ids: ${rooms.map((x) => x.id).join(', ')}`)
  return r.id
}
const label = (id: unknown) => { const f = useStore.getState().furniture.find((q) => q.id === id); return f ? CATALOG[f.type as FType].label : String(id) }
const problemOf = (id: string) => { const s = useStore.getState(), f = s.furniture.find((q) => q.id === id); return f ? misplacedReason(f, s.nodes, s.customWalls, s.furniture) : null }

/** Models often send numbers as strings and empty strings for what they leave out. */
function clean(a: Record<string, unknown>) {
  const o: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(a)) {
    if (v === null || v === undefined || v === '') continue
    o[k] = ['x', 'z', 'rotation_deg'].includes(k) && Number.isFinite(Number(v)) ? Number(v) : v
  }
  if (o.room !== undefined && o.room !== 'all') o.room = roomId(o.room)
  if (o.against_wall !== undefined && !SIDES.includes(String(o.against_wall))) delete o.against_wall
  return o
}

/** Runs one tool call. `result` goes back to the model, `summary` is shown to the user when something changed. */
export function runTool(name: string, raw: Record<string, unknown>): { result: unknown; summary?: string } {
  try {
    const a = clean(raw), s = useStore.getState()
    if (name === 'move_furniture') {
      const what = label(a.id)
      ops.move_furniture(a)
      const problem = problemOf(String(a.id))
      return { result: { ok: true, problem }, summary: `Moved: ${what}${problem ? ` (⚠ ${problem})` : ''}` }
    }
    if (name === 'add_furniture') {
      const r = ops.add_furniture(a) as { added: { id: string }[] }
      const id = r.added[0].id
      // without an exact spot, look for a free one
      if (a.x === undefined && a.against_wall === undefined && problemOf(id)) useStore.getState().fitOne(id)
      const problem = problemOf(id)
      return { result: { ok: true, id, problem }, summary: `Added: ${label(id)}${problem ? ` (⚠ ${problem})` : ''}` }
    }
    if (name === 'remove_furniture') {
      const what = label(a.id)
      ops.remove_furniture(a)
      return { result: { ok: true }, summary: 'Removed: ' + what }
    }
    if (name === 'set_room_style') {
      const room = a.room as string | undefined
      if (!room) throw new Error('Give a room id or "all".')
      const wall = a.wall_color as string | undefined, floor = a.floor as FloorId | undefined, finish = a.wall_finish as WallFinish | undefined
      if (wall !== undefined && !/^#[0-9a-f]{6}$/i.test(wall)) throw new Error('wall_color must be #rrggbb.')
      if (floor !== undefined && !FLOORS.some((f) => f.id === floor)) throw new Error('Unknown floor.')
      if (finish !== undefined && !FINISHES.includes(finish)) throw new Error('Unknown wall_finish.')
      const patch = { ...(wall ? { wall } : {}), ...(floor ? { floor } : {}), ...(finish ? { finish } : {}) }
      if (!Object.keys(patch).length) throw new Error('Give wall_color, wall_finish or floor.')
      if (room === 'all') s.styleAll(patch); else s.setRoomStyle(room, patch)
      const what = [wall && `walls ${wall}`, finish, floor && `floor ${floorInfo(floor).label}`].filter(Boolean).join(', ')
      return { result: { ok: true }, summary: `${room === 'all' ? 'All rooms' : roomLabel(room)}: ${what}` }
    }
    throw new Error('Unknown tool ' + name)
  } catch (e) { return { result: { error: e instanceof Error ? e.message : String(e) } } }
}
