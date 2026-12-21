import { create } from 'zustand'

/** What Walk mode shows on screen: whether the mouse is captured and what "E" would use. */
export const useWalkHud = create<{ locked: boolean; action: string | null }>(() => ({ locked: false, action: null }))
