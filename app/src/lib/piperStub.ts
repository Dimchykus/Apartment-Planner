// The one-file build has no room for the voice's runtime (12 MB of WebAssembly): there the browser's own voice reads.
export const ukVoice = (): { voice: null; percent: number; loading: Promise<never> } => ({ voice: null, percent: 0, loading: new Promise<never>(() => {}) })
export const unlockAudio = () => {}
export const play = (_: unknown) => ({ done: Promise.resolve(), stop: () => {} })
