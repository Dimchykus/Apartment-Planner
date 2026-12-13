import { memo, useMemo } from 'react'
import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import { rooms, CEILING, m, PX_PER_M, insetRoom, flat } from './plan'
import { useStore, useAllWalls } from './store'
import { floorTexture, floorInfo, defaultFloor, DEFAULT_WALL } from './materials'
import { Openings } from './Openings'
import { wallBoxes, wallSides } from './lib/wallGeom'

export const Flat = memo(function Flat({ ceiling, opacity = 1 }: { ceiling: boolean; opacity?: number }) {
  const solid = opacity >= 0.99
  const nodes = useStore((s) => s.nodes)
  const flatId = useStore((s) => s.flatId)
  const roomStyle = useStore((s) => s.roomStyle)
  const openings = useStore((s) => s.openings)
  const mode = useStore((s) => s.mode)
  const tool = useStore((s) => s.openingTool)
  const walls = useAllWalls()
  const sig = walls.map((w) => w.id + w.thick + (w.door ? 'd' : '')).join()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const boxes = useMemo(() => walls.flatMap((w) => wallBoxes(w, nodes)), [nodes, sig, openings])
  const roomShapes = useMemo(() => rooms.map((r) => ({ r, shape: new THREE.Shape(insetRoom(r, nodes).map(([x, y]) => new THREE.Vector2(m(x), m(y)))) })), [nodes, flatId])

  // which room is on each side of every wall (so each side can have its own colour)
  const sides = useMemo(() => wallSides(walls, nodes), [nodes, walls])

  const matCache = useMemo(() => new Map<string, THREE.MeshStandardMaterial>(), [])
  const wallMat = (color: string) => {
    const k = color + '|' + opacity
    let mt = matCache.get(k)
    if (!mt) { mt = new THREE.MeshStandardMaterial({ color, roughness: 0.92, transparent: !solid, opacity, depthWrite: solid }); matCache.set(k, mt) }
    return mt
  }
  const base = wallMat(DEFAULT_WALL)
  const colorOf = (room: string | null) => (room ? roomStyle[room]?.wall : roomStyle.outside?.wall) ?? DEFAULT_WALL
  const ghost = { transparent: !solid, opacity, depthWrite: solid }

  const onWallPick = (w: string) => (e: ThreeEvent<PointerEvent>) => {
    const st = useStore.getState()
    if (st.mode !== 'openings' || st.openingTool !== 'add') return
    e.stopPropagation()
    const wl = [...walls].find((q) => q.id === w)!
    const A = nodes[wl.a], B = nodes[wl.b], L = Math.hypot(B[0] - A[0], B[1] - A[1])
    const s = ((e.point.x * PX_PER_M - A[0]) * (B[0] - A[0]) + (e.point.z * PX_PER_M - A[1]) * (B[1] - A[1])) / L
    st.addOpening(w, s)
  }

  return (
    <group>
      {boxes.map((b, i) => {
        const [ra, rb] = sides[b.wall] ?? [null, null]
        return (
          <mesh key={i} position={[b.cx, (b.y0 + b.y1) / 2, b.cz]} rotation={[0, -b.ang, 0]} castShadow={solid} receiveShadow={solid} material={[base, base, base, base, wallMat(colorOf(ra)), wallMat(colorOf(rb))]}
            onPointerDown={mode === 'openings' && tool === 'add' ? onWallPick(b.wall) : undefined}>
            <boxGeometry args={[b.len, b.y1 - b.y0, b.thick]} />
          </mesh>
        )
      })}
      <Openings />
      {roomShapes.map(({ r, shape }) => {
        const id = roomStyle[r.id]?.floor ?? defaultFloor(r.floor)
        return (
          <group key={r.id}>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.001, 0]} receiveShadow>
              <shapeGeometry args={[shape]} />
              <meshStandardMaterial map={floorTexture(id)} roughness={floorInfo(id).rough} side={THREE.DoubleSide} {...ghost} />
            </mesh>
            {ceiling && (
              <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, CEILING, 0]}>
                <shapeGeometry args={[shape]} />
                <meshStandardMaterial color="#fbfaf7" roughness={1} side={THREE.DoubleSide} {...ghost} />
              </mesh>
            )}
          </group>
        )
      })}
    </group>
  )
})

export function PlanOverlay({ opacity = 0.5 }: { opacity?: number }) {
  const w = flat.imgW, h = flat.imgH
  const tex = useTexture(flat.image)
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[m(w) / 2, 0.012, m(h) / 2]} renderOrder={5}>
      <planeGeometry args={[m(w), m(h)]} />
      <meshBasicMaterial map={tex} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  )
}
