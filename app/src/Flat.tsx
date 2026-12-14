import { memo, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import { rooms, CEILING, m, PX_PER_M, insetRoom, openingsOf, flat } from './plan'
import { useStore, useAllWalls } from './store'
import { floorTextures, floorInfo, defaultFloor, wallFinish, wallTextures, DEFAULT_WALL, WALL_TOP, TRIM, type WallFinish } from './materials'
import { isTouch } from './ui/uiStore'
import { Openings } from './Openings'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { wallBoxes, wallSides, type Box } from './lib/wallGeom'
import { attach, setCutawayWalls } from './lib/cutaway'

const SKIRT_H = 0.075, SKIRT_T = 0.014, SLAB = 0.24

/** One mesh per wall. Material groups: 0 ends and undersides, 1 top, 2 and 3 the two faces, with texture coordinates in metres.
 *  Skirting boards and the moulding under the ceiling run along the faces that look into a room. */
function wallGeometry(boxes: Box[], [ra, rb]: [string | null, string | null]) {
  const groups: THREE.BufferGeometry[][] = [[], [], [], []], skirt: THREE.BufferGeometry[] = [], crown: THREE.BufferGeometry[] = []
  for (const b of boxes) {
    const place = (g: THREE.BufferGeometry) => g.rotateY(-b.ang).translate(b.cx, 0, b.cz)
    const box = new THREE.BoxGeometry(b.len, b.y1 - b.y0, b.thick).translate(0, (b.y0 + b.y1) / 2, 0)
    const uv = box.attributes.uv, P = box.attributes.position, s0 = b.cx * Math.cos(b.ang) + b.cz * Math.sin(b.ang)
    for (let i = 0; i < uv.count; i++) { const end = i < 8; uv.setXY(i, end ? P.getZ(i) : s0 + P.getX(i), i < 8 || i > 15 ? P.getY(i) : P.getZ(i)) }
    place(box)
    ;[0, 0, 1, 0, 2, 3].forEach((to, face) => { // faces of a BoxGeometry: +x -x +y -y +z -z
      const g = box.clone(); g.clearGroups(); g.setIndex(Array.from(box.index!.array).slice(face * 6, face * 6 + 6)); groups[to].push(g)
    })
    if (b.y0 === 0 && b.y1 > 0.3) for (const [room, s] of [[ra, 1], [rb, -1]] as const) if (room) {
      const z = s * (b.thick / 2 + SKIRT_T / 2)
      skirt.push(place(new THREE.BoxGeometry(b.len, SKIRT_H, SKIRT_T).translate(0, SKIRT_H / 2, z)), place(new THREE.BoxGeometry(b.len, 0.01, SKIRT_T * 0.55).translate(0, SKIRT_H + 0.005, z - s * SKIRT_T * 0.22)))
    }
  }
  for (const b of boxes) if (b.y1 === CEILING) for (const [room, s] of [[ra, 1], [rb, -1]] as const) if (room) {
    const at = (w: number, h: number, y: number) => new THREE.BoxGeometry(b.len, h, w).translate(0, y, s * (b.thick / 2 + w / 2)).rotateY(-b.ang).translate(b.cx, 0, b.cz)
    crown.push(at(0.055, 0.02, CEILING - 0.01), at(0.035, 0.028, CEILING - 0.034), at(0.014, 0.03, CEILING - 0.06))
  }
  if (!boxes.length) return { wall: new THREE.BufferGeometry(), skirt: null, crown: null }
  return { wall: mergeGeometries(groups.map((g) => mergeGeometries(g)), true), skirt: skirt.length ? mergeGeometries(skirt) : null, crown: crown.length ? mergeGeometries(crown) : null }
}

/** Invisible, but casts a shadow. The ceiling casts it from its upper side: things just below it (tall closets, wall tops) would get a strip of sun otherwise. */
const SHADE = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), SHADE_TOP = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide })
const noHit = () => {}

/** `roof`: the sun simulation wants a ceiling that keeps the sun out but lets you look in (its visibility 0..1; undefined = none). */
export const Flat = memo(function Flat({ ceiling, roof, opacity = 1 }: { ceiling: boolean; roof?: number; opacity?: number }) {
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
  const boxes = useMemo(() => walls.map((w) => ({ id: w.id, parts: wallBoxes(w, nodes) })), [nodes, sig, openings])
  const roomShapes = useMemo(() => {
    const shapeOf = (p: [number, number][]) => new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(m(x), m(y))))
    return rooms.map((r) => ({ r, shape: shapeOf(insetRoom(r, nodes)), full: shapeOf(r.nodes.map((id) => nodes[id])) }))
  }, [nodes, flatId]) // eslint-disable-line react-hooks/exhaustive-deps

  // which room is on each side of every wall (so each side can have its own colour)
  const sides = useMemo(() => { setCutawayWalls(walls, nodes); return wallSides(walls, nodes) }, [nodes, walls])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const openSides = useMemo(() => new Set(walls.filter((w) => openingsOf(w, nodes).some((o) => o.rail)).map((w) => w.id)), [nodes, sig, openings])
  const wallGeo = useMemo(() => new Map(boxes.map(({ id, parts }) => [id, wallGeometry(parts, sides[id] ?? [null, null])])), [boxes, sides])
  useEffect(() => () => wallGeo.forEach((g) => { g.wall.dispose(); g.skirt?.dispose(); g.crown?.dispose() }), [wallGeo])
  // the floor inside the wall line: it shows in doorways, as a threshold
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const under = useMemo(() => walls.flatMap((w) => {
    const A = nodes[w.a], B = nodes[w.b], L = Math.hypot(B[0] - A[0], B[1] - A[1])
    if (L < 1) return []
    const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, ang = Math.atan2(uy, ux), thick = m(w.thick)
    const at = (s: number) => [m(A[0] + ux * s), m(A[1] + uy * s)]
    const [sx, sz] = at(L / 2)
    return [{ id: w.id, ang, thick, x: sx, z: sz, len: m(L) + thick, sills: openingsOf(w, nodes).filter((o) => o.sill < 0.05).map((o) => { const [x, z] = at((o.from + o.to) / 2); return { x, z, w: m(o.to - o.from), win: o.kind === 'window' } }) }]
  }), [nodes, sig, openings])

  const matCache = useMemo(() => new Map<string, THREE.MeshStandardMaterial>(), [])
  const wallMat = (color: string, rough = 0.92) => {
    const k = color + '|' + opacity + '|' + rough
    let mt = matCache.get(k)
    if (!mt) { mt = new THREE.MeshStandardMaterial({ color, roughness: rough, transparent: !solid, opacity, depthWrite: solid }); matCache.set(k, mt) }
    return mt
  }
  /** Wall side of a room (null = outside): its colour and covering. */
  const sideMat = (room: string | null) => {
    const st = roomStyle[room ?? 'outside'], fin = wallFinish(st?.finish ?? 'plaster'), id = fin.id as WallFinish, color = st?.wall ?? fin.tint
    const k = color + '|' + opacity + '|' + id
    let mt = matCache.get(k)
    if (!mt) {
      const tx = wallTextures(id)
      mt = new THREE.MeshStandardMaterial({ color, map: tx.map, bumpMap: isTouch ? null : tx.bump, bumpScale: id === 'plaster' ? 0.4 : 1.3, roughness: fin.rough, transparent: !solid, opacity, depthWrite: solid })
      matCache.set(k, mt)
    }
    return mt
  }
  const base = wallMat(DEFAULT_WALL), top = wallMat(WALL_TOP, 0.8), trim = wallMat(TRIM, 0.45), crownMat = wallMat('#fbfaf7', 0.8)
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
      {boxes.map(({ id }) => {
        const [ra, rb] = sides[id] ?? [null, null]
        const g = wallGeo.get(id)!
        const open = openSides.has(id) // the end of a wall next to an open balcony side shows: cover it like its room
        return (
          <group key={id} ref={attach(id, 'wall')}>
            <mesh geometry={g.wall} castShadow={solid} receiveShadow={solid} material={[open ? sideMat(ra ?? rb) : base, top, sideMat(ra), sideMat(rb)]}
              onPointerDown={mode === 'openings' && tool === 'add' ? onWallPick(id) : undefined} />
            {ceiling && g.crown && <mesh geometry={g.crown} material={crownMat} receiveShadow={solid} />}
            {g.skirt && <mesh geometry={g.skirt} material={trim} receiveShadow={solid} />}
          </group>
        )
      })}
      {roof !== undefined && boxes.map(({ id }) => <mesh key={'s' + id} geometry={wallGeo.get(id)!.wall} material={SHADE} castShadow raycast={noHit} />)}
      <Openings />
      {/* the concrete slab the flat stands on, and thresholds in the doorways */}
      {under.map((u) => (
        <group key={u.id}>
          <mesh position={[u.x, -SLAB / 2 - 0.001, u.z]} rotation={[0, -u.ang, 0]} receiveShadow={solid}>
            <boxGeometry args={[u.len, SLAB, u.thick]} /><meshStandardMaterial color="#c9c4bb" roughness={0.95} {...ghost} />
          </mesh>
          {/* over the wall: with the ceilings it keeps the sun out of the rooms */}
          {(ceiling || roof !== undefined) && <mesh position={[u.x, CEILING + 0.061, u.z]} rotation={[0, -u.ang, 0]} castShadow={solid} material={ceiling ? base : SHADE_TOP}{...(ceiling ? {} : { raycast: noHit })}><boxGeometry args={[u.len, 0.12, u.thick]} /></mesh>}
          {u.sills.map((s, i) => (
            <mesh key={i} position={[s.x, 0.002, s.z]} rotation={[0, -u.ang, 0]} receiveShadow={solid}>
              <boxGeometry args={[s.w, 0.012, u.thick + 0.004]} /><meshStandardMaterial color={s.win ? '#dcd8d0' : '#b08a5e'} roughness={0.5} {...ghost} />
            </mesh>
          ))}
        </group>
      ))}
      {roomShapes.map(({ r, shape, full }) => {
        const id = roomStyle[r.id]?.floor ?? defaultFloor(r.floor), tx = floorTextures(id)
        return (
          <group key={r.id}>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.001, 0]} receiveShadow>
              <shapeGeometry args={[shape]} />
              <meshStandardMaterial key={id} map={tx.map} bumpMap={tx.bump} bumpScale={1.2} roughness={floorInfo(id).rough} side={THREE.DoubleSide} {...ghost} />
            </mesh>
            {/* the same floor up to the middle of the walls: closes the gap where two rooms meet without a wall */}
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.002, 0]} receiveShadow>
              <shapeGeometry args={[full]} />
              <meshStandardMaterial key={id} map={tx.map} roughness={floorInfo(id).rough} side={THREE.DoubleSide} {...ghost} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.004, 0]}>
              <extrudeGeometry args={[shape, { depth: SLAB - 0.004, bevelEnabled: false }]} /><meshStandardMaterial color="#c9c4bb" roughness={0.95} {...ghost} />
            </mesh>
            {!ceiling && roof !== undefined && (<>
              <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, CEILING + 0.12, 0]} material={SHADE_TOP} castShadow raycast={noHit}><extrudeGeometry args={[full, { depth: 0.12, bevelEnabled: false }]} /></mesh>
              {roof > 0.005 && <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, CEILING + 0.004, 0]} raycast={noHit} renderOrder={6}><shapeGeometry args={[full]} /><meshBasicMaterial color="#ffffff" transparent opacity={roof} side={THREE.DoubleSide} depthWrite={false} /></mesh>}
            </>)}
            {ceiling && (
              <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, CEILING + 0.12, 0]} castShadow={solid}>
                <extrudeGeometry args={[full, { depth: 0.12, bevelEnabled: false }]} />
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
