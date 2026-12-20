import type { AcMode } from './climate'

/** Colours of the temperature map: blue = too cold, grey = pleasant, red = too hot. Pleasant is 24 °C in summer clothes (cooling) and 21 °C in winter (heating). */
export const HEAT = ['#173f8a', '#3f7fd0', '#9dc3ea', '#e9e7e1', '#f2b184', '#dd6a33', '#9c2c15']
export const HEAT_SPAN = 18
export const heatFrom = (mode: AcMode) => (mode === 'cool' ? 15 : 12) // °C of the first colour
export const heatCss = `linear-gradient(90deg, ${HEAT.join(', ')})`
export const heatPos = (t: number, mode: AcMode) => Math.max(0, Math.min(1, (t - heatFrom(mode)) / HEAT_SPAN))
export const heatAt = (t: number, mode: AcMode) => { const q = heatPos(t, mode) * (HEAT.length - 1), i = Math.min(HEAT.length - 2, Math.floor(q)); return `color-mix(in srgb, ${HEAT[i + 1]} ${Math.round((q - i) * 100)}%, ${HEAT[i]})` }
