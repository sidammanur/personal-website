/** Shapes shared by the scripts in site/js. Only the type checker reads this file, and it isn't published. */

type XY = [x: number, y: number];
interface Box { x: number; y: number; width: number; height: number }

/* ---- frame field ---- */

/** k is +1 for a three-way point and -1 for a five-way point. */
interface FieldPoint { k: number; x: number; y: number }
/** The text fills the top left corner down to here. */
interface TextCorner { right: number; bottom: number }
interface FieldArea { width: number; height: number; minDistance: number; text: TextCorner | null }
type FieldSample = [x: number, y: number, angle: number];

/* ---- chip ---- */

interface Edge {
  x0: number; y0: number; x1: number; y1: number; midX: number; midY: number;
  trace: number; heat: number; brightest: number; rest: number; behindText: boolean; near: number;
}
/** From one end of a trace to point `at` of another. */
interface Jump {
  x0: number; y0: number; x1: number; y1: number; heat: number; rest: number;
  from: number; end: 0 | 1; to: number; at: number;
}
interface Trace {
  points: XY[]; edges: Edge[]; rest: number; phase: number; pin: XY | null;
  jumps: [Jump | null, Jump | null]; arriving: Jump[];
}
interface Wire { points: XY[]; heat: number; swing: number; phase: number }
interface ChipBlock extends Box { name: string; color: string; heat: number }
interface ChipScene {
  width: number; height: number; chip: { x: number; y: number; size: number }; text: Box;
  captionBottom: number; lineEnds: { x: number; y: number }[];
}
interface Pulse { trace: number; at: number; direction: 1 | -1; time: number; hops: number; seen: Set<number> }

/* ---- mod bench ---- */

/** An outline pushed upwards from z. The scales shrink its bottom and top towards the centre. */
interface Solid {
  outline: XY[]; z: number; height: number; color: string;
  bottomScale: number; topScale: number; centre: XY;
  /** Moves this far instead of its part's lift, during this stretch of the opening. */
  lift?: number; during?: [from: number, to: number];
  /** Also moves this far along y as the model opens. */
  spread?: number;
  /** A coil with this many turns, instead of a closed shape. */
  turns?: number;
  /** Drawn as lines only, or as a light that can go out. */
  look?: 'edges' | 'light';
}
/** `lift` is how far the part moves when the model is fully apart. */
interface ModelPart { name: string; lift: number; solids: Solid[]; labelLeft?: boolean; insideNext?: boolean; besideNext?: boolean }
interface Model {
  yaw: number; alongX?: boolean; labelBothSides?: boolean; parts: ModelPart[];
  /** Parts are listed from the top down. */
  topDown?: boolean;
  /** Dim parts by darkening them, so nothing inside shows through. */
  opaque?: boolean;
}
interface Placed { solid: Solid; part: number; offset: number; shift?: number; insideNext?: boolean }
type Projected = [screenX: number, screenY: number, depth: number, height: number];
interface Face { points: Projected[]; light: number; side: number }
interface ModelTag {
  part: number; name: string; left: number; top: number; right: number; bottom: number;
  leftY: number; rightY: number; labelLeft: boolean;
}
interface PlacedLabel { part: number; from: XY; to: XY; x: number; y: number; align: 'left' | 'right' | 'centre' }
