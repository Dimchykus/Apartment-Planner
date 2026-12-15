import { useMemo } from 'react'
import { useStore } from './store'
import { planNets, type NetPlan } from './lib/nets'

let last: { key: unknown[]; plan: NetPlan } | null = null // the mode, its tools and the panel page all ask for the same plan

/** Wires, pipes and the panel of the active flat, worked out again whenever something they depend on changes. */
export function useNets(): NetPlan {
  const nodes = useStore((s) => s.nodes), customWalls = useStore((s) => s.customWalls), furniture = useStore((s) => s.furniture), roomKinds = useStore((s) => s.roomKinds)
  const lights = useStore((s) => s.lights), switches = useStore((s) => s.switches), nets = useStore((s) => s.nets), openings = useStore((s) => s.openings), flatId = useStore((s) => s.flatId)
  const dragging = useStore((s) => !!s.drag)
  return useMemo(() => {
    if (dragging && last && last.key.at(-1) === flatId) return last.plan // sockets and cables catch up when the item is dropped
    const key = [nodes, customWalls, furniture, roomKinds, lights, switches, nets, openings, flatId]
    if (!last || key.some((v, i) => v !== last!.key[i])) last = { key, plan: planNets({ nodes, customWalls, furniture, roomKinds, lights, switches, nets }) }
    return last.plan
  }, [nodes, customWalls, furniture, roomKinds, lights, switches, nets, openings, flatId, dragging])
}
