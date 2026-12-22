export type FType =
  | 'sofa' | 'lSofa' | 'armchair' | 'ottoman' | 'coffeeTable' | 'diningTable' | 'roundTable' | 'chair' | 'officeChair' | 'gamingChair'
  | 'bed' | 'nightstand' | 'shower' | 'shelf' | 'tv' | 'mirror' | 'ac' | 'towelWarmer' | 'painting' | 'flowers'
  | 'bookcase' | 'dresser' | 'shoeCabinet' | 'wardrobe' | 'tvUnit' | 'kitchen' | 'kitchenIsland' | 'fridge'
  | 'bathtub' | 'wc' | 'vanity' | 'washer' | 'desk' | 'cornerDesk' | 'gamingDesk' | 'treadmill' | 'floorLamp' | 'plant' | 'rug'
  | 'sideTable' | 'consoleTable' | 'sideboard' | 'bench' | 'beanBag' | 'loungeChair' | 'piano' | 'fireplace' | 'speaker' | 'barCart'
  | 'trashBin' | 'dryer' | 'bunkBed' | 'crib' | 'dressingTable' | 'girlVanity' | 'clothesRack' | 'cubeShelf' | 'coatRack' | 'laundryBasket' | 'drawerUnit'
  | 'bathCabinet' | 'exerciseBike' | 'yogaMat' | 'toyBox' | 'petBed' | 'catTree' | 'tableLamp' | 'pendantLight' | 'wallLamp' | 'wallClock'
  | 'curtains' | 'radiator' | 'floorMirror' | 'floorVase' | 'decor' | 'fan' | 'gallery' | 'bistroSet' | 'floatingConsole' | 'boiler' | 'closetShelves' | 'closetRail' | 'closetTop' | 'wallPanel'
  | 'simCockpit' | 'projector' | 'projectorScreen' | 'wallCabinet' | 'washerDryer' | 'contourLight'

/** w / d override the catalog size (metres); the model is stretched to fit. */
export type Finish = 'matte' | 'satin' | 'gloss'

export type Furn = { id: string; type: FType; x: number; z: number; rot: number; color?: string; w?: number; d?: number; y?: number /* height of the underside above the floor (wall-mounted items) */; h?: number; style?: string; finish?: Finish; group?: string /* id of the item this one belongs to (chairs -> table / desk, nightstand -> bed, coffee table -> sofa): they move, rotate and get removed together */; low?: boolean /* kitchen without upper cabinets (stands under a window) */ }

export const CATALOG: Record<FType, { label: string; w: number; d: number; h: number; color: string; wallMounted?: boolean /* height adjustable: hangs on a wall / ceiling or stands on a table */; mountAt?: number /* default height of the underside (m) */ }> = {
  sofa: { label: 'Sofa', w: 2.2, d: 0.95, h: 0.85, color: '#8d8f93' },
  lSofa: { label: 'L-shape sofa', w: 2.5, d: 1.7, h: 0.85, color: '#7e838b' },
  armchair: { label: 'Armchair', w: 0.85, d: 0.85, h: 0.85, color: '#b08a5a' },
  ottoman: { label: 'Ottoman / pouf', w: 0.7, d: 0.7, h: 0.42, color: '#9c8c7c' },
  coffeeTable: { label: 'Coffee table', w: 1.0, d: 0.6, h: 0.4, color: '#6b4a2f' },
  diningTable: { label: 'Dining table', w: 1.4, d: 0.8, h: 0.75, color: '#8a6a45' },
  roundTable: { label: 'Round dining table', w: 1.0, d: 1.0, h: 0.75, color: '#8a6a45' },
  chair: { label: 'Chair', w: 0.45, d: 0.5, h: 0.9, color: '#d8d2c6' },
  officeChair: { label: 'Office chair', w: 0.62, d: 0.62, h: 1.12, color: '#2f3540' },
  gamingChair: { label: 'Gaming chair', w: 0.66, d: 0.68, h: 1.3, color: '#c1272d' }, // colour = accent (stripes, headrest)
  bed: { label: 'Bed 160×200', w: 1.6, d: 2.0, h: 1.0, color: '#e9e5de' },
  nightstand: { label: 'Nightstand', w: 0.45, d: 0.4, h: 0.5, color: '#8a6a45' },
  shelf: { label: 'Wall shelf', w: 1.2, d: 0.25, h: 0.3, color: '#7a5a3a', wallMounted: true },
  tv: { label: 'Wall TV', w: 1.2, d: 0.06, h: 0.7, color: '#101012', wallMounted: true },
  mirror: { label: 'Wall mirror', w: 0.7, d: 0.05, h: 1.4, color: '#d8e4ea', wallMounted: true },
  ac: { label: 'Air conditioner', w: 0.9, d: 0.22, h: 0.3, color: '#f2f3f5', wallMounted: true },
  towelWarmer: { label: 'Electric towel warmer', w: 0.5, d: 0.1, h: 0.9, color: '#2b2d32', wallMounted: true },
  boiler: { label: 'Water heater (boiler)', w: 0.433, d: 0.451, h: 0.859, color: '#f4f5f6', wallMounted: true, mountAt: 1.35 }, // Atlantic 80 L, upright; hot water of the whole flat comes from it (lib/nets.ts)
  bookcase: { label: 'Bookcase / tall cabinet', w: 0.8, d: 0.3, h: 2.0, color: '#c9b79c' },
  dresser: { label: 'Chest of drawers', w: 1.0, d: 0.45, h: 0.85, color: '#d8d2c6' },
  shoeCabinet: { label: 'Shoe cabinet', w: 0.9, d: 0.3, h: 1.2, color: '#e6e2da' },
  wardrobe: { label: 'Wardrobe', w: 3.0, d: 0.6, h: 2.4, color: '#e6e2da' },
  tvUnit: { label: 'TV unit', w: 1.8, d: 0.4, h: 1.3, color: '#3a3532' }, // h includes the screen
  kitchen: { label: 'Kitchen', w: 2.9, d: 0.6, h: 2.1, color: '#e8e8e4' },
  kitchenIsland: { label: 'Kitchen island / bar', w: 1.6, d: 0.85, h: 0.92, color: '#e4e2dc' },
  fridge: { label: 'Fridge', w: 0.6, d: 0.65, h: 1.85, color: '#cfd3d6' },
  bathtub: { label: 'Bathtub', w: 1.7, d: 0.75, h: 0.55, color: '#f6f6f4' },
  shower: { label: 'Shower', w: 0.9, d: 0.9, h: 2.0, color: '#dfe9ee' },
  wc: { label: 'WC', w: 0.4, d: 0.7, h: 0.8, color: '#f6f6f4' },
  vanity: { label: 'Vanity + sink', w: 0.8, d: 0.5, h: 0.85, color: '#d9d3c8' },
  washer: { label: 'Washer', w: 0.6, d: 0.6, h: 0.85, color: '#eceff1' },
  desk: { label: 'Working desk (PC + 2 monitors)', w: 1.4, d: 0.65, h: 1.15, color: '#c9b79c' },
  cornerDesk: { label: 'L-shape corner desk', w: 1.6, d: 1.4, h: 0.75, color: '#b89f80' },
  gamingDesk: { label: 'Work desk (2 monitors 27″, PC below)', w: 1.6, d: 0.75, h: 1.2, color: '#b08a5e' }, // the id is older than the look: saved flats use it
  treadmill: { label: 'UREVO Foldi 3S', w: 0.65, d: 1.31, h: 1.2, color: '#23252a' },
  floorLamp: { label: 'Floor lamp', w: 0.4, d: 0.4, h: 1.7, color: '#f0e2c8' },
  plant: { label: 'Potted plant', w: 0.45, d: 0.45, h: 1.35, color: '#4c7c48' },
  rug: { label: 'Rug / carpet', w: 2.0, d: 1.4, h: 0.02, color: '#cfc7ba' },
  painting: { label: 'Painting (wall)', w: 0.7, d: 0.04, h: 0.5, color: '#2b2b2d', wallMounted: true }, // colour = frame
  flowers: { label: 'Flowers in a vase', w: 0.22, d: 0.22, h: 0.55, color: '#e7eef0', wallMounted: true }, // colour = vase; stands on a table / shelf (lift_y) or the floor
  sideTable: { label: 'Side table', w: 0.5, d: 0.5, h: 0.55, color: '#8a6a45' },
  consoleTable: { label: 'Console table', w: 1.1, d: 0.35, h: 0.8, color: '#6b4a2f' },
  sideboard: { label: 'Sideboard / buffet', w: 1.6, d: 0.45, h: 0.8, color: '#c9b79c' },
  bench: { label: 'Bench', w: 1.2, d: 0.4, h: 0.45, color: '#8a6a45' },
  beanBag: { label: 'Bean bag', w: 0.8, d: 0.8, h: 0.75, color: '#5f7d8c' },
  loungeChair: { label: 'Lounge chair', w: 0.8, d: 0.85, h: 0.85, color: '#c7b9a3' },
  piano: { label: 'Piano', w: 1.5, d: 0.6, h: 1.25, color: '#141416' },
  fireplace: { label: 'Fireplace', w: 1.2, d: 0.4, h: 1.1, color: '#ece8e1' },
  speaker: { label: 'Floor speaker', w: 0.25, d: 0.3, h: 1.0, color: '#1c1d20' },
  barCart: { label: 'Bar cart', w: 0.75, d: 0.45, h: 0.85, color: '#c9a24a' }, // colour = frame
  trashBin: { label: 'Waste bin', w: 0.35, d: 0.35, h: 0.65, color: '#c8ccd0' },
  dryer: { label: 'Tumble dryer', w: 0.6, d: 0.6, h: 0.85, color: '#eceff1' },
  bunkBed: { label: 'Bunk bed 90×200', w: 0.97, d: 2.07, h: 1.6, color: '#e6e2da' },
  crib: { label: 'Baby cot', w: 0.66, d: 1.26, h: 0.9, color: '#f2efe9' },
  dressingTable: { label: 'Dressing table + mirror', w: 1.0, d: 0.45, h: 1.4, color: '#e6e2da' },
  girlVanity: { label: 'Girl\'s dressing table + stool', w: 0.9, d: 0.8, h: 1.35, color: '#f2c4d0' },
  clothesRack: { label: 'Clothes rail', w: 1.2, d: 0.45, h: 1.6, color: '#2b2b2e' },
  cubeShelf: { label: 'Cube shelf', w: 0.77, d: 0.39, h: 1.47, color: '#f1efea' },
  closetShelves: { label: 'Closet shelving', w: 1.0, d: 0.45, h: 2.68, color: '#d9c7a8' },
  closetRail: { label: 'Closet section with coat rail', w: 1.0, d: 0.55, h: 2.68, color: '#d9c7a8' },
  closetTop: { label: 'Closet top row (over a door)', w: 1.0, d: 0.4, h: 0.56, color: '#d9c7a8', wallMounted: true, mountAt: 2.12 },
  coatRack: { label: 'Coat stand', w: 0.45, d: 0.45, h: 1.8, color: '#6b4a2f' },
  laundryBasket: { label: 'Laundry basket', w: 0.4, d: 0.35, h: 0.55, color: '#d9cbb0' },
  drawerUnit: { label: 'Drawer unit', w: 0.42, d: 0.55, h: 0.6, color: '#e6e6e4' },
  bathCabinet: { label: 'Mirror cabinet', w: 0.6, d: 0.15, h: 0.7, color: '#f2f2f0', wallMounted: true, mountAt: 1.2 },
  exerciseBike: { label: 'Exercise bike', w: 0.55, d: 1.1, h: 1.3, color: '#2b2d32' },
  yogaMat: { label: 'Yoga mat', w: 0.61, d: 1.83, h: 0.15, color: '#6e9e8a' },
  toyBox: { label: 'Toy storage', w: 0.9, d: 0.4, h: 0.6, color: '#f2efe9' },
  petBed: { label: 'Pet bed', w: 0.7, d: 0.55, h: 0.2, color: '#a8896c' },
  catTree: { label: 'Cat tree', w: 0.5, d: 0.5, h: 1.4, color: '#d6c7ad' },
  tableLamp: { label: 'Table lamp', w: 0.3, d: 0.3, h: 0.5, color: '#f0e2c8', wallMounted: true }, // stands on a table: lift it to the table top
  pendantLight: { label: 'Ceiling lamp', w: 0.45, d: 0.45, h: 0.6, color: '#2b2b2d', wallMounted: true, mountAt: 2.0 },
  wallLamp: { label: 'Wall lamp', w: 0.15, d: 0.2, h: 0.3, color: '#2b2b2d', wallMounted: true, mountAt: 1.6 },
  wallClock: { label: 'Wall clock', w: 0.35, d: 0.05, h: 0.35, color: '#2b2b2d', wallMounted: true, mountAt: 1.8 },
  curtains: { label: 'Curtains', w: 1.6, d: 0.12, h: 2.5, color: '#d9d2c3', wallMounted: true, mountAt: 0.02 },
  radiator: { label: 'Radiator', w: 0.8, d: 0.1, h: 0.6, color: '#f2f3f5', wallMounted: true, mountAt: 0.15 },
  floorMirror: { label: 'Floor mirror', w: 0.6, d: 0.4, h: 1.7, color: '#c9a24a' }, // colour = frame
  floorVase: { label: 'Floor vase', w: 0.3, d: 0.3, h: 0.9, color: '#c9b79c' },
  decor: { label: 'Decor (books, candles, bowl)', w: 0.4, d: 0.2, h: 0.25, color: '#c9b79c', wallMounted: true }, // stands on a shelf / table
  fan: { label: 'Fan / air purifier', w: 0.4, d: 0.4, h: 1.2, color: '#f2f3f5' },
  wallPanel: { label: 'Wall panel (wood slats)', w: 2.0, d: 0.03, h: 2.62, color: '#a08674', wallMounted: true, mountAt: 0.02 }, // a TV or console hangs in front of it
  gallery: { label: 'Gallery wall (frames)', w: 1.2, d: 0.03, h: 0.8, color: '#2b2b2d', wallMounted: true, mountAt: 1.1 }, // colour = frames
  bistroSet: { label: 'Bistro set (table + 2 chairs)', w: 1.4, d: 0.6, h: 0.85, color: '#3b4a42' },
  floatingConsole: { label: 'Floating TV console (wall drawers)', w: 1.6, d: 0.35, h: 0.3, color: '#e6e2da', wallMounted: true, mountAt: 0.35 }, // hangs under a wall TV
  simCockpit: { label: 'GamePro RS100 Black', w: 0.75, d: 1.36, h: 1.08, color: '#262930' }, // 55×136×108 cm cockpit + 20 cm right-side shifter mount
  projector: { label: 'Projector', w: 0.34, d: 0.28, h: 0.26, color: '#f2f3f5', wallMounted: true, mountAt: 2.44 },
  projectorScreen: { label: 'Projector screen', w: 2.2, d: 0.1, h: 1.4, color: '#f2f3f5', wallMounted: true, mountAt: 1.3 },
  wallCabinet: { label: 'Ceiling cabinet (wall-hung)', w: 1.2, d: 0.38, h: 0.48, color: '#e6e2da', wallMounted: true, mountAt: 2.22 }, // flush under 270 cm ceiling
  washerDryer: { label: 'Washer + dryer (stacked)', w: 0.6, d: 0.6, h: 1.76, color: '#eceff1' }, // washer 85 cm + stacking kit 6 cm + dryer 85 cm
  contourLight: { label: 'Contour LED light', w: 2.0, d: 0.04, h: 0.04, color: '#ffe4b5', wallMounted: true, mountAt: 2.66 }, // ceiling or wall LED profile; colour = light tint
}

export const isWallMounted = (t: FType) => !!CATALOG[t].wallMounted

export const sizeOf = (q: Furn) => {
  const c = CATALOG[q.type]
  return { w: q.w ?? c.w, d: q.d ?? c.d, h: q.h ?? c.h }
}

/** Local XZ footprint boxes for collision, overflow, and outlines (2 boxes for L-shaped items, 1 box for rectangular items). */
export function partBoxes(q: Furn): { lx: number; lz: number; w: number; d: number }[] {
  const { w, d } = sizeOf(q)
  if (q.type === 'lSofa') {
    const sgn = q.style === 'left' ? -1 : 1
    return [
      { lx: 0, lz: (-0.38 / 1.7) * d, w, d: (0.94 / 1.7) * d },
      { lx: sgn * (0.78 / 2.5) * w, lz: (0.45 / 1.7) * d, w: (0.94 / 2.5) * w, d: (0.8 / 1.7) * d },
    ]
  }
  if (q.type === 'cornerDesk') {
    const sgn = q.style === 'left' ? -1 : 1
    return [
      { lx: 0, lz: (-0.375 / 1.4) * d, w, d: (0.65 / 1.4) * d },
      { lx: sgn * (0.5 / 1.6) * w, lz: (0.325 / 1.4) * d, w: (0.6 / 1.6) * w, d: (0.75 / 1.4) * d },
    ]
  }
  if (q.type === 'simCockpit') {
    return [
      { lx: (0.1 / 0.75) * w, lz: 0, w: (0.55 / 0.75) * w, d },
      { lx: (-0.275 / 0.75) * w, lz: (-0.02 / 1.36) * d, w: (0.2 / 0.75) * w, d: (0.34 / 1.36) * d },
    ]
  }
  return [{ lx: 0, lz: 0, w, d }]
}

/** Cabinet grid of a kitchen of width w: which unit has the sink and which the hob. */
export function kitchenPlan(w: number) {
  const n = Math.max(2, Math.round(w / 0.6)), dw = w / n, at = (i: number) => -w / 2 + dw * (i + 0.5)
  const col = (x: number) => Math.max(0, Math.min(n - 1, Math.floor((x + w / 2) / dw)))
  const iSink = col(-w * 0.2), iHob = Math.max(iSink + 1, col(w * 0.28)), xs = at(iSink), xh = at(Math.min(n - 1, iHob))
  return { n, dw, at, iSink, iHob: Math.min(n - 1, iHob), xs, xh }
}

export type Preset = { label: string; w: number; d: number; h?: number }
const P = (label: string, w: number, d: number, h?: number): Preset => ({ label, w, d, h })
/** Named size variants per item type (metres). */
export const PRESETS: Partial<Record<FType, Preset[]>> = {
  sofa: [P('2-seater', 1.6, 0.9), P('3-seater', 2.2, 0.95), P('Large 3-seater', 2.6, 1.0)],
  lSofa: [P('Compact', 2.2, 1.5), P('Standard', 2.5, 1.7), P('Large', 2.9, 1.9)],
  armchair: [P('Compact', 0.75, 0.8), P('Standard', 0.85, 0.85), P('Large', 1.0, 0.95)],
  ottoman: [P('Small', 0.5, 0.5), P('Standard', 0.7, 0.7), P('Bench', 1.1, 0.45)],
  coffeeTable: [P('Small', 0.8, 0.5), P('Standard', 1.0, 0.6), P('Large', 1.2, 0.7)],
  diningTable: [P('2 persons', 0.8, 0.8), P('4 persons', 1.2, 0.75), P('6 persons', 1.6, 0.9), P('8 persons', 2.0, 0.95)],
  roundTable: [P('2 persons Ø80', 0.8, 0.8), P('4 persons Ø100', 1.0, 1.0), P('5 persons Ø120', 1.2, 1.2), P('6 persons Ø140', 1.4, 1.4)],
  gamingChair: [P('Compact', 0.6, 0.62, 1.22), P('Standard', 0.66, 0.68, 1.3), P('XL', 0.74, 0.72, 1.38)],
  bed: [P('Single 90×200', 0.9, 2.0), P('Double 140×200', 1.4, 2.0), P('Queen 160×200', 1.6, 2.0), P('King 180×200', 1.8, 2.0)],
  nightstand: [P('Slim', 0.35, 0.35), P('Standard', 0.45, 0.4), P('Wide', 0.6, 0.45)],
  wardrobe: [P('90 cm', 0.9, 0.6), P('120 cm', 1.2, 0.6), P('180 cm', 1.8, 0.6), P('240 cm', 2.4, 0.6), P('300 cm', 3.0, 0.6), P('Shallow 180', 1.8, 0.45)],
  tvUnit: [P('120 cm', 1.2, 0.4), P('150 cm', 1.5, 0.4), P('180 cm', 1.8, 0.4), P('220 cm', 2.2, 0.45)],
  kitchen: [P('180 cm', 1.8, 0.6), P('240 cm', 2.4, 0.6), P('290 cm', 2.9, 0.6), P('340 cm', 3.4, 0.6)],
  kitchenIsland: [P('Compact', 1.2, 0.75), P('Standard', 1.6, 0.85), P('Large', 2.0, 0.9)],
  fridge: [P('Compact', 0.55, 0.6, 1.45), P('Standard', 0.6, 0.65, 1.85), P('Large', 0.9, 0.7, 1.9)],
  bathtub: [P('150 cm', 1.5, 0.7), P('160 cm', 1.6, 0.75), P('170 cm', 1.7, 0.75), P('180 cm', 1.8, 0.8)],
  shower: [P('80×80', 0.8, 0.8), P('90×90', 0.9, 0.9), P('100×80', 1.0, 0.8), P('100×100', 1.0, 1.0), P('120×80', 1.2, 0.8), P('120×90', 1.2, 0.9), P('140×90', 1.4, 0.9)],
  wc: [P('Compact', 0.36, 0.6), P('Standard', 0.4, 0.7)],
  vanity: [P('50 cm', 0.5, 0.5), P('60 cm', 0.6, 0.5), P('80 cm', 0.8, 0.5), P('100 cm', 1.0, 0.5), P('140 cm', 1.4, 0.5), P('180 cm', 1.8, 0.5)],
  washer: [P('Slim', 0.6, 0.45), P('Standard', 0.6, 0.6)],
  desk: [P('120 cm', 1.2, 0.6, 1.15), P('140 cm', 1.4, 0.65, 1.15), P('160 cm', 1.6, 0.75, 1.15)],
  cornerDesk: [P('Compact', 1.4, 1.2), P('Standard', 1.6, 1.4), P('Large', 1.8, 1.5)],
  painting: [P('Small 40×30', 0.4, 0.04, 0.3), P('Medium 70×50', 0.7, 0.04, 0.5), P('Large 100×70', 1.0, 0.04, 0.7), P('Wide 120×60', 1.2, 0.04, 0.6)],
  gamingDesk: [P('120 cm (1 monitor)', 1.2, 0.7), P('140 cm', 1.4, 0.75), P('160 cm', 1.6, 0.75), P('180 cm', 1.8, 0.8)],
  treadmill: [P('Unfolded (65×131×120)', 0.65, 1.31, 1.2), P('Folded (65×131×17)', 0.65, 1.31, 0.17)],
  tv: [P('32″', 0.75, 0.06, 0.45), P('43″', 0.95, 0.06, 0.56), P('55″', 1.25, 0.06, 0.72), P('65″', 1.45, 0.06, 0.84)],
  mirror: [P('Bathroom 60×90', 0.6, 0.05, 0.9), P('Full length 70×140', 0.7, 0.05, 1.4), P('Wide 100×80', 1.0, 0.05, 0.8)],
  ac: [P('Standard 90 cm', 0.9, 0.22, 0.3), P('Wide 110 cm', 1.1, 0.24, 0.32)],
  towelWarmer: [P('Compact 40×70', 0.4, 0.1, 0.7), P('Standard 50×90', 0.5, 0.1, 0.9), P('Tall 50×120', 0.5, 0.1, 1.2)],
  boiler: [P('50 L', 0.433, 0.451, 0.576), P('80 L', 0.433, 0.451, 0.859), P('100 L', 0.433, 0.451, 1.02)],
  bookcase: [P('40 cm', 0.4, 0.3), P('60 cm', 0.6, 0.3), P('80 cm', 0.8, 0.3), P('120 cm', 1.2, 0.35)],
  dresser: [P('80 cm', 0.8, 0.4), P('100 cm', 1.0, 0.45), P('120 cm', 1.2, 0.45)],
  shoeCabinet: [P('70 cm', 0.7, 0.3), P('90 cm', 0.9, 0.3), P('120 cm', 1.2, 0.35)],
  shelf: [P('60 cm', 0.6, 0.25), P('90 cm', 0.9, 0.25), P('120 cm', 1.2, 0.25), P('160 cm', 1.6, 0.25)],
  plant: [P('Small', 0.3, 0.3, 0.65), P('Medium', 0.45, 0.45, 1.35), P('Tall', 0.55, 0.55, 1.85)],
  sideTable: [P('Small Ø40', 0.4, 0.4, 0.5), P('Standard', 0.5, 0.5, 0.55), P('Large', 0.6, 0.6, 0.6)],
  consoleTable: [P('90 cm', 0.9, 0.3), P('110 cm', 1.1, 0.35), P('140 cm', 1.4, 0.38)],
  sideboard: [P('120 cm', 1.2, 0.45), P('160 cm', 1.6, 0.45), P('200 cm', 2.0, 0.48)],
  bench: [P('80 cm', 0.8, 0.38), P('120 cm', 1.2, 0.4), P('160 cm', 1.6, 0.42)],
  beanBag: [P('Kids', 0.6, 0.6, 0.55), P('Standard', 0.8, 0.8, 0.75), P('XL', 1.1, 1.0, 0.85)],
  piano: [P('Upright', 1.5, 0.6, 1.25), P('Compact', 1.4, 0.5, 1.1)],
  fireplace: [P('100 cm', 1.0, 0.35), P('120 cm', 1.2, 0.4), P('150 cm', 1.5, 0.42)],
  speaker: [P('Compact', 0.2, 0.25, 0.85), P('Standard', 0.25, 0.3, 1.0), P('Large', 0.3, 0.38, 1.15)],
  trashBin: [P('20 L', 0.28, 0.28, 0.5), P('30 L', 0.35, 0.35, 0.65), P('50 L', 0.4, 0.4, 0.75)],
  dryer: [P('Slim', 0.6, 0.5), P('Standard', 0.6, 0.6)],
  bunkBed: [P('80×190', 0.87, 1.97), P('90×200', 0.97, 2.07)],
  crib: [P('60×120', 0.66, 1.26), P('70×140', 0.76, 1.46)],
  girlVanity: [P('70 cm', 0.7, 0.75), P('90 cm', 0.9, 0.8), P('110 cm', 1.1, 0.8)],
  dressingTable: [P('80 cm', 0.8, 0.4), P('100 cm', 1.0, 0.45), P('120 cm', 1.2, 0.45)],
  closetShelves: [P('40 cm', 0.4, 0.45), P('60 cm', 0.6, 0.45), P('100 cm', 1.0, 0.45), P('120 cm', 1.2, 0.45), P('Shallow 100', 1.0, 0.35)],
  closetTop: [P('60 cm', 0.6, 0.4), P('100 cm', 1.0, 0.4), P('120 cm', 1.2, 0.4)],
  closetRail: [P('60 cm', 0.6, 0.55), P('100 cm', 1.0, 0.55), P('120 cm', 1.2, 0.55)],
  clothesRack: [P('80 cm', 0.8, 0.45), P('120 cm', 1.2, 0.45), P('160 cm', 1.6, 0.45)],
  cubeShelf: [P('1×4', 0.42, 0.39, 1.47), P('2×2', 0.77, 0.39, 0.77), P('2×4', 0.77, 0.39, 1.47), P('4×2', 1.47, 0.39, 0.77), P('4×4', 1.47, 0.39, 1.47), P('5×5', 1.82, 0.39, 1.82)],
  drawerUnit: [P('Narrow', 0.35, 0.5), P('Standard', 0.42, 0.55)],
  bathCabinet: [P('50 cm', 0.5, 0.14, 0.65), P('60 cm', 0.6, 0.15, 0.7), P('80 cm', 0.8, 0.15, 0.7), P('100 cm', 1.0, 0.15, 0.7)],
  toyBox: [P('60 cm', 0.6, 0.4), P('90 cm', 0.9, 0.4), P('120 cm', 1.2, 0.42)],
  petBed: [P('Cat / small dog', 0.5, 0.4, 0.16), P('Medium dog', 0.7, 0.55, 0.2), P('Large dog', 1.0, 0.75, 0.25)],
  catTree: [P('Small', 0.4, 0.4, 0.9), P('Standard', 0.5, 0.5, 1.4), P('Tall', 0.6, 0.55, 1.8)],
  pendantLight: [P('Small', 0.3, 0.3, 0.5), P('Standard', 0.45, 0.45, 0.6), P('Large', 0.6, 0.6, 0.7)],
  wallClock: [P('Ø25', 0.25, 0.04, 0.25), P('Ø35', 0.35, 0.05, 0.35), P('Ø50', 0.5, 0.05, 0.5)],
  curtains: [P('120 cm window', 1.2, 0.12, 2.5), P('160 cm window', 1.6, 0.12, 2.5), P('220 cm window', 2.2, 0.12, 2.5), P('300 cm (balcony)', 3.0, 0.12, 2.6)],
  radiator: [P('60 cm', 0.6, 0.1, 0.6), P('80 cm', 0.8, 0.1, 0.6), P('120 cm', 1.2, 0.1, 0.6), P('Tall 50×180', 0.5, 0.1, 1.8)],
  floorMirror: [P('Slim 40×160', 0.4, 0.35, 1.6), P('Standard 60×170', 0.6, 0.4, 1.7), P('Wide 80×180', 0.8, 0.45, 1.8)],
  floorVase: [P('Small', 0.22, 0.22, 0.6), P('Standard', 0.3, 0.3, 0.9), P('Tall', 0.35, 0.35, 1.3)],
  floatingConsole: [P('120 cm', 1.2, 0.35, 0.3), P('160 cm', 1.6, 0.35, 0.3), P('200 cm', 2.0, 0.38, 0.3), P('240 cm', 2.4, 0.4, 0.32), P('Tall 160×40', 1.6, 0.35, 0.4)],
  wallPanel: [P('60 cm', 0.6, 0.03), P('120 cm', 1.2, 0.03), P('200 cm', 2.0, 0.03), P('280 cm', 2.8, 0.03)],
  gallery: [P('Small 80×60', 0.8, 0.03, 0.6), P('Medium 120×80', 1.2, 0.03, 0.8), P('Large 160×100', 1.6, 0.03, 1.0)],
  rug: [P('Small 140×100', 1.4, 1.0), P('Medium 200×140', 2.0, 1.4), P('Large 260×180', 2.6, 1.8), P('Runner 220×80', 2.2, 0.8)],
  simCockpit: [P('GamePro RS100 + shifter (75×136)', 0.75, 1.36, 1.08), P('Extended (75×155)', 0.75, 1.55, 1.08), P('Triple screen (125×150)', 1.25, 1.5, 1.22)],
  projector: [P('Compact (30×24)', 0.3, 0.24, 0.24), P('Home cinema (34×28)', 0.34, 0.28, 0.26), P('4K Laser (42×34)', 0.42, 0.34, 0.28)],
  projectorScreen: [P('80″ (180×115)', 1.8, 0.1, 1.15), P('100″ (220×140)', 2.2, 0.1, 1.4), P('120″ (265×165)', 2.65, 0.1, 1.65), P('135″ (300×185)', 3.0, 0.1, 1.85)],
  wallCabinet: [P('60 cm', 0.6, 0.35, 0.45), P('90 cm', 0.9, 0.38, 0.48), P('120 cm', 1.2, 0.38, 0.48), P('160 cm', 1.6, 0.38, 0.48), P('200 cm', 2.0, 0.4, 0.5), P('240 cm', 2.4, 0.4, 0.5), P('Tall 120×70', 1.2, 0.38, 0.7)],
  washerDryer: [P('Slim (60×50)', 0.6, 0.5, 1.76), P('Standard (60×60)', 0.6, 0.6, 1.76), P('Deep (60×65)', 0.6, 0.65, 1.76)],
  contourLight: [P('Line 100 cm', 1.0, 0.04, 0.04), P('Line 200 cm', 2.0, 0.04, 0.04), P('Line 300 cm', 3.0, 0.04, 0.04), P('Vertical 240 cm', 0.04, 0.04, 2.4), P('Ceiling frame 200×150', 2.0, 1.5, 0.04), P('Ceiling frame 300×240', 3.0, 2.4, 0.04), P('Wall frame 200×120', 2.0, 0.04, 1.2)],
}

/** Model style variants (first entry = default). */
export const STYLES: Partial<Record<FType, { id: string; label: string }[]>> = {
  sofa: [{ id: 'classic', label: 'Classic (arms)' }, { id: 'modern', label: 'Modern (slim, legs)' }],
  officeChair: [{ id: 'standard', label: 'Standard' }, { id: 'ergo', label: 'Ergonomic (mesh, headrest)' }],
  lSofa: [{ id: 'right', label: 'Chaise on right' }, { id: 'left', label: 'Chaise on left' }],
  ottoman: [{ id: 'square', label: 'Square' }, { id: 'round', label: 'Round' }],
  coffeeTable: [{ id: 'rect', label: 'Rectangular' }, { id: 'round', label: 'Round' }],
  diningTable: [{ id: 'rect', label: 'Rectangular' }, { id: 'round', label: 'Round / oval' }],
  roundTable: [{ id: 'tulip', label: 'Tulip base' }, { id: 'legs', label: 'Four legs' }, { id: 'tripod', label: 'Tripod' }, { id: 'cross', label: 'Cross base' }],
  chair: [{ id: 'standard', label: 'Chair' }, { id: 'stool', label: 'Bar stool' }],
  bed: [{ id: 'soft', label: 'Upholstered headboard' }, { id: 'wood', label: 'Wooden headboard' }, { id: 'platform', label: 'Low platform' }],
  bookcase: [{ id: 'closed', label: 'Closed back (against a wall)' }, { id: 'open', label: 'Open on all sides (freestanding rack)' }],
  wc: [{ id: 'floor', label: 'Floor-standing' }, { id: 'wall', label: 'Wall-hung (hidden cistern)' }],
  shower: [
    { id: 'cornerSlide', label: 'Corner · Sliding door (front)' },
    { id: 'cornerDouble', label: 'Corner · Corner entry (2 sliding)' },
    { id: 'cornerHinge', label: 'Corner · Hinged door (front)' },
    { id: 'cornerHingeSide', label: 'Corner · Hinged door (side)' },
    { id: 'cornerFold', label: 'Corner · Bi-fold door (folding)' },
    { id: 'pentagon', label: 'Pentagonal corner · Hinged door' },
    { id: 'quadrant', label: 'Curved quadrant · Sliding doors' },
    { id: 'walkIn', label: 'Walk-in · Open glass screen' },
    { id: 'nicheSlide', label: 'Niche (3 walls) · Sliding door' },
    { id: 'nicheHinge', label: 'Niche (3 walls) · Hinged door' },
    { id: 'nicheFold', label: 'Niche (3 walls) · Bi-fold door' },
  ],
  vanity: [{ id: 'drawers', label: 'Drawers' }, { id: 'shelves', label: 'Wooden table, open shelves' }],
  wardrobe: [{ id: 'hinged', label: 'Hinged doors' }, { id: 'sliding', label: 'Sliding doors' }],
  desk: [{ id: 'workstation', label: 'PC + 2 monitors' }, { id: 'plain', label: 'Empty desk' }],
  cornerDesk: [{ id: 'right', label: 'Return on right' }, { id: 'left', label: 'Return on left' }],
  treadmill: [{ id: 'unfolded', label: 'Unfolded (handrail up)' }, { id: 'folded', label: 'Folded flat' }],
  floorLamp: [{ id: 'classic', label: 'Standing shade' }, { id: 'arc', label: 'Arc lamp' }],
  mirror: [{ id: 'rect', label: 'Rectangular' }, { id: 'round', label: 'Round' }],
  towelWarmer: [{ id: 'ladder', label: 'Ladder (8 bars)' }, { id: 'minimal', label: 'Minimal (4 bars)' }],
  rug: [{ id: 'rect', label: 'Rectangular' }, { id: 'round', label: 'Round' }],
  sideTable: [{ id: 'round', label: 'Round' }, { id: 'square', label: 'Square with shelf' }, { id: 'c', label: 'C-shape (slides under sofa)' }],
  consoleTable: [{ id: 'wood', label: 'Wood with shelf' }, { id: 'metal', label: 'Metal frame + glass shelf' }],
  sideboard: [{ id: 'doors', label: 'Doors' }, { id: 'drawers', label: 'Drawers' }, { id: 'mid', label: 'Mid-century (legs, slats)' }],
  bench: [{ id: 'wood', label: 'Wooden' }, { id: 'soft', label: 'Upholstered' }, { id: 'storage', label: 'Shoe storage + cushion' }],
  beanBag: [{ id: 'classic', label: 'Classic' }, { id: 'lounger', label: 'Lounger (with back)' }],
  loungeChair: [{ id: 'scandi', label: 'Scandinavian (wood frame)' }, { id: 'recliner', label: 'Recliner' }, { id: 'slat', label: 'Balcony (black slatted frame)' }],
  piano: [{ id: 'upright', label: 'Upright piano' }, { id: 'digital', label: 'Digital piano' }],
  fireplace: [{ id: 'mantel', label: 'With mantel' }, { id: 'stove', label: 'Wood stove' }],
  speaker: [{ id: 'tower', label: 'Tower' }, { id: 'stand', label: 'Bookshelf speaker on stand' }],
  trashBin: [{ id: 'pedal', label: 'Pedal bin' }, { id: 'sort', label: 'Recycling (2 sections)' }],
  bunkBed: [{ id: 'wood', label: 'Wood' }, { id: 'metal', label: 'Metal' }],
  crib: [{ id: 'classic', label: 'Classic' }, { id: 'oval', label: 'Oval' }],
  girlVanity: [{ id: 'heart', label: 'Heart mirror' }, { id: 'round', label: 'Round mirror' }],
  dressingTable: [{ id: 'mirror', label: 'Mirror' }, { id: 'hollywood', label: 'Hollywood (bulbs)' }],
  clothesRack: [{ id: 'rail', label: 'Rail with clothes' }, { id: 'shelf', label: 'Rail + top shelf' }],
  cubeShelf: [{ id: 'open', label: 'Open' }, { id: 'boxes', label: 'With fabric boxes' }],
  closetShelves: [{ id: 'shelves', label: 'Shelves' }, { id: 'drawers', label: 'Shelves + drawers' }, { id: 'shoes', label: 'Shoe shelves below' }],
  closetRail: [{ id: 'long', label: 'Long: coats' }, { id: 'double', label: 'Two rails: jackets' }],
  coatRack: [{ id: 'tree', label: 'Coat tree' }, { id: 'hall', label: 'Hall stand (hooks + shoes)' }],
  laundryBasket: [{ id: 'wicker', label: 'Wicker basket' }, { id: 'hamper', label: 'Hamper with lid' }],
  drawerUnit: [{ id: 'mobile', label: 'Mobile (castors)' }, { id: 'open', label: 'Drawer + open shelf' }],
  bathCabinet: [{ id: 'doors', label: 'Two mirror doors' }, { id: 'shelf', label: 'Mirror + open shelves' }],
  exerciseBike: [{ id: 'upright', label: 'Upright bike' }, { id: 'spin', label: 'Spin bike' }],
  yogaMat: [{ id: 'flat', label: 'Mat + blocks' }, { id: 'rolled', label: 'Rolled up' }],
  toyBox: [{ id: 'bins', label: 'Shelf with bins' }, { id: 'chest', label: 'Toy chest' }],
  petBed: [{ id: 'round', label: 'Round' }, { id: 'rect', label: 'Rectangular bolster' }],
  tableLamp: [{ id: 'drum', label: 'Drum shade' }, { id: 'dome', label: 'Mushroom' }, { id: 'globe', label: 'Opal globe' }],
  pendantLight: [{ id: 'dome', label: 'Dome' }, { id: 'globe', label: 'Globe' }, { id: 'cluster', label: 'Cluster (3 globes)' }],
  wallLamp: [{ id: 'sconce', label: 'Sconce' }, { id: 'drum', label: 'Dark drum shade' }, { id: 'swing', label: 'Swing arm' }],
  wallClock: [{ id: 'round', label: 'Round' }, { id: 'square', label: 'Square' }],
  curtains: [{ id: 'open', label: 'Open + sheer' }, { id: 'drapes', label: 'Open, no sheer' }, { id: 'closed', label: 'Closed' }, { id: 'blind', label: 'Roman blind' }],
  radiator: [{ id: 'panel', label: 'Panel' }, { id: 'column', label: 'Column' }],
  floorMirror: [{ id: 'arch', label: 'Arched' }, { id: 'rect', label: 'Rectangular' }],
  plant: [{ id: 'ficus', label: 'Ficus' }, { id: 'monstera', label: 'Monstera' }],
  painting: [{ id: 'print', label: 'Print' }, { id: 'gold', label: 'Abstract, gold' }],
  kitchen: [{ id: 'plain', label: 'Plain fronts' }, { id: 'walnut', label: 'Walnut + marble' }],
  floorVase: [{ id: 'branches', label: 'With branches' }, { id: 'pampas', label: 'Pampas grass' }, { id: 'plain', label: 'Empty' }],
  decor: [{ id: 'books', label: 'Books' }, { id: 'candles', label: 'Candles on a tray' }, { id: 'bowl', label: 'Fruit bowl' }],
  fan: [{ id: 'pedestal', label: 'Pedestal fan' }, { id: 'tower', label: 'Tower fan' }, { id: 'purifier', label: 'Air purifier' }],
  gallery: [{ id: 'grid', label: 'Grid (6 frames)' }, { id: 'mixed', label: 'Mixed sizes' }],
  floatingConsole: [{ id: 'drawers', label: '3 drawers' }, { id: 'flap', label: 'Flap doors + open shelf' }, { id: 'slats', label: 'Wood slats + LED glow' }],
  bistroSet: [{ id: 'metal', label: 'Metal (balcony)' }, { id: 'wood', label: 'Wood folding' }],
  simCockpit: [{ id: 'rs100', label: 'GamePro RS100 (cockpit only)' }, { id: 'single', label: 'With ultrawide monitor' }, { id: 'triple', label: 'With triple monitors' }],
  projector: [{ id: 'ceiling', label: 'Ceiling mount' }, { id: 'ceilingOn', label: 'Ceiling mount (beam on)' }, { id: 'table', label: 'Table / shelf' }],
  projectorScreen: [{ id: 'ceilingOpen', label: 'Ceiling · Open' }, { id: 'ceilingClosed', label: 'Ceiling · Closed' }, { id: 'wallOpen', label: 'Wall · Open' }, { id: 'wallClosed', label: 'Wall · Closed' }],
  wallCabinet: [{ id: 'push', label: 'Handleless (push-to-open)' }, { id: 'handles', label: 'With handles' }, { id: 'lift', label: 'Lift-up flap + LED' }, { id: 'glass', label: 'Tinted glass doors' }],
  washerDryer: [{ id: 'shelfClosed', label: 'Stacking kit (shelf closed)' }, { id: 'shelfOpen', label: 'Stacking kit (shelf pulled out)' }, { id: 'plain', label: 'Slim spacer (no shelf)' }],
  contourLight: [{ id: 'ceilLine', label: 'Ceiling · Linear strip' }, { id: 'ceilFrame', label: 'Ceiling · Perimeter frame' }, { id: 'wallLine', label: 'Wall · Horizontal strip' }, { id: 'wallVert', label: 'Wall · Vertical strip' }, { id: 'wallFrame', label: 'Wall · Rectangular frame' }],
}

export const FINISHES: { id: Finish; label: string }[] = [{ id: 'matte', label: 'Matte' }, { id: 'satin', label: 'Satin' }, { id: 'gloss', label: 'Gloss' }]
