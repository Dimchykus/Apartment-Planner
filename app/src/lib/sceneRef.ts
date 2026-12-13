import type { Scene } from 'three'

/** The live 3D scene, set by App and read by the Blender export. */
export const sceneRef: { current: Scene | null } = { current: null }
