import { useMemo } from 'react'
import { useStore } from './store'
import { useUI } from './ui/uiStore'
import { useNets } from './useNets'
import { DEFAULT_ANTS, field, withDefaults, wifiScene, type Band, type Field, type Router, type Scene, type Wifi } from './lib/wifi'

/** Keeps the last result: the picture and the panel ask for the same thing. */
function once<T>() {
  let last: { key: unknown[]; value: T } | null = null
  return (key: unknown[], make: () => T) => { if (!last || key.some((v, i) => v !== last!.key[i])) last = { key, value: make() }; return last.value }
}
const sceneOnce = once<Scene>(), routerOnce = once<Router>(), fieldOnce = once<Field>()

/** Walls, doors and furniture the way the signal sees them. */
export function useWifiScene(): Scene {
  const nodes = useStore((s) => s.nodes), customWalls = useStore((s) => s.customWalls), furniture = useStore((s) => s.furniture), roomKinds = useStore((s) => s.roomKinds), doorState = useStore((s) => s.doorState)
  const openings = useStore((s) => s.openings), flatId = useStore((s) => s.flatId), { inner, outer, plainGlass, noItems } = useStore((s) => s.wifi)
  return useMemo(() => sceneOnce([nodes, customWalls, furniture, roomKinds, doorState, openings, flatId, inner, outer, plainGlass, noItems],
    () => wifiScene({ nodes, customWalls, furniture, roomKinds, doorState, wifi: { inner, outer, plainGlass, noItems } })), [nodes, customWalls, furniture, roomKinds, doorState, openings, flatId, inner, outer, plainGlass, noItems])
}

/** The router as the user set it up; until it is placed it stands at the internet socket (the one of the Utilities mode). */
export function useRouter(): Router {
  const wifi = useStore((s) => s.wifi), drag = useUI((s) => s.wifi.drag), plan = useNets()
  return useMemo(() => routerOnce([wifi, drag, plan], () => {
    const q = plan.points.find((p) => p.key === 'net') ?? plan.panelAt
    return withDefaults({ ...wifi, ...drag }, { x: q.x + q.nx * 0.1, z: q.z + q.nz * 0.1, rot: Math.atan2(q.nx, q.nz) })
  }), [wifi, drag, plan])
}

/** Signal map of the flat; coarser while the router is being dragged, so that it keeps up with the hand. */
export function useField(band: Band): Field {
  const scene = useWifiScene(), r = useRouter(), rough = useUI((s) => !!s.wifi.drag)
  return useMemo(() => fieldOnce([scene, r, band, rough], () => field(scene, r, band, rough ? 0.22 : 0.1)), [scene, r, band, rough])
}

export const antsOf = (w: Wifi) => w.ants ?? DEFAULT_ANTS
