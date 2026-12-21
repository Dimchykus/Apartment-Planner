import { create } from 'zustand'
import { useStore } from '../store'
import type { FType, Furn } from '../catalog'

export type SeatState = {
  id: string
  x: number
  y: number
  z: number
  yaw: number
  prev: [number, number, number]
}

type InteractStore = {
  active: Record<string, boolean>
  seat: SeatState | null
  toggle: (id: string) => void
  sit: (seat: SeatState) => void
  stand: () => void
  clear: () => void
}

export const useFurnInteract = create<InteractStore>((set) => ({
  active: {},
  seat: null,
  toggle: (id) => set((s) => ({ active: { ...s.active, [id]: !s.active[id] } })),
  sit: (seat) => set({ seat }),
  stand: () => set({ seat: null }),
  clear: () => set({ active: {}, seat: null }),
}))

const TOGGLE_TYPES = new Set<FType>([
  'projector',
  'projectorScreen',
  'fridge',
  'kitchen',
  'washer',
  'dryer',
  'washerDryer',
  'tv',
  'tvUnit',
  'shower',
  'curtains',
  'floorLamp',
  'tableLamp',
  'pendantLight',
  'wallLamp',
  'contourLight',
  'fireplace',
])

const SEAT_TYPES = new Set<FType>([
  'simCockpit',
  'desk',
  'gamingDesk',
  'cornerDesk',
  'chair',
  'officeChair',
  'gamingChair',
  'sofa',
  'lSofa',
  'armchair',
  'loungeChair',
  'bench',
  'beanBag',
  'bed',
])

export const isSeat = (t: FType) => SEAT_TYPES.has(t)
export const isInteractive = (t: FType) => TOGGLE_TYPES.has(t) || SEAT_TYPES.has(t)

/** Effective ON/OPEN state for items whose style already encodes an initial state (e.g. projectorScreen, projector, curtains). */
export function isScreenOpen(q: Furn, active: boolean): boolean {
  const baseClosed = !!q.style?.endsWith('Closed')
  return active ? baseClosed : !baseClosed
}

export function isProjectorOn(q: Furn, active: boolean): boolean {
  const baseOn = q.style === 'ceilingOn'
  return active ? !baseOn : baseOn
}

/** Seated first-person eye position & facing yaw (radians around Y, matching Three.js camera look direction). */
export function seatPose(q: Furn): Omit<SeatState, 'id' | 'prev'> {
  let lx = 0, ly = 1.08, lz = 0.05, lookBack = false
  if (q.type === 'simCockpit') { lx = 0.1; ly = 0.96; lz = -0.32 }
  else if (q.type === 'desk' || q.type === 'gamingDesk' || q.type === 'cornerDesk') { lx = 0; ly = 1.18; lz = 0.62; lookBack = true }
  else if (q.type === 'chair' || q.type === 'officeChair' || q.type === 'gamingChair') { lx = 0; ly = 1.14; lz = 0.02 }
  else if (q.type === 'bed') { lx = 0; ly = 0.88; lz = -0.45 }
  else { lx = 0; ly = 1.02; lz = 0.1 }

  const c = Math.cos(q.rot), s = Math.sin(q.rot)
  const x = q.x + lx * c + lz * s
  const z = q.z - lx * s + lz * c
  // In local coords, +z is forward; in Three.js camera looks down -z by default -> yaw = q.rot + PI faces +z
  const yaw = q.rot + (lookBack ? 0 : Math.PI)
  return { x, y: (q.y ?? 0) + ly, z, yaw }
}

/** Human-readable action prompt for HUD & hover tooltip. */
export function furnActionLabel(q: Furn, active: boolean, seatedId: string | null): string | null {
  if (!isInteractive(q.type)) return null
  if (isSeat(q.type)) {
    if (seatedId === q.id) return 'Stand up'
    if (q.type === 'simCockpit') return 'Sit in cockpit'
    if (q.type === 'desk' || q.type === 'gamingDesk' || q.type === 'cornerDesk') return 'Sit at desk'
    if (q.type === 'bed') return 'Lie on bed'
    return 'Sit down'
  }
  switch (q.type) {
    case 'projector': return isProjectorOn(q, active) ? 'Turn off projector' : 'Turn on projector'
    case 'projectorScreen': return isScreenOpen(q, active) ? 'Roll up screen' : 'Lower projector screen'
    case 'fridge': return active ? 'Close fridge' : 'Open fridge'
    case 'kitchen': return active ? 'Close dishwasher' : 'Open dishwasher'
    case 'washer': return active ? 'Close washer' : 'Open washer'
    case 'dryer': return active ? 'Close dryer' : 'Open dryer'
    case 'washerDryer': return active ? 'Close washer & shelf' : 'Open washer & shelf'
    case 'tv':
    case 'tvUnit': return active ? 'Turn on TV' : 'Turn off TV'
    case 'shower': return active ? 'Close shower door' : 'Open shower door'
    case 'curtains': return active ? 'Toggle curtains' : 'Toggle curtains'
    case 'contourLight': return active ? 'Turn on contour light' : 'Turn off contour light'
    case 'fireplace': return active ? 'Turn off fireplace' : 'Light fireplace'
    default: return active ? 'Turn off' : 'Turn on'
  }
}

/** Execute interaction with a furniture item (works from both View-mode click and Walk-mode E key). */
export function triggerFurnInteract(q: Furn, fromWalk: boolean, camPos?: [number, number, number]): boolean {
  if (!isInteractive(q.type)) return false
  const st = useFurnInteract.getState()
  if (isSeat(q.type)) {
    if (st.seat?.id === q.id) {
      st.stand()
      return true
    }
    const pose = seatPose(q)
    st.sit({
      id: q.id,
      ...pose,
      prev: camPos ?? [pose.x, 1.62, pose.z],
    })
    if (!fromWalk) useStore.getState().setMode('walk')
    return true
  }
  st.toggle(q.id)
  return true
}
