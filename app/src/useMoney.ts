import { useMemo } from 'react'
import { useStore, useAllWalls } from './store'
import { useNets } from './useNets'
import { DEFAULT_CUR, moneyLines, totals, type Line, type Price, type Totals } from './lib/money'

const NONE: Record<string, Price> = {}

/** The bill of the open flat: every line, the user's prices and the sums. Worked out again only when something it depends on changes. */
export function useMoney(): { lines: Line[]; prices: Record<string, Price>; sum: Totals; cur: string; budget: number | undefined } {
  const nodes = useStore((s) => s.nodes), customWalls = useStore((s) => s.customWalls), furniture = useStore((s) => s.furniture), roomStyle = useStore((s) => s.roomStyle)
  const lights = useStore((s) => s.lights), money = useStore((s) => s.money), openings = useStore((s) => s.openings), flatId = useStore((s) => s.flatId)
  const walls = useAllWalls(), plan = useNets()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lines = useMemo(() => moneyLines({ nodes, walls, customWalls, furniture, roomStyle, lights, plan, money: { extras: money.extras } }), [nodes, walls, customWalls, furniture, roomStyle, lights, plan, money.extras, openings, flatId])
  const prices = money.prices ?? NONE
  const sum = useMemo(() => totals(lines, prices), [lines, prices])
  return { lines, prices, sum, cur: money.cur || DEFAULT_CUR, budget: money.budget }
}
