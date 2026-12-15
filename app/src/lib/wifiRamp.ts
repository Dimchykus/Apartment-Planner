/** Colours of the signal map, weak to strong: one even climb in lightness (viridis), so it also reads for colour-blind people and in greyscale. */
export const RAMP = ['#3b0a57', '#46327e', '#365c8d', '#277f8e', '#1fa187', '#4ac16d', '#a0da39', '#fde725']
export const RAMP_FROM = -90, RAMP_TO = -35 // dBm
export const rampCss = `linear-gradient(90deg, ${RAMP.join(', ')})`
export const rampAt = (dbm: number) => { const q = Math.max(0, Math.min(1, (dbm - RAMP_FROM) / (RAMP_TO - RAMP_FROM))) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(q)); return `color-mix(in srgb, ${RAMP[i + 1]} ${Math.round((q - i) * 100)}%, ${RAMP[i]})` }
