import { startLinks } from './lib/links'
import { startMcpBridge } from './lib/mcpBridge'
import { StorageAlert } from './ui/StorageAlert'
import { Suspense, lazy, useEffect, useMemo, useRef } from 'react'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { OrbitControls, OrthographicCamera, Environment, Lightformer, SoftShadows } from '@react-three/drei'
import { EffectComposer, N8AO, Bloom, ToneMapping, SMAA } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { Flat, PlanOverlay } from './Flat'
import { Walker, Flyer } from './Walk'
import { WalkHud } from './ui/WalkHud'
import { DragPlane, Guides, WallHandles, Furniture, Keys } from './Editor'
import { Dimensions, ItemWallDims } from './Dims'
import { Outside, SkyDome, Studio, SunLight, ENV_SETTINGS } from './Outside'
import { SunPath, SunScene } from './Sun'
import { SunBar } from './ui/SunPanel'
import { RoomsLayer } from './Rooms'
import { Electrics } from './Electrics'
import { Utilities } from './Utilities'
import { WifiView } from './Wifi'
import { LifeView, pickItem } from './Life'
import { useLife } from './lifeRun'
import { LifeBar } from './ui/LifePanel'
import { MoneyTags } from './MoneyTags'
import { ClimateView } from './Climate'
import { m, initialNodes } from './plan'
import { useStore } from './store'
import { useUI, isTouch, simDark } from './ui/uiStore'
import { ChatDock } from './ui/Chat'
import { Sidebar, ToolPanel, ToolsTab, EDIT_MODES } from './ui/Sidebar'
import { LeftMenu } from './ui/LeftMenu'
import { SaveToServer } from './ui/OnlinePanel'
import { ConflictDialog } from './ui/ConflictDialog'
import { ModeBar, TopBar, Toast, Help } from './ui/Bars'
import { Tracer } from './ui/Tracer'
import { AiConnect } from './ui/AiConnect'
import { sceneRef } from './lib/sceneRef'
import { setShadowsStay, updateCutaway, type WallsView } from './lib/cutaway'
import { Joystick } from './ui/Joystick'
import { duplicateFlat } from './lib/libraryActions'
import { useAI } from './ai/aiStore'
import './App.css'

type Wall3 = NonNullable<ReturnType<typeof useUI.getState>['wallView']>
type Size = { width: number; height: number }
const zoom2d = (s: Size, w: number, h: number) => Math.min(s.width / (w * 1.25), s.height / (h * 1.25))
const zoomOrbit = (s: Size, w: number, h: number) => Math.min(s.width / (w * 1.5), s.height / (h * 1.5))
/** Where the 3D camera starts: high enough to look into the rooms, far enough to fit the flat. */
const HOME = new THREE.Vector3(0.62, 1.05, 0.82).normalize(), FOV = 42
const homeAt = (cx: number, cz: number, w: number, h: number, aspect = 1.6): [number, number, number] => { const t = Math.tan((FOV * Math.PI) / 360), d = (Math.max(5, Math.hypot(w, h)) / 2) * (useUI.getState().sunOn && !useLife.getState().on ? 1.3 : 1.02) /* room for the sun and its path */ / Math.sin(Math.atan(t * Math.min(1, aspect))); return [cx + HOME.x * d, HOME.y * d, cz + HOME.z * d] }
/** Shape of the part of the window that the side menu leaves free. */
const freeAspect = (s: Size) => { const u = useUI.getState(); return (s.width - (s.width >= 760 ? (u.toolsOpen ? 352 : 0) : 0)) / s.height }
const wallFrame = (s: Size, w: Wall3) => {
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2
  return { mx, mz, zoom: Math.min(s.width / (L * 1.25 + 0.5), s.height / 3.6) }
}

/** "Reset view": puts the camera of the current mode back where it starts. Walking restarts through the Walker's key. */
function ResetView({ cx, cz, w, h, view2d, ortho, fly, walk, wall }: { cx: number; cz: number; w: number; h: number; view2d: boolean; ortho: boolean; fly: boolean; walk: boolean; wall: Wall3 | null }) {
  const reset = useUI((s) => s.viewReset)
  const get = useThree((s) => s.get)
  useEffect(() => { // runs after the orbit controls were re-created for this reset, so their momentum is gone
    if (!reset || walk) return
    const { camera, size, controls, invalidate } = get()
    const wf = wall ? wallFrame(size, wall) : null
    const target = new THREE.Vector3(wf ? wf.mx : cx, wf ? 1.35 : 0, wf ? wf.mz : cz)
    camera.up.set(0, 1, 0)
    if (wall && wf) camera.position.set(wf.mx + wall.n[0] * 30, 1.35, wf.mz + wall.n[1] * 30)
    else if (view2d) camera.position.set(cx, 40, cz + 0.001)
    else camera.position.set(...homeAt(cx, cz, w, h, freeAspect(size)))
    camera.zoom = wf ? wf.zoom : !(camera as THREE.OrthographicCamera).isOrthographicCamera ? 1 : view2d ? zoom2d(size, w, h) : ortho && !fly ? zoomOrbit(size, w, h) : 1
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    const c = controls as unknown as { target?: THREE.Vector3; update?: () => void } | null
    if (!fly && c?.target) { c.target.copy(target); c.update?.() }
    invalidate()
  }, [reset]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** Flat 2D plan view: orthographic camera straight above, fitted to the window. */
function View2D({ cx, cz, w, h }: { cx: number; cz: number; w: number; h: number }) {
  const size = useThree((s) => s.size)
  const zoom = zoom2d(size, w, h)
  return <OrthographicCamera makeDefault position={[cx, 40, cz + 0.001]} zoom={zoom} near={0.1} far={200} />
}

function CameraRig({ cx, cz, w, h, k, off, still }: { cx: number; cz: number; w: number; h: number; k: string; off: boolean; still: boolean }) {
  const camera = useThree((s) => s.camera)
  const get = useThree((s) => s.get)
  const top = useStore((s) => s.topView)
  // also runs when the camera object itself is swapped (leaving the 2D / wall view), so the 3D view never keeps a top-down position
  useEffect(() => { if (!off && !still) { const { size } = get(); camera.position.set(...homeAt(cx, cz, w, h, freeAspect(size))); camera.up.set(0, 1, 0); camera.lookAt(cx, 0, cz) } }, [k, off, camera]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (top) { camera.position.set(cx, off ? 40 : 16, cz + 0.001); camera.lookAt(cx, 0, cz) } }, [top]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** Keep the flat visually centred in the part of the screen the menu doesn't cover. */
function ViewShift() {
  const { camera, size } = useThree()
  const open = useUI((s) => s.menuOpen) && size.width < 760
  const full = useUI((s) => s.sheetFull)
  const mode = useStore((s) => s.mode)
  const toolsShown = useUI((s) => s.toolsOpen) && size.width >= 760
  useEffect(() => {
    const narrow = size.width < 760
    const walking = mode === 'walk' || mode === 'fly'
    if ((!open && !toolsShown) || walking) { (camera as THREE.PerspectiveCamera).clearViewOffset?.(); camera.updateProjectionMatrix(); return }
    const c = camera as THREE.PerspectiveCamera
    if (narrow) c.setViewOffset?.(size.width, size.height, 0, size.height * (full ? 0.3 : 0.17), size.width, size.height)
    else c.setViewOffset?.(size.width, size.height, (toolsShown ? 176 : 0), 0, size.width, size.height)
    c.updateProjectionMatrix()
    return () => { c.clearViewOffset?.(); c.updateProjectionMatrix() }
  }, [camera, size.width, size.height, open, full, mode, toolsShown])
  return null
}

// the render window carries the whole Blender script, so it is loaded only when opened
const PanelPage = lazy(() => import('./ui/PanelPage').then((x) => ({ default: x.PanelPage })))
const RenderDialog = lazy(() => import('./ui/RenderDialog').then((x) => ({ default: x.RenderDialog })))

/** ?debug exposes the scene for automated tests. */
function DebugHook() {
  const three = useThree()
  useEffect(() => { sceneRef.current = three.scene }, [three])
  useEffect(() => { const w = window as unknown as { __planner?: Record<string, unknown> }; if (new URLSearchParams(location.search).has('debug') || import.meta.env.DEV) w.__planner = { ...(w.__planner ?? {}), three } }, [three])
  return null
}

/** Orbit view with an orthographic camera: same angle as the perspective view, but parallel lines stay parallel. */
function OrbitOrtho({ cx, cz, w, h }: { cx: number; cz: number; w: number; h: number }) {
  const size = useThree((s) => s.size)
  const zoom = zoomOrbit(size, w, h)
  return <OrthographicCamera makeDefault position={homeAt(cx, cz, w, h)} zoom={zoom} near={0.1} far={400} onUpdate={(c) => c.lookAt(cx, 0, cz)} />
}

/** Elevation view: orthographic camera facing one wall straight on (for aligning things on that wall). */
function WallView({ w }: { w: Wall3 }) {
  const size = useThree((s) => s.size)
  const { mx, mz, zoom } = wallFrame(size, w)
  return <OrthographicCamera makeDefault position={[mx + w.n[0] * 30, 1.35, mz + w.n[1] * 30]} zoom={zoom} near={0.1} far={80} onUpdate={(c) => c.lookAt(mx, 1.35, mz)} />
}

/** Without post-processing (fast mode) the renderer does the tone mapping itself. */
function Tone({ low, shadows }: { low: boolean; shadows: boolean /* materials have to be rebuilt when shadows go on or off */ }) {
  const { gl, scene } = useThree()
  useEffect(() => {
    gl.toneMapping = low ? THREE.NeutralToneMapping : THREE.NoToneMapping // the same curve as the <ToneMapping> pass below
    gl.toneMappingExposure = 1
    scene.traverse((o) => { const mt = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (mt) (Array.isArray(mt) ? mt : [mt]).forEach((x) => (x.needsUpdate = true)) })
  }, [low, shadows, gl, scene])
  return null
}

/** Frame-rate cap: the canvas is driven by this loop instead of the screen's refresh. It draws at the chosen rate while something is happening (camera, keys, edits, walking) and slowly when idle. */
function FpsLimiter({ fps, always, calm = false }: { fps: number; always: boolean; calm?: boolean /* 30 frames are enough while nobody touches anything (Life mode) */ }) {
  const advance = useThree((s) => s.advance)
  useEffect(() => {
    const iv = 1000 / fps
    let last = 0, raf = 0, active = performance.now() + 1500
    const wake = () => { active = performance.now() + 1500 }
    const evs = ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'keyup', 'touchmove', 'resize']
    evs.forEach((e) => window.addEventListener(e, wake, { passive: true }))
    const u1 = useStore.subscribe(wake), u2 = useUI.subscribe(() => { if (!calm) wake() }) // there the clock itself changes the store all the time
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick)
      const busy = always || performance.now() < active
      if (t - last >= (busy ? (calm && performance.now() >= active ? Math.max(iv, 1000 / 30) : iv) - 2 : 250)) { last = t; advance(t / 1000) } // r3f counts in seconds: milliseconds here made every useFrame step jump by its maximum
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); evs.forEach((e) => window.removeEventListener(e, wake)); u1(); u2() }
  }, [fps, always, calm, advance])
  return null
}

/** Counts the frames that are really drawn. */
function FpsMeter() {
  const n = useRef(0)
  useFrame(() => { n.current++ })
  useEffect(() => {
    const id = setInterval(() => { const el = document.getElementById('fps-meter'); if (el) el.textContent = n.current ? Math.round(n.current * 2) + ' FPS' : 'idle'; n.current = 0 }, 500)
    return () => clearInterval(id)
  }, [])
  return null
}

/** Connects to the local MCP server while the menu switch is on (see app/mcp). */
function McpHost() {
  const on = useUI((x) => x.mcp)
  useEffect(() => {
    if (!on) return
    return startMcpBridge((c) => useUI.getState().setMcpOn(c))
  }, [on])
  return null
}

const DPR: Record<string, [number, number]> = isTouch ? { low: [1, 1], med: [1, 1.5], high: [1, 1.5] } : { low: [1, 1], med: [1, 1.25], high: [1, 1.5] }
const MAX_DPR = isTouch ? 1.5 : 2 // a phone screen has 3 device pixels per point: drawing them all exhausts its GPU

/** The browser dropped the 3D context (out of GPU memory): go back to the light mode and start over instead of staying black. */
function ContextGuard() {
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    const lost = () => {
      if (useUI.getState().quality === 'low') return
      useUI.getState().setQuality('low')
      setTimeout(() => { const u = new URL(location.href); u.searchParams.delete('quality'); history.replaceState(null, '', u); location.reload() }, 300) // without ?quality=, which would bring the heavy mode back
    }
    const el = gl.domElement
    el.addEventListener('webglcontextlost', lost)
    return () => el.removeEventListener('webglcontextlost', lost)
  }, [gl])
  return null
}

/** While the camera is being dragged nothing in the scene changes, so the shadow map is not redrawn (one big saving per frame). It is redrawn once when the drag ends. */
function FreezeShadows() {
  const controls = useThree((s) => s.controls) as unknown as THREE.EventDispatcher | null
  const gl = useThree((s) => s.gl), invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    if (!controls) return
    const start = () => { gl.shadowMap.autoUpdate = false }
    const end = () => { gl.shadowMap.autoUpdate = true; gl.shadowMap.needsUpdate = true; invalidate() }
    controls.addEventListener('start' as never, start); controls.addEventListener('end' as never, end)
    return () => { controls.removeEventListener('start' as never, start); controls.removeEventListener('end' as never, end); gl.shadowMap.autoUpdate = true }
  }, [controls, gl, invalidate])
  return null
}

/** Lowers the walls that stand between the camera and the rooms (lib/cutaway.ts). */
function Cutaway({ view }: { view: WallsView }) {
  const gl = useThree((s) => s.gl), invalidate = useThree((s) => s.invalidate)
  useEffect(() => { invalidate() }, [view, invalidate])
  useFrame(({ camera }, dt) => {
    if (updateCutaway(view, camera.position, Math.min(dt, 0.05))) { gl.shadowMap.needsUpdate = true; invalidate() }
  })
  return null
}

export default function App() {
  const mode = useStore((s) => s.mode)
  const flatId = useStore((s) => s.flatId)
  const dragging = useStore((s) => !!s.drag)
  const tracer = useUI((s) => s.tracer)
  const wallViewRaw = useUI((s) => s.wallView)
  const on2d = useUI((s) => s.on2d)
  const overlay = useUI((s) => s.overlay)
  const flatOpacity = useUI((s) => s.flatOpacity)
  const env = useUI((s) => s.env)
  const q = useUI((s) => s.quality)
  const theme = useUI((s) => s.theme)
  const ceiling2d = useUI((s) => s.ceiling2d)
  const ortho = useUI((s) => s.ortho)
  const fps = useUI((s) => s.fps)
  const res = useUI((s) => s.res)
  const showFps = useUI((s) => s.showFps)
  const viewReset = useUI((s) => s.viewReset)
  const tracerOpen = !!tracer
  const page = useUI((s) => s.page)
  const renderOpen = useUI((x) => x.renderOpen)
  const post = q !== 'low' && !isTouch // ambient occlusion, bloom and anti-aliasing passes: desktop only
  const fly = mode === 'fly'
  const walk = mode === 'walk'
  const wallView = !walk && !fly ? wallViewRaw : null
  const view2d = on2d && !walk && !fly && !wallView // flat top-down 2D view
  const nets = mode === 'utilities' // wires and pipes: walls and furniture turn to glass
  const solid = useUI((s) => s.net.solid)
  const wifi = mode === 'wifi', wifiSolid = useUI((s) => s.wifi.solid), wavesMove = useUI((s) => s.wifi.waves && s.wifi.play) && wifi
  const climate = mode === 'climate', climateSolid = useUI((s) => s.climate.solid), airMoves = useUI((s) => s.climate.play || s.climate.flow) && climate
  const op = nets ? solid : wifi ? wifiSolid : climate ? climateSolid : overlay ? flatOpacity : 1
  const life = useLife((s) => s.on), lifeRuns = useLife((s) => s.on && s.play)
  const wallsView = useUI((s) => s.wallsView)
  const wallEdit = mode === 'walls' || mode === 'openings' // these modes need every wall in place
  const cut: WallsView = walk || fly || wallView || wallEdit || view2d || overlay || nets || wifi || climate ? 'full' : wallsView
  const scenery = !view2d && env !== 'off' && q !== 'low'
  const dark = theme === 'dark'
  const sim = useUI((s) => s.sunOn), roof = useUI((s) => s.sunRoof) // sun simulation: light by the clock, a ceiling that keeps the sun out
  const lampsOn = useUI((s) => (s.sunOn ? simDark(s) : env === 'night' || env === 'sunset'))
  useEffect(() => { setShadowsStay(sim) }, [sim])
  const { cx, cz, fw, fh } = useMemo(() => {
    const pts = Object.values(initialNodes)
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
    return { cx: m((minX + maxX) / 2), cz: m((minY + maxY) / 2), fw: m(maxX - minX), fh: m(maxY - minY) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flatId])

  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  useEffect(() => { // choosing an edit mode shows its tools; leaving it brings back the general tab
    const edit = EDIT_MODES.includes(mode)
    useUI.getState().setSheetTab(edit ? 'tools' : 'general')
    if (edit) useUI.getState().setToolsOpen(true)
  }, [mode])
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    if (q.has('debug') || import.meta.env.DEV) (window as unknown as Record<string, unknown>).__planner = { ...((window as unknown as { __planner?: object }).__planner ?? {}), store: useStore, ui: useUI, ai: useAI } // for tests / demos
    const dup = q.get('dup') // ?dup=<flat id>: make an editable copy and open it in the tracer (used for demos / tests)
    if (dup) { const id = duplicateFlat(dup); if (id) useUI.getState().openTracer(id) }
    void startLinks() // ?flat= / ?online= / ?mode= and the address that follows the app
  }, [])

  return (
    <div className="app">
      <Canvas frameloop={fps ? 'never' : walk || fly ? 'always' : 'demand'} shadows={q !== 'low' || sim ? 'percentage' : false} dpr={res ? Math.max(0.4, Math.min(MAX_DPR, (window.devicePixelRatio || 1) * res)) : DPR[q]} camera={{ position: homeAt(cx, cz, fw, fh), fov: FOV, near: 0.1, far: 5000 }}
        gl={{ toneMapping: THREE.NoToneMapping, antialias: isTouch, preserveDrawingBuffer: true }}
        onPointerMissed={() => useStore.getState().select(null)}
        onCreated={() => requestAnimationFrame(() => requestAnimationFrame(() => window.__appReady?.()))}>
        {!sim && !scenery && <Studio cx={cx} cz={cz} fw={fw} fh={fh} dark={dark || (env === 'night' && !view2d)} plain={view2d} />}
        <Cutaway view={cut} />
        <Tone low={!post} shadows={q !== 'low' || sim} />
        <ContextGuard />
        <FreezeShadows />
        {fps > 0 && <FpsLimiter fps={fps} always={walk || fly || wavesMove || airMoves || lifeRuns} calm={lifeRuns && !walk && !fly} />}
        {showFps && <FpsMeter />}
        <DebugHook />
        <Suspense fallback={null}>
          {q === 'high' && post && <SoftShadows size={18} samples={12} />}
          {/* studio-style reflections made from light panels: no HDRI download, works offline */}
          {q !== 'low' && <Environment resolution={isTouch ? 128 : q === 'high' ? 512 : 256} environmentIntensity={view2d ? 0.55 : ENV_SETTINGS[env].envI * (walk ? 1.7 : 1)}>
            <Lightformer form="rect" intensity={2.6} position={[0, 7, 0]} rotation-x={Math.PI / 2} scale={[16, 16, 1]} color="#ffffff" />
            <Lightformer form="rect" intensity={2.2} position={[-9, 3.5, 1]} rotation-y={Math.PI / 2} scale={[9, 6, 1]} color="#fff7ec" />
            <Lightformer form="rect" intensity={1.0} position={[9, 3, 2]} rotation-y={-Math.PI / 2} scale={[12, 5, 1]} color="#dfe9f6" />
            <Lightformer form="rect" intensity={0.9} position={[0, 3, -9]} scale={[14, 5, 1]} color="#eef3f8" />
            <Lightformer form="rect" intensity={1.3} position={[2, 4, 9]} rotation-y={Math.PI} scale={[8, 5, 1]} color="#fff6ea" />
            <Lightformer form="rect" intensity={0.6} position={[0, -6, 0]} rotation-x={-Math.PI / 2} scale={[24, 24, 1]} color="#dcd5cb" />
          </Environment>}
          {/* under a ceiling the sun only comes through the windows: more light bounced from the walls */}
          {sim ? <SunScene cx={cx} cz={cz} fw={fw} fh={fh} quality={q} street={scenery} flat2d={view2d} indoor={walk} /> : (<>
          <hemisphereLight args={[env === 'night' && !view2d ? '#8fa3d6' : '#f6f9ff', '#d8d0c5', q === 'low' ? (env === 'night' ? 1 : 1.7) : view2d ? 0.8 : ENV_SETTINGS[env].hemi * (walk ? 2 : 1)]} />
          <SunLight env={view2d ? 'off' : env} cx={cx} cz={cz} quality={q} />
          {scenery && <><SkyDome env={env} /><Outside env={env} cx={cx} cz={cz} fw={fw} fh={fh} /></>}
          </>)}
          {sim && !life && !walk && !fly && !wallView && <SunPath cx={cx} cz={cz} fw={fw} fh={fh} flat2d={view2d} />}
          <Flat ceiling={walk} roof={sim ? roof : undefined} opacity={op} />
          <Electrics view2d={view2d && !sim && !nets && !wifi && !climate} ceiling2d={ceiling2d} ceiling={walk || fly || !!wallView} pendants={cut !== 'down'} />
          <Furniture editable={mode === 'furniture' || mode === 'move' || mode === 'dims' || mode === 'money'} movable={mode === 'move'} showBad={mode === 'furniture' || mode === 'move'} opacity={op} onUse={mode === 'life' ? pickItem : undefined} />
          {overlay && <PlanOverlay key={flatId} opacity={1 - flatOpacity} />}
          {mode === 'walls' && <WallHandles />}
          {mode === 'dims' && <Dimensions />}
          {(mode === 'furniture' || mode === 'move' || mode === 'dims') && <ItemWallDims />}
          {mode === 'rooms' && <RoomsLayer />}
          {nets && <Utilities plan2d={view2d} />}
          {wifi && <WifiView plan2d={view2d} dark={dark} />}
          {climate && <ClimateView plan2d={view2d} />}
          {life && <LifeView key={flatId} walk={walk || fly} plan2d={view2d} />}
          {mode === 'money' && <MoneyTags />}
          <DragPlane />
          <Guides />
        </Suspense>
        {walk
          ? <Walker key={viewReset} />
          : fly
          ? <Flyer />
          : <OrbitControls key={[flatId, view2d, wallView?.label ?? '', ortho, viewReset].join()} makeDefault enabled={!dragging && !tracerOpen} target={wallView ? [(wallView.a[0] + wallView.b[0]) / 2, 1.35, (wallView.a[1] + wallView.b[1]) / 2] : [cx, 0, cz]} maxPolarAngle={Math.PI / 2.02}
              enableRotate={!view2d && !wallView} screenSpacePanning
              mouseButtons={view2d ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN } : undefined}
              touches={view2d ? { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN } : undefined} />}
        {view2d && <View2D key={flatId} cx={cx} cz={cz} w={fw} h={fh} />}
        {wallView && <WallView key={wallView.label} w={wallView} />}
        {ortho && !view2d && !wallView && !walk && !fly && <OrbitOrtho key={flatId} cx={cx} cz={cz} w={fw} h={fh} />}
        <CameraRig cx={cx} cz={cz} w={fw} h={fh} k={flatId} off={view2d} still={walk || fly} />
        <ResetView cx={cx} cz={cz} w={fw} h={fh} view2d={view2d} ortho={ortho} fly={fly} walk={walk} wall={wallView} />
        <ViewShift />
        {post && (
          <EffectComposer multisampling={q === 'high' ? 4 : 0}>
            <N8AO halfRes={q !== 'high'} aoRadius={0.5} intensity={2} distanceFalloff={0.6} color="#1c1815" quality={q === 'high' ? 'medium' : 'performance'} />
            <Bloom intensity={lampsOn ? 0.4 : 0.12} luminanceThreshold={1} mipmapBlur />
            <ToneMapping mode={ToneMappingMode.NEUTRAL} />
            <SMAA />
          </EffectComposer>
        )}
      </Canvas>

      {walk && <WalkHud />}
      {showFps && <div id="fps-meter" style={{ position: 'fixed', left: 10, bottom: 10, zIndex: 30, padding: '3px 8px', borderRadius: 8, background: 'rgba(0,0,0,.6)', color: '#7CFC9A', font: '600 12px monospace', pointerEvents: 'none' }}>…</div>}
      <McpHost />
      <Keys />
      <TopBar />
      <LeftMenu />
      <SaveToServer />
      <Sidebar />
      <ToolPanel />
      <ToolsTab />
      <ModeBar />
      <ChatDock />
      <LifeBar /* before the sun bar: it hands the clock over */ />
      <SunBar />
      {isTouch && (walk || fly) && <Joystick fly={fly} />}
      <StorageAlert />
      <Toast />
      <Help />
      <ConflictDialog />
      <AiConnect />
      {page === 'panel' && <Suspense fallback={null}><PanelPage /></Suspense>}
      {renderOpen && <Suspense fallback={null}><RenderDialog /></Suspense>}
      {tracerOpen && <Tracer key={tracer!.id ?? 'new'} />}
    </div>
  )
}
