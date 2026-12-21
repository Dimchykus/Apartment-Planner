import type { Mode } from '../store'

/** Extra modes. They share one button of the bottom bar, which opens a list of them; a new one is one line here (plus its panel in Sidebar.tsx). */
export const MODS: { id: Mode; label: string; title: string; icon: string; text: string }[] = [
  { id: 'sun', label: 'Sun', title: 'Sun & light', icon: 'sun', text: 'Where the sun shines, hour by hour' },
  { id: 'utilities', label: 'Utilities', title: 'Utilities', icon: 'bolt', text: 'Wires, electrical panel and pipes' },
  { id: 'climate', label: 'Climate', title: 'Climate', icon: 'snow', text: 'Air conditioner: cooling, heating, temperature everywhere' },
  { id: 'wifi', label: 'Wi-Fi', title: 'Wi-Fi', icon: 'wifi', text: 'Signal in every room, best place for the router' },
  { id: 'life', label: 'Life', title: 'Life in the flat', icon: 'people', text: 'Residents live here in fast time: sleep, cook, work, watch TV' },
  { id: 'money', label: 'Money', title: 'Money', icon: 'coin', text: 'What it costs to build and buy: prices, links, comments' },
]
