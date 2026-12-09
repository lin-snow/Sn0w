import {
  ALL_PARTS,
  CORE_PARTS,
  FLAP,
  HAIR,
  HAIRNEAT,
  HAIRSIDE,
  HEAD,
  HEADFRONT,
  LEAN_BACK,
  LIES,
  LINE_PARTS,
  NEW_WORD,
  PLANE,
  SHIRT,
  SHOE,
  WALK_CYCLE,
  WALK_FRAMES,
  WING,
} from "./man-data";

export type Pt = [number, number];

export interface Pose {
  hip: Pt;
  lean: number;
  pelvis?: number;
  head: Pt;
  tip: number;
  yaw: number;
  ankles: [Pt, Pt];
  toes: [number, number];
  hands: [Pt, Pt];
  shut?: boolean;
  reach?: boolean;
  stretch?: number;
  pencil?: Pt;
  twist?: [number, number];
  front?: number;
  slouch?: number;
  shrug?: number;
  calm?: number;
  fold?: number;
}

export const MAN_PARTS = ALL_PARTS;
export const MAN_LINE_PARTS = new Set(LINE_PARTS);

const TAU = Math.PI * 2;
export const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => {
  const e = clamp(t, 0, 1);
  return e * e * (3 - 2 * e);
};
const rot = (p: Pt, a: number): Pt => [
  p[0] * Math.cos(a) - p[1] * Math.sin(a),
  p[0] * Math.sin(a) + p[1] * Math.cos(a),
];
const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const mixPt = (a: Pt, b: Pt, t: number): Pt => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];

const cubic = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 *
  (2 * b +
    (c - a) * t +
    (2 * a - 5 * b + 4 * c - d) * t * t +
    (3 * b - a - 3 * c + d) * t * t * t);

/** Catmull-Rom through the points. */
function curve(points: Pt[], segs = 6, closed = false): Pt[] {
  const n = points.length;
  const at = (i: number) =>
    closed ? points[((i % n) + n) % n] : points[clamp(i, 0, n - 1)];
  const out: Pt[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let j = 0; j < segs; j++) {
      const t = j / segs;
      out.push([
        cubic(a[0], b[0], c[0], d[0], t),
        cubic(a[1], b[1], c[1], d[1], t),
      ]);
    }
  }
  out.push(closed ? out[0] : points[n - 1]);
  return out;
}

const arcLengths = (points: Pt[]) => {
  const out = [0];
  for (let i = 1; i < points.length; i++)
    out.push(
      out[i - 1] +
        Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1],
        ),
    );
  return out;
};

function fnv(input: string) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++)
    h = Math.imul(h ^ input.charCodeAt(i), 16777619);
  return () => {
    let t = Math.imul((h = (h + 1831565813) | 0) ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = (seed: string) => fnv(seed)();

function wave(seed: string, freqs: number[], amp: number) {
  const rnd = fnv(seed);
  const parts = freqs.map((f) => ({
    a: 0.6 + 0.4 * rnd(),
    w: f * (0.85 + 0.3 * rnd()),
    p: TAU * rnd(),
  }));
  const norm = amp / Math.sqrt(parts.reduce((s, c) => s + (c.a * c.a) / 2, 0));
  return (d: number) =>
    parts.reduce((s, c) => s + c.a * Math.sin((TAU * d) / c.w + c.p), 0) * norm;
}

function wobble(
  points: Pt[],
  seed: string,
  key: string,
  amp: number,
  freq: number,
): Pt[] {
  const len = arcLengths(points);
  if (!amp && !freq) return points;
  const habit = amp ? wave(`habit|${seed}`, [14, 23, 37], amp) : () => 0;
  const redraw = freq
    ? wave(`redraw|${seed}|${key}`, [10, 17, 29], freq)
    : () => 0;
  return points.map((p, i) => {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const d = Math.hypot(next[0] - prev[0], next[1] - prev[1]) || 1;
    const off = habit(len[i]) + redraw(len[i]);
    return [
      p[0] - ((next[1] - prev[1]) / d) * off,
      p[1] + ((next[0] - prev[0]) / d) * off,
    ] as Pt;
  });
}

/** Resample a stroke at an uneven, slightly nervous spacing and snap it to a lattice. */
function resample(points: Pt[], rnd: () => number, lattice = 0.25): Pt[] {
  const len = arcLengths(points);
  const total = len[len.length - 1];
  if (total < 0.05) return [points[0]];
  const n = points.length;
  const bend = points.map((p, i) => {
    if (i === 0 || i === n - 1) return 0;
    const a = Math.atan2(p[1] - points[i - 1][1], p[0] - points[i - 1][0]);
    const b = Math.atan2(points[i + 1][1] - p[1], points[i + 1][0] - p[0]);
    return (
      Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) /
      Math.max(1e-6, (len[i + 1] - len[i - 1]) / 2)
    );
  });
  const at = (t: number, read: (i: number) => number) => {
    let i = 1;
    while (i < n - 1 && len[i] < t) i++;
    const f = clamp(
      (t - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1]),
      0,
      1,
    );
    return lerp(read(i - 1), read(i), f);
  };
  const stops = [0];
  const phase = TAU * rnd();
  const period = 12 + 8 * rnd();
  while (stops[stops.length - 1] < total) {
    const t = stops[stops.length - 1];
    const amp = 0.72 + 0.28 * Math.sin((TAU * t) / period + phase);
    const step =
      (Math.min(1, 0.25 + Math.min(t, total - t) / 4) * amp) /
      (1 + 6 * at(t, (i) => bend[i]));
    stops.push(t + (0.3 + 1.5 * step) * (0.85 + 0.3 * rnd()));
  }
  stops[stops.length - 1] = total;
  const out: Pt[] = [];
  for (const t of stops) {
    const x = Math.round(at(t, (i) => points[i][0]) / lattice) * lattice;
    const y = Math.round(at(t, (i) => points[i][1]) / lattice) * lattice;
    const last = out[out.length - 1];
    if (!last || last[0] !== x || last[1] !== y) out.push([x, y]);
  }
  return out;
}

function polyline(points: Pt[], closed = false) {
  if (points.length === 1)
    return `M${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}l0.01 0`;
  return (
    points
      .map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(2)} ${p[1].toFixed(2)}`)
      .join("") + (closed ? "Z" : "")
  );
}

const cache = new Map<string, string>();
function cached(
  key: string,
  build: () => string | Pt[],
  close = false,
): string {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const built = build();
  const value = typeof built === "string" ? built : polyline(built, close);
  if (cache.size > 1200) cache.clear();
  cache.set(key, value);
  return value;
}

/** Ink variants: 0 shipped, 1 between, 2 clean. */
const INK_STYLES = [
  { habit: 1, redraw: 1, lattice: 0.25 },
  { habit: 1, redraw: 0.8, lattice: 0.125 },
  { habit: 0.6, redraw: 0.3, lattice: 0.05 },
] as const;
let inkLevel = 0;
export const setInk = (level: number) => {
  inkLevel = level;
};
const neat = () => inkLevel > 0;

/** A pen stroke: wobbled, resampled, then drawn. */
function ink(
  name: string,
  key: string,
  shape: () => Pt[],
  habit = 0.3,
  redraw = 0.13,
  close = false,
): string {
  const style = INK_STYLES[inkLevel] ?? INK_STYLES[0];
  if (inkLevel) {
    return cached(`neat${inkLevel}|${name}|${key}`, () => {
      const pts = resample(
        wobble(shape(), name, key, habit * style.habit, redraw * style.redraw),
        fnv(`pen|${name}|${key}`),
        style.lattice,
      );
      return polyline(pts, close);
    });
  }
  return cached(`${name}|${key}`, () => {
    const pts = resample(
      wobble(shape(), name, key, habit, redraw),
      fnv(`pen|${name}|${key}`),
    );
    return polyline(pts, close);
  });
}

/** Two-bone IK. `bend` picks which side the joint folds to. */
function ik(
  from: Pt,
  to: Pt,
  upper: number,
  lower: number,
  bend: number,
  reach = 1,
) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dist = Math.hypot(dx, dy) || 0.001;
  const scale = clamp(dist / (upper + lower - 0.05), 1, reach);
  const a = upper * scale;
  const b = lower * scale;
  const max = a + b - 0.05;
  let ex = dx;
  let ey = dy;
  let len = dist;
  if (dist > max) {
    ex = (dx * max) / dist;
    ey = (dy * max) / dist;
    len = max;
  }
  const angle =
    Math.atan2(ey, ex) -
    bend * Math.acos(clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1));
  return {
    joint: [from[0] + a * Math.cos(angle), from[1] + a * Math.sin(angle)] as Pt,
    tip: [from[0] + ex, from[1] + ey] as Pt,
  };
}

/** Closed outline around a spine of [point, halfWidth] nodes. */
function outline(nodes: [Pt, number][], segs = 3): Pt[] {
  const n = nodes.length;
  const at = (i: number) => nodes[clamp(i, 0, n - 1)];
  const spine: [Pt, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let j = 0; j < segs; j++) {
      const u = j / segs;
      spine.push([
        [
          cubic(a[0][0], b[0][0], c[0][0], d[0][0], u),
          cubic(a[0][1], b[0][1], c[0][1], d[0][1], u),
        ],
        lerp(b[1], c[1], smooth(u)),
      ]);
    }
  }
  spine.push(at(n - 1));
  const left: Pt[] = [];
  const right: Pt[] = [];
  let tangent: Pt = [1, 0];
  for (let i = 0; i < spine.length; i++) {
    const prev = spine[Math.max(0, i - 1)][0];
    const next = spine[Math.min(spine.length - 1, i + 1)][0];
    const len = Math.hypot(next[0] - prev[0], next[1] - prev[1]) || 1;
    const nx = (next[0] - prev[0]) / len;
    const ny = (next[1] - prev[1]) / len;
    const [p, w] = spine[i];
    left.push([p[0] - ny * w, p[1] + nx * w]);
    right.push([p[0] + ny * w, p[1] - nx * w]);
    tangent = [nx, ny];
  }
  const [end, radius] = spine[spine.length - 1];
  const cap = [0.25, 0.5, 0.75].map((t) => {
    const a = t * Math.PI;
    return [
      end[0] + radius * (-tangent[1] * Math.cos(a) + tangent[0] * Math.sin(a)),
      end[1] + radius * (tangent[0] * Math.cos(a) + tangent[1] * Math.sin(a)),
    ] as Pt;
  });
  return [...left, ...cap, ...right.reverse()];
}

/* ------------------------------------------------------------------ */
/* Figure                                                              */
/* ------------------------------------------------------------------ */

const key = (...points: Pt[]) =>
  points.map((p) => p.map((v) => Math.round(4 * v)).join(",")).join(";");

const bandEnds = (a: Pt, b: Pt, at: number, half: number): Pt[] => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = -(b[1] - a[1]) / len;
  const ny = (b[0] - a[0]) / len;
  const x = lerp(a[0], b[0], at);
  const y = lerp(a[1], b[1], at);
  return [
    [x - nx * half, y - ny * half],
    [x + nx * half, y + ny * half],
  ];
};

/** Walk up the spine from the hip, `len` long, `off` sideways. */
function spine(p: Pose, len: number, off = 0): Pt {
  const slouch = p.slouch ?? 0;
  if (!slouch) return add(p.hip, rot([off, -len], p.lean));
  const leanAt = (d: number) => p.lean - slouch * (1 - smooth((d - 1) / 5.5));
  const steps = Math.max(1, Math.ceil(Math.abs(len) / 0.5));
  const step = len / steps;
  let x = p.hip[0];
  let y = p.hip[1];
  for (let i = 0; i < steps; i++) {
    const a = leanAt((i + 0.5) * step);
    x += Math.sin(a) * step;
    y -= Math.cos(a) * step;
  }
  const a = leanAt(len);
  return [x + off * Math.cos(a), y + off * Math.sin(a)];
}

const headCenter = (p: Pose) => add(spine(p, 10.6 + 4.3, 0.3), p.head);

export function drawFigure(p: Pose): Record<string, string> {
  const out: Record<string, string> = {};
  const neckTop = spine(p, 9.7 + (p.shrug ?? 0), 0.2);
  const head = headCenter(p);
  const [twistX, twistY] = p.twist ?? [0, 0];
  const front = p.front ?? 0;
  const knee: Pt = [0, 0];

  const leg = (side: 0 | 1, name: string) => {
    const hip = add(spine(p, 0.7), [side ? -twistY : twistY, 0]);
    const { joint, tip } = ik(hip, p.ankles[side], 7.5, 7.5, 1, 1.08);
    knee[0] += (joint[0] - hip[0]) / 7.5 / 2;
    knee[1] += (joint[1] - hip[1]) / 7.5 / 2;
    const cuff = mixPt(joint, tip, 0.86);
    out[`${name}Leg`] = ink(
      `${name}Leg`,
      key(hip, joint, tip),
      () =>
        outline(
          [
            [hip, 1.15],
            [joint, 0.9],
            [cuff, 0.7],
          ],
          4,
        ),
      0.14,
      0.07,
    );
    out[`${name}Cuff`] = cached(`${name}Cuff|${key(joint, tip)}`, () =>
      polyline(bandEnds(joint, tip, 0.84, 0.95)),
    );
    const d = 1 - 0.55 * front;
    out[`${name}Shoe`] = ink(
      `${name}Shoe`,
      `${key(tip)}|${Math.round(30 * p.toes[side])}|${Math.round(12 * front)}`,
      () =>
        curve(
          SHOE.map((t) => add(tip, rot([t[0] * d, t[1]], p.toes[side]))),
          4,
          true,
        ),
      0.07,
      0.05,
      true,
    );
  };

  const arm = (side: 0 | 1, name: string) => {
    const shoulder = add(neckTop, [side ? -twistX : twistX, 0]);
    const fold = 1 - 0.3 * (p.fold ?? 0);
    const { joint, tip } = ik(
      shoulder,
      p.hands[side],
      5.4 * fold,
      5 * fold,
      -1,
      side === 0 ? (p.stretch ?? 1.25) : 1.25,
    );
    const dx = tip[0] - joint[0];
    const dy = tip[1] - joint[1];
    const d = Math.hypot(dx, dy) || 1;
    const hand = [tip[0] + (dx / d) * 0.8, tip[1] + (dy / d) * 0.8] as Pt;
    const radius = side === 0 ? 0.45 - 0.22 * front : 0.22 * front;
    const start = side === 0 ? mixPt(shoulder, joint, 0.12) : shoulder;
    if (side === 0 && p.pencil) {
      const end = [
        p.hands[0][0] + p.pencil[0],
        p.hands[0][1] + p.pencil[1],
      ] as Pt;
      const ax = end[0] - tip[0];
      const ay = end[1] - tip[1];
      const al = Math.hypot(ax, ay) || 1;
      out.pencil = polyline([
        [tip[0] - (ax / al) * 1.2, tip[1] - (ay / al) * 1.2],
        end,
      ]);
    }
    if (side === 0) {
      out.sleeve = cached(`sleeve|${key(shoulder, joint)}`, () =>
        polyline(bandEnds(start, joint, 0.5, 1.05)),
      );
    }
    out[`${name}Arm`] = ink(
      `${name}Arm`,
      key(shoulder, joint, tip),
      () =>
        outline(
          [
            [start, 0.65 + radius],
            [joint, 0.5 + radius],
            [tip, 0.5 + radius],
            [hand, 0.66 + radius],
          ],
          4,
        ),
      0.12,
      0.06,
    );
  };

  leg(1, "far");
  leg(0, "near");
  arm(1, "far");
  arm(0, "near");

  const slouch = p.slouch ?? 0;
  const bodyLean = (p.pelvis ?? p.lean) - slouch;
  const bodyKey = `${key(p.hip)}|${Math.round(50 * p.lean)}|${Math.round(50 * bodyLean)}|${Math.round(12 * front)}|${Math.round(50 * slouch)}`;
  const scale = 1 + 0.5 * front;
  const offset = (base: Pt, angle: number, len: number, off: number): Pt =>
    add(base, rot([off, -len], angle));
  const shirtPoint = (len: number, off: number) =>
    slouch
      ? spine(p, len, off * scale)
      : mixPt(
          offset(p.hip, bodyLean, len, off * scale),
          offset(p.hip, p.lean, len, off * scale),
          smooth((len - 0.6) / 4.6),
        );
  out.shirt = ink(
    "shirt",
    bodyKey,
    () =>
      curve(
        SHIRT.map(([len, off]) => shirtPoint(len, off)),
        5,
        true,
      ),
    0.18,
    0.08,
    true,
  );

  const up: Pt = [Math.sin(bodyLean), -Math.cos(bodyLean)];
  const q: Pt = [up[0] - knee[0], up[1] - knee[1]];
  const ql = Math.hypot(q[0], q[1]) || 1;
  const fold = clamp(1 + up[0] * knee[0] + up[1] * knee[1], 0, 1);
  const waist: Pt = [
    p.hip[0] + up[0] * lerp(-0.9, 0.45, fold),
    p.hip[1] + up[1] * lerp(-0.9, 0.45, fold),
  ];
  const side: Pt = [-q[1] / ql, q[0] / ql];
  const w = lerp(1.9, 2.3, fold) * scale;
  const t = lerp(0.2, 0.3, fold);
  out.waist = cached(
    `waist|${bodyKey}|${Math.round(12 * knee[0])},${Math.round(12 * knee[1])}`,
    () =>
      polyline(
        curve(
          [
            [waist[0] - side[0] * w, waist[1] - side[1] * w],
            [waist[0] - (q[0] / ql) * t, waist[1] - (q[1] / ql) * t],
            [waist[0] + side[0] * w, waist[1] + side[1] * w],
          ],
          3,
        ),
      ),
  );

  const neckBase = spine(p, 9.6, 0.1);
  out.neck = ink(
    "neck",
    `${bodyKey}|${key(head)}`,
    () =>
      outline(
        [
          [neckBase, 0.75],
          [head, 0.75],
        ],
        3,
      ),
    0.04,
    0.03,
  );
  for (const core of CORE_PARTS) out[`${core}~`] = out[core];

  const yaw = Math.round(4 * clamp(p.yaw, 0, 2)) / 4;
  const flip = yaw > 1;
  const turn = flip ? 2 - yaw : yaw;
  const tilt = clamp(0.4 * p.lean + (flip ? -p.tip : p.tip), -1.7, 0.9);
  const facePoint = (point: Pt) =>
    add(
      head,
      rot(flip ? [-point[0], point[1]] : point, tilt * (1 - 0.6 * turn)),
    );
  const headKey = `${key(head)}|${Math.round(30 * tilt)}|${yaw}`;

  out.head = ink(
    "head",
    headKey,
    () =>
      curve(
        HEAD.map((point, i) =>
          facePoint(mixPt(point as Pt, HEADFRONT[i] as Pt, turn)),
        ),
        5,
        true,
      ),
    0.14,
    0.07,
    true,
  );
  out.hair = cached(`hair|${neat() ? "neat|" : ""}${headKey}`, () =>
    polyline(
      (neat() ? HAIRNEAT : HAIR).map((point, i) =>
        facePoint(mixPt(point as Pt, HAIRSIDE[i] as Pt, turn)),
      ),
      true,
    ),
  );

  const eye = (name: string, x: number, y: number) =>
    cached(`${name}|${headKey}|${p.shut ? 1 : 0}`, () =>
      p.shut
        ? polyline([
            facePoint([x - 0.55, y + 0.1]),
            facePoint([x, y + 0.3]),
            facePoint([x + 0.55, y + 0.1]),
          ])
        : polyline([facePoint([x, y])]),
    );
  out.eyeA = eye("eyeA", lerp(1.35, 1, turn), lerp(-0.3, 0, turn));
  out.eyeB = turn > 0.6 ? eye("eyeB", lerp(0.2, -1, turn), 0) : "";
  if (p.reach) {
    out["nearArm^"] = out.nearArm;
    out.nearArm = "";
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Poses                                                               */
/* ------------------------------------------------------------------ */

const envelope = (t: number, e: number, a = 0.6, n = 0.7) =>
  smooth(t / a) * (1 - smooth((t - (e - n)) / n));

export function blendPose(a: Pose, b: Pose, t: number): Pose {
  return {
    hip: mixPt(a.hip, b.hip, t),
    lean: lerp(a.lean, b.lean, t),
    pelvis: lerp(a.pelvis ?? a.lean, b.pelvis ?? b.lean, t),
    head: mixPt(a.head, b.head, t),
    tip: lerp(a.tip, b.tip, t),
    yaw: lerp(a.yaw, b.yaw, t),
    ankles: [
      mixPt(a.ankles[0], b.ankles[0], t),
      mixPt(a.ankles[1], b.ankles[1], t),
    ],
    toes: [lerp(a.toes[0], b.toes[0], t), lerp(a.toes[1], b.toes[1], t)],
    hands: [mixPt(a.hands[0], b.hands[0], t), mixPt(a.hands[1], b.hands[1], t)],
    shut: t < 0.5 ? a.shut : b.shut,
    reach: t < 0.5 ? a.reach : b.reach,
    stretch: lerp(a.stretch ?? 1.25, b.stretch ?? 1.25, t),
    pencil:
      a.pencil && b.pencil
        ? mixPt(a.pencil, b.pencil, t)
        : t < 0.5
          ? a.pencil
          : b.pencil,
    twist: [
      lerp(a.twist?.[0] ?? 0, b.twist?.[0] ?? 0, t),
      lerp(a.twist?.[1] ?? 0, b.twist?.[1] ?? 0, t),
    ],
    front: lerp(a.front ?? 0, b.front ?? 0, t),
    slouch: lerp(a.slouch ?? 0, b.slouch ?? 0, t),
    shrug: lerp(a.shrug ?? 0, b.shrug ?? 0, t),
    calm: lerp(a.calm ?? 0, b.calm ?? 0, t),
    fold: lerp(a.fold ?? 0, b.fold ?? 0, t),
  };
}

const offsetPose = (base: Pt, angle: number, len: number, off = 0): Pt =>
  add(base, rot([off, -len], angle));

/* ------------------------------------------------------------------ */
/* Walk film                                                           */
/* ------------------------------------------------------------------ */

export interface PoseFrame {
  hip: Pt;
  lean: number;
  head: Pt;
  tip: number;
  yaw: number;
  ankles: [Pt, Pt];
  toes: [number, number];
  hands: [Pt, Pt];
  shut: boolean;
  twist: [number, number];
}

const walkFilm = (() => {
  const last = WALK_FRAMES.go.length - 1;
  const poses: Pose[] = [];
  for (let a = 0; a <= last; a++) {
    const hip: Pt = [WALK_FRAMES.go[a], -WALK_FRAMES.high[a]];
    const lean = 0.03 + WALK_FRAMES.lean[a];
    const turn = WALK_FRAMES.turn[a];
    const shoulder = offsetPose(hip, lean, 9.7, 0.2);
    poses.push({
      hip,
      lean,
      head: [0, 0],
      tip: 0.6 * WALK_FRAMES.nod[a],
      yaw: 0,
      ankles: [
        [hip[0] + WALK_FRAMES.nearX[a], -WALK_FRAMES.nearY[a]],
        [hip[0] + WALK_FRAMES.farX[a], -WALK_FRAMES.farY[a]],
      ],
      toes: [WALK_FRAMES.nearToe[a], WALK_FRAMES.farToe[a]],
      hands: [
        [
          shoulder[0] + turn + WALK_FRAMES.nearHandX[a],
          shoulder[1] + WALK_FRAMES.nearHandY[a],
        ],
        [
          shoulder[0] - turn + WALK_FRAMES.farHandX[a],
          shoulder[1] + WALK_FRAMES.farHandY[a],
        ],
      ],
      shut: false,
      twist: [turn, WALK_FRAMES.hips[a]],
    });
  }
  return { poses, far: WALK_FRAMES.go[last], frames: last };
})();

const shiftPose = (pose: Pose, x: number): Pose => ({
  ...pose,
  hip: [pose.hip[0] + x, pose.hip[1]],
  ankles: [
    [pose.ankles[0][0] + x, pose.ankles[0][1]],
    [pose.ankles[1][0] + x, pose.ankles[1][1]],
  ],
  hands: [
    [pose.hands[0][0] + x, pose.hands[0][1]],
    [pose.hands[1][0] + x, pose.hands[1][1]],
  ],
});

const translatePose = (pose: Pose, x: number, y: number): Pose => ({
  ...pose,
  hip: [pose.hip[0] + x, pose.hip[1] + y],
  ankles: [
    [pose.ankles[0][0] + x, pose.ankles[0][1] + y],
    [pose.ankles[1][0] + x, pose.ankles[1][1] + y],
  ],
  hands: [
    [pose.hands[0][0] + x, pose.hands[0][1] + y],
    [pose.hands[1][0] + x, pose.hands[1][1] + y],
  ],
});

const standStart = (x: number) => shiftPose(walkFilm.poses[0], x);
const standEnd = (x: number) =>
  shiftPose(walkFilm.poses[walkFilm.frames], x - walkFilm.far);
const dateX = (x: number) => x - 4.6 - 7.2;

/** A standing or walking pose with both feet on `foot`. */
export function walkPose(
  x: number,
  foot: number,
  phase: number,
  walk: number,
  gaze = 0,
): Pose {
  const stride = 2.3 * walk;
  const bob = 0.3 * Math.abs(Math.cos(phase)) * walk;
  const swing = (offset: number) => Math.sin(phase + offset) * stride;
  const lift = (offset: number) =>
    Math.max(0, Math.sin(phase + offset)) * 1.1 * walk;
  return {
    hip: [x, foot - 14.5 + bob],
    lean: 0.04 + 0.08 * walk,
    pelvis: 0,
    head: [0, -0.2],
    tip: 0.05,
    yaw: 0.8 * Math.max(0, gaze),
    ankles: [
      [x + swing(Math.PI), foot - lift(Math.PI)],
      [x + swing(0), foot - lift(0)],
    ],
    toes: [0.5, 0.5],
    hands: [
      [x + 1.8 - swing(0) * 0.5, foot - 13.4],
      [x - 2 - swing(Math.PI) * 0.5, foot - 13.4],
    ],
  };
}

/** Sitting on the edge, legs swinging, breathing. `t` = seconds sitting. */
export function sitPose(x: number, t: number, gaze = 0, clock = t): Pose {
  const round = Math.floor(t / 7);
  const local = t - 7 * round;
  const sequence = Math.floor(t / 42);
  const allowed = undefined;
  const part = round % (42 / 7);
  const event =
    round < 1 || (allowed && part >= 1 && part <= 42 / 7 - 2)
      ? -1
      : Math.floor(4 * rand(`sat${round}`));
  const at = (which: number, span: number) =>
    event === which ? envelope(local - 1, span) : 0;
  const hands = at(0, 3.6);
  const leanBack = at(1, 4.6);
  const upOnArms = at(2, 2.8);
  const footUp = at(3, 3.4);
  const blink =
    Math.floor(12 * local) === Math.floor(12 * (2 + 3 * rand(`blink${round}`)));
  const breathe =
    (1 - 0.75 * leanBack) * (1 + 0.8 * upOnArms) * (1 - 0.6 * footUp);
  const settle = Math.max(0, clock);
  const plop =
    0.8 * Math.exp(-settle / 0.55) * Math.cos((settle * Math.PI * 2) / 1);
  const legA = 0.1 + 0.3 * breathe * Math.sin((t * Math.PI * 2) / 2.5) + plop;
  const legB =
    0.1 +
    0.27 * breathe * Math.sin((t * Math.PI * 2) / 2.75 + 2.5) +
    0.85 * plop;
  const pivot: Pt = [x - 4.6, -2.3];
  const swing = (a: number): Pt => [
    pivot[0] + 7.5 * Math.sin(a),
    pivot[1] + 7.5 * Math.cos(a),
  ];
  const lean =
    lerp(0.1, -0.06, smooth(t / 0.7)) +
    LEAN_BACK.lean * leanBack +
    0.2 * footUp;
  const pose: Pose = {
    hip: [dateX(x), -2.3 + 0.7 * Math.exp(-t / 0.18)],
    lean,
    slouch: LEAN_BACK.slouch * leanBack,
    shrug: 0,
    head: [
      0.5 * footUp + LEAN_BACK.head[0] * leanBack,
      0.3 * footUp + LEAN_BACK.head[1] * leanBack,
    ],
    tip: -(0.5 * lean) + LEAN_BACK.tip * leanBack + 0.5 * footUp,
    yaw: 0.8 * Math.max(hands, gaze),
    ankles: [swing(legA), swing(legB)],
    toes: [0.5 - 0.7 * legA, 0.5 - 0.7 * legB],
    hands: [
      [dateX(x) + 2.4 + LEAN_BACK.hands[0] * leanBack, -1.9],
      [dateX(x) - 2.6 + LEAN_BACK.hands[1] * leanBack, -1.9],
    ],
    shut: blink,
  };
  return pose;
}

const SIT_EVENT_LENGTH = 42;
const SIT_WINDOW = 28;

/** Long-form sit events (kept for the sheet; the site disables them). */
function sitEventPose(
  kind: string,
  base: Pose,
  x: number,
  t: number,
  _cycle: number,
  gaze: number,
): Pose {
  const at = dateX(x);
  const point = (px: number, py: number): Pt => [at + px, py];
  const u = clamp(
    Math.min(t, SIT_WINDOW - t) / (kind === "lies" ? 3.2 : 1.7),
    0,
    1,
  );
  const through = (from: Pose, mid: Pose, to: Pose, edge: number) =>
    u < edge
      ? blendPose(from, mid, smooth(u / edge))
      : blendPose(mid, to, smooth((u - edge) / (1 - edge)));
  const stand = standEnd(x - 6.5);
  const feet: [Pt, Pt] = [
    [stand.ankles[0][0], -1.5],
    [stand.ankles[1][0], -1.5],
  ];
  const edge = kind === "lies" ? 0.3 : 0.55;
  const arc = Math.sin(Math.PI * clamp(u / edge, 0, 1));
  const start: Pose = {
    ...base,
    hip: point(-0.6, -2.3),
    lean: 0.1,
    tip: 0,
    ankles: [
      add(feet[0], [1.8 * arc, -1.3 * arc]),
      add(feet[1], [1.8 * arc, -1.3 * arc]),
    ],
    toes: [0, 0],
  };
  if (kind === "lies") {
    const lieFeet: [Pt, Pt] = [
      add(feet[0], [LIES.feet[0], 0]),
      add(feet[1], [LIES.feet[1], 0]),
    ];
    const lie: Pose = {
      ...start,
      hip: point(LIES.hip, -2.3),
      lean: -0.06 + LEAN_BACK.lean - 0.25,
      slouch: LEAN_BACK.slouch,
      head: LEAN_BACK.head as Pt,
      tip: 0.04,
      yaw: 0,
      ankles: lieFeet,
      hands: [
        point(LIES.hip + LEAN_BACK.hands[0] + 2.4 - 1.5, -1.9),
        point(LIES.hip + LEAN_BACK.hands[1] - 2.6 - 1.5, -1.9),
      ],
    };
    const wave = Math.sin((t * Math.PI * 2) / 4.2);
    const kick =
      0.5 *
      Math.sin((t * Math.PI * 2) / 6.5) *
      envelope(t - 5, SIT_WINDOW - 10, 2, 2);
    const rest: Pose = {
      ...start,
      hip: point(LIES.hip, -2.5),
      lean: LIES.lean,
      slouch: 0,
      tip: LIES.tip,
      head: LIES.head as Pt,
      yaw: 0,
      calm: 1,
      fold: 1,
      ankles: [add(lieFeet[0], [kick, 0]), lieFeet[1]],
      hands: [
        point(LIES.hip + LIES.hands[0][0], LIES.hands[0][1] - 0.15 * wave),
        point(LIES.hip + LIES.hands[1][0], LIES.hands[1][1] - 0.15 * wave),
      ],
      shut: base.shut,
    };
    return u < edge
      ? blendPose(base, start, smooth(u / edge))
      : u < 0.62
        ? blendPose(start, lie, smooth((u - edge) / (0.62 - edge)))
        : blendPose(lie, rest, smooth((u - 0.62) / 0.38));
  }
  const breath = 0.025 * Math.sin((t * Math.PI * 2) / 5.5);
  if (kind === "hugs") {
    const hug: Pose = {
      ...start,
      hip: point(-1, -2.3),
      lean: 0.12 + breath,
      tip: 0.05,
      head: [0.3, 0.3],
      ankles: feet,
      hands: [point(4.6, -6.4), point(5, -6)],
    };
    return through(base, start, hug, 0.55);
  }
  const tuck: Pose = {
    ...start,
    hip: point(-1, -2.3),
    lean: -0.22 + breath,
    slouch: 0.45,
    tip: 0,
    head: [0.3, 0.2],
    ankles: [add(feet[0], [2.4, 0]), add(feet[1], [1.2, 0])],
    toes: [0, 0],
    hands: [point(-9.6, -1.9), point(-8.4, -1.9)],
  };
  return through(base, start, tuck, 0.55);
}

const sitEventOffset = () => {
  if (Math.random() > 0.25) return 0;
  return 0;
};

export const SIT_CYCLE = 42;
export const SIT_WINDOW_LENGTH = 28;

/* ------------------------------------------------------------------ */
/* The walk cycle                                                      */
/* ------------------------------------------------------------------ */

const cycle = WALK_CYCLE;
const cycleLength = cycle.go.length;
const tableAt = (table: number[], t: number) => {
  const raw = (t - Math.floor(t)) * cycleLength;
  const i = Math.floor(raw);
  return lerp(table[i % cycleLength], table[(i + 1) % cycleLength], raw - i);
};
const walkDistance = (t: number) => {
  const raw = (t - Math.floor(t)) * cycleLength;
  const i = Math.floor(raw);
  return (
    Math.floor(t) * cycle.stride +
    lerp(
      cycle.go[i],
      i + 1 < cycleLength ? cycle.go[i + 1] : cycle.stride,
      raw - i,
    )
  );
};
const passPoint = cycle.passes[0] / cycleLength;

function walkCyclePose(t: number, phase: number, dir: number): Pose {
  const hip: Pt = [
    t - dir * (walkDistance(passPoint) - walkDistance(phase)),
    -tableAt(cycle.high, phase),
  ];
  const lean = 0.03 + tableAt(cycle.lean, phase);
  const turn = tableAt(cycle.turn, phase);
  const shoulder = offsetPose(hip, lean, 9.7, 0.2);
  const ankle = (tableX: number[], tableY: number[]): Pt => [
    hip[0] + -0.45 + dir * (tableAt(tableX, phase) - -0.45),
    -tableAt(tableY, phase),
  ];
  return {
    hip,
    lean,
    head: [0, 0],
    tip: 0,
    yaw: 0,
    ankles: [ankle(cycle.nearX, cycle.nearY), ankle(cycle.farX, cycle.farY)],
    toes: [tableAt(cycle.nearToe, phase), tableAt(cycle.farToe, phase)],
    hands: [
      [
        shoulder[0] + turn + tableAt(cycle.nearHandX, phase),
        shoulder[1] + tableAt(cycle.nearHandY, phase),
      ],
      [
        shoulder[0] - turn + tableAt(cycle.farHandX, phase),
        shoulder[1] + tableAt(cycle.farHandY, phase),
      ],
    ],
    shut: false,
    twist: [turn, tableAt(cycle.hips, phase)],
  };
}

function easeInOut(t: number, edge = 0.16) {
  const a = clamp(t, 0, 1);
  if (a < edge) return (a * a) / (2 * edge) / (1 - edge);
  if (a > 1 - edge) return 1 - ((1 - a) * (1 - a)) / (2 * edge) / (1 - edge);
  return (a - edge / 2) / (1 - edge);
}
const easeOut = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3;

function walkTransition(
  t: number,
  from: number,
  to: number,
  steps = 1,
  spread = 0.8,
): Pose {
  const amount = Math.abs(to - from) / ((steps * cycle.stride) / 2);
  const poseAt = (v: number) =>
    to < from
      ? walkCyclePose(from, passPoint - 0.5 * steps * v, amount)
      : walkCyclePose(to, passPoint - 0.5 * steps * (1 - v), amount);
  const travel = spread * steps;
  if (t < 0.2) return blendPose(standEnd(from), poseAt(0), smooth(t / 0.2));
  if (t < 0.2 + travel)
    return poseAt(easeInOut((t - 0.2) / travel, 0.25 / steps));
  return blendPose(poseAt(1), standEnd(to), smooth((t - 0.2 - travel) / 0.25));
}

const liftTime = (steps: number, factor = 0.8) => 0.45 + factor * steps;

/* ------------------------------------------------------------------ */
/* Getting on and off the line                                         */
/* ------------------------------------------------------------------ */

/** Pull himself up from below and settle onto the line. */
function climbUp(t: number, x: number): Pose {
  const anchor = x - Q - walkFilm.far;
  const n = anchor - 2.6;
  const end = standStart(anchor);
  const hands: [Pt, Pt] = [
    [n + 3.2, -1],
    [n + 5.8, -1],
  ];
  const start: Pose = {
    ...end,
    hip: [n, 23],
    lean: 0,
    tip: 0,
    yaw: 1,
    ankles: [
      [n - 0.8, 38],
      [n + 0.9, 38],
    ],
    toes: [0.3, 0.3],
    hands: [
      [n + 3.2, 5],
      [n + 5.8, 5],
    ],
  };
  if (t < 0.6) {
    const a = smooth(t / 0.36);
    const b = smooth((t - 0.24) / 0.36);
    return {
      ...start,
      hands: [
        mixPt(start.hands[0], hands[0], a),
        mixPt(start.hands[1], hands[1], b),
      ],
    };
  }
  const hang: Pose = { ...start, hands };
  const pulled: Pose = {
    ...hang,
    hip: [n, 12.4],
    ankles: [
      [n - 0.8, 27.5],
      [n + 0.9, 27.5],
    ],
  };
  if (t < 1.3) return blendPose(hang, pulled, smooth((t - 0.6) / 0.7));
  if (t < 2.6) {
    const u = (t - 1.3) / 1.3;
    return {
      ...pulled,
      shut: u > 0.36 && u < 0.44,
      yaw: 1 - smooth((u - 0.62) / 0.2),
      head: [0, -0.5 * Math.sin(Math.PI * Math.min(1, u / 0.6))],
    };
  }
  const sitTarget: Pose = {
    ...pulled,
    hip: [n + 1.2, -1.2],
    lean: 0.34,
    tip: -0.1,
    yaw: 0,
    ankles: [
      [n - 1.4, 13.4],
      [n + 0.2, 14],
    ],
    toes: [0.5, 0.6],
  };
  let u = t - 2.6;
  if (u < 0.6)
    return blendPose({ ...pulled, yaw: 0 }, sitTarget, smooth(u / 0.6));
  u -= 0.6;
  const offLine: Pose = {
    ...sitTarget,
    hip: [n + 1.6, -5.4],
    lean: 0.72,
    tip: -0.3,
    ankles: [
      [end.ankles[0][0] - 0.6, -1.5],
      [n - 0.6, 9],
    ],
    toes: [0, 0.7],
  };
  if (u < 0.5) {
    const k = smooth(u / 0.5);
    const between = blendPose(sitTarget, offLine, k);
    return {
      ...between,
      ankles: [
        add(between.ankles[0], [
          -2.2 * Math.sin(Math.PI * k),
          -2.6 * Math.sin(Math.PI * k),
        ]),
        between.ankles[1],
      ],
    };
  }
  u -= 0.5;
  const down: Pose = {
    ...end,
    hip: [anchor - 0.9, -8.4],
    lean: 0.5,
    tip: -0.24,
    hands: [
      [anchor + 4.6, -6.4],
      [anchor + 5.4, -7.2],
    ],
  };
  if (u < 0.5) {
    const k = smooth(u / 0.5);
    const between = blendPose(offLine, down, k);
    const hand = smooth((u / 0.5 - 0.45) / 0.55);
    return {
      ...between,
      ankles: [
        between.ankles[0],
        add(between.ankles[1], [
          -1.6 * Math.sin(Math.PI * k),
          -2.4 * Math.sin(Math.PI * k),
        ]),
      ],
      hands: [
        mixPt(hands[0], down.hands[0], hand),
        mixPt(hands[1], down.hands[1], hand),
      ],
    };
  }
  u -= 0.5;
  if (u < 0.6) return blendPose(down, end, smooth(u / 0.6));
  u -= 0.95;
  if (u < 0) return end;
  if (u < walkFilm.frames / 24)
    return shiftPose(
      walkFilm.poses[Math.min(walkFilm.frames, Math.round(24 * u))],
      anchor,
    );
  return sitDown(x, u - walkFilm.frames / 24);
}

const Q = 6.5;

/** From standing, lower onto the line and sit. */
function sitDown(t: number, e: number, _gaze = 0): Pose {
  const seated = sitPose(t, e, _gaze);
  if (e >= 0.6) return seated;
  const stand = standEnd(t - Q);
  const k = smooth(e / 0.6);
  const arc = Math.sin(Math.PI * k);
  const ankle = (i: 0 | 1): Pt =>
    add(mixPt(stand.ankles[i], seated.ankles[i], k), [1.8 * arc, -1.3 * arc]);
  return {
    ...seated,
    ankles: [ankle(0), ankle(1)],
    toes: [seated.toes[0] * k, seated.toes[1] * k],
  };
}

/** Hanging by both hands, body below the line. */
function hangPose(t: number): Pose {
  const anchor = dateX(t);
  const stand = standEnd(t - Q);
  return {
    ...stand,
    hip: [anchor + 1.6, -7.4],
    lean: 0.2,
    tip: -0.12,
    hands: [
      [anchor + 3.6, -8.8],
      [anchor - 2.6, -2.6],
    ],
  };
}

function dropToLine(t: number, e: number, gaze = 0): Pose {
  const stand = standEnd(t - Q);
  if (e < 0.4) return stand;
  const u = e - 0.4;
  if (u < 0.6) return blendPose(stand, hangPose(t), smooth(u / 0.6));
  if (u < 0.9)
    return blendPose(hangPose(t), sitDown(t, 0), ((u - 0.6) / 0.3) ** 2);
  return sitDown(t, u - 0.9, gaze);
}

/** Landing from the list back onto the line. */
function landOnLine(t: number, e: number, from: Pose): Pose {
  const anchor = dateX(t);
  const stand = standEnd(t - Q);
  const seated: Pose = {
    ...from,
    hip: [anchor, -2.3],
    lean: 0.12,
    tip: 0,
    yaw: 0,
    head: [0, 0],
    ankles: stand.ankles,
    toes: [0, 0],
    hands: [
      [anchor + 2.4, -1.9],
      [anchor - 2.6, -1.9],
    ],
    shut: false,
  };
  if (e < 0.55) {
    const k = smooth(e / 0.55);
    const between = blendPose(from, seated, k);
    const arc = Math.sin(Math.PI * k);
    return {
      ...between,
      ankles: [
        add(between.ankles[0], [1.8 * arc, -1.3 * arc]),
        add(between.ankles[1], [1.8 * arc, -1.3 * arc]),
      ],
    };
  }
  return e < 0.95
    ? blendPose(seated, hangPose(t), smooth((e - 0.55) / 0.4))
    : blendPose(hangPose(t), stand, smooth((e - 0.95) / 0.55));
}

/** One step from a line to the line above, sitting on the edge and swinging over. */
function rowStep(t: number, e: number, rise: number): Pose {
  const next = t + 2.6;
  const stand = standEnd(next);
  const target = translatePose(standEnd(t), 0, rise);
  handsOnLine: {
    const seated: Pose = {
      ...stand,
      hip: [t + 1.2, -1.2],
      lean: 0.34,
      tip: -0.1,
      head: [0, 0],
      yaw: 0,
      ankles: [
        [t - 1.4, 13.4],
        [t + 0.2, 14],
      ],
      toes: [0.5, 0.6],
      hands: [
        [t + 3.2, -1],
        [t + 5.8, -1],
      ],
    };
    let u = e;
    if (rise > 36) {
      const lifted: Pose = {
        ...target,
        hip: [t - 0.4, rise - 16.5 + 4.6],
        lean: 0.32,
        tip: -0.4,
        hands: [
          [t - 4.4, rise - 13.5],
          [t - 5.2, rise - 12.5],
        ],
      };
      const over: Pose = {
        ...target,
        hip: [t + 0.6, 19.4],
        lean: 0.03,
        tip: -0.3,
        ankles: [
          [t + 1.9, 33.4],
          [t - 0.9, 34],
        ],
        toes: [0.5, 0.35],
        hands: [
          [t + 3.2, -1],
          [t + 5.8, -1],
        ],
        reach: true,
      };
      if (u < 0.32) return blendPose(target, lifted, smooth(u / 0.32));
      u -= 0.32;
      if (u < 0.22) return blendPose(lifted, over, 1 - (1 - u / 0.22) ** 2);
      u -= 0.22;
      if (u < 0.55) {
        const wobble = Math.exp(-u / 0.3) * Math.sin((u * Math.PI * 2) / 0.6);
        return {
          ...over,
          hip: [over.hip[0] + 0.5 * wobble, over.hip[1]],
          ankles: [
            [over.ankles[0][0] + 1.8 * wobble, over.ankles[0][1]],
            [over.ankles[1][0] + 2.2 * wobble, over.ankles[1][1]],
          ],
        };
      }
      if ((u -= 0.55) < 0.8) return blendPose(over, seated, smooth(u / 0.8));
      u -= 0.8;
    } else {
      const lifted: Pose = {
        ...target,
        hip: [t + 0.3, rise - 16.5 + 0.9],
        lean: 0.08,
        tip: -0.32,
        hands: [
          [t + 3.2, -1],
          [t + 5.8, -1],
        ],
      };
      if (u < 0.35) return blendPose(target, lifted, smooth(u / 0.35));
      if ((u -= 0.35) < 0.5) return blendPose(lifted, seated, smooth(u / 0.5));
      u -= 0.5;
    }
    const down: Pose = {
      ...seated,
      hip: [t + 1.6, -5.4],
      lean: 0.72,
      tip: -0.3,
      ankles: [
        [stand.ankles[0][0] - 0.6, -1.5],
        [t - 0.6, 9],
      ],
      toes: [0, 0.7],
    };
    if (u < 0.42) {
      const k = smooth(u / 0.42);
      const between = blendPose(seated, down, k);
      return {
        ...between,
        ankles: [
          add(between.ankles[0], [
            -2.2 * Math.sin(Math.PI * k),
            -2.6 * Math.sin(Math.PI * k),
          ]),
          between.ankles[1],
        ],
      };
    }
    u -= 0.42;
    const landed: Pose = {
      ...stand,
      hip: [next - 0.9, -8.4],
      lean: 0.5,
      tip: -0.24,
      hands: [
        [next + 4.6, -6.4],
        [next + 5.4, -7.2],
      ],
    };
    if (u < 0.42) {
      const k = smooth(u / 0.42);
      const between = blendPose(down, landed, k);
      const hand = smooth((u / 0.42 - 0.45) / 0.55);
      return {
        ...between,
        ankles: [
          between.ankles[0],
          add(between.ankles[1], [
            -1.6 * Math.sin(Math.PI * k),
            -2.4 * Math.sin(Math.PI * k),
          ]),
        ],
        hands: [
          mixPt([t + 3.2, -1], landed.hands[0], hand),
          mixPt([t + 5.8, -1], landed.hands[1], hand),
        ],
      };
    }
    return blendPose(landed, stand, smooth((u - 0.42) / 0.45));
  }
}

/** Turn around on the spot, one foot crossing over the other. */
function turnAround(
  t: number,
  dir: number,
  e: number,
  duration = 0.95,
): { pose: Pose; flip: boolean } {
  const a = easeInOut(e / duration, 0.25);
  const first = smooth(a / 0.8);
  const second = smooth((a - 0.2) / 0.8);
  const side = second < 0.5 ? dir : -dir;
  const base = standEnd(t * side);
  const middle: Pose = {
    ...standEnd(t * side),
    hip: [t * side, base.hip[1]],
    lean: 0,
    pelvis: 0,
    head: [0, base.head[1]],
    tip: 0,
    yaw: 1,
    ankles: [
      [t * side - 1.25, Math.max(base.ankles[0][1], base.ankles[1][1])],
      [t * side + 1.25, Math.max(base.ankles[0][1], base.ankles[1][1])],
    ],
    toes: [0.12, 0.12],
    hands: [
      [t * side - 3.3, (base.hands[0][1] + base.hands[1][1]) / 2 + 0.3],
      [t * side + 3.3, (base.hands[0][1] + base.hands[1][1]) / 2 + 0.3],
    ],
    twist: [-2.3, -1.15],
    front: 1,
  };
  const pose = blendPose(
    standEnd(t * side),
    middle,
    Math.sin(Math.PI * second) ** 1.15,
  );
  const hop = Math.sin(Math.PI * clamp((second - 0.08) / 0.84, 0, 1));
  const ankles: [Pt, Pt] = [
    [pose.ankles[0][0], pose.ankles[0][1]],
    [pose.ankles[1][0], pose.ankles[1][1]],
  ];
  ankles[second < 0.5 ? 1 : 0][1] -= 0.9 * hop;
  return {
    pose: { ...pose, ankles, yaw: second < 0.5 ? 2 * first : 2 - 2 * first },
    flip: side < 0,
  };
}

/* ------------------------------------------------------------------ */
/* Arriving on the line                                                */
/* ------------------------------------------------------------------ */

export interface Grip {
  topX: number;
  top: number;
  gripX: number;
}

export interface WayPose {
  pose: Pose;
  shift: number;
  tilt: number;
  pivot: number;
  flip?: boolean;
}

export interface Way {
  at: (t: number, sit: Pose, gaze?: number) => WayPose;
  total: number;
  hauled: number;
  edge: number;
  when: { E: number; M: number };
}

export type WayName = "haul" | "heave" | "tow" | "hand" | "far";

const WAY_ORDER: WayName[] = ["haul", "tow", "hand", "far"];

export function wayLayout(
  width: number,
  dateWidth: number,
  rail: number,
  grip: Grip = { topX: 4.6, top: 10, gripX: 2.5 },
  way: WayName = "haul",
): Way {
  const inner = width - Q;
  const haulX = width - dateWidth + grip.gripX - 5.4;
  const steps = Math.max(2, Math.round((inner - haulX) / 11));
  const amount = (inner - haulX) / ((steps * cycle.stride) / 2);
  const low = Math.min(rail - 0.5 * grip.top, -12.5);
  const far = dateWidth - (Q - 5.4) - grip.gripX;
  const depth = Math.max(0, low + 15.5);
  const topX = grip.topX;
  const surface = rail - grip.top - 0.5;
  const leanAmt = 0.3 + 0.06 * depth;
  const reachY = surface - (-16.3 + 0.9 * depth - 9.7 * Math.cos(leanAmt));
  const anchorX =
    width -
    dateWidth -
    clamp(
      9.7 * Math.sin(leanAmt) +
        0.2 +
        Math.sqrt(Math.max(4, 100 - reachY * reachY)) -
        topX,
      4,
      9.5,
    );
  const anchor = anchorX - 10;
  const edge = anchor + Q;
  const base = 2.2 + 0.45;
  const walkEnd = base + 0.62 * steps + 0.5;
  const settleEnd = walkEnd + 0.45;
  const standT = settleEnd + 0.3;
  const waitEnd = standT + 1.25;
  const settle2 = waitEnd + 0.85;
  const settle3 = settle2 + 1.25;
  const rise = settle3 + 0.35;
  const tiltIn = rise + 0.22;
  const tiltOut = tiltIn + 0.2;
  const turnHead = tiltOut + 0.7;
  const rest = turnHead + 0.3;
  const release = rest + 0.18;
  const settle4 = release + 0.45;
  const settle5 = settle4 + 1.25;
  const finish = settle5 + 0.8;

  const tiltDate = (deg: number, pivot: number) =>
    pivot * dateWidth * Math.sin((deg * Math.PI) / 180);

  const pullUp = (
    pose: Pose,
    amountUp: number,
    opts: { up?: number; back?: number; lean?: number; drop?: number } = {},
  ): Pose => {
    const { up = 0, back = 0, lean = 0, drop = 0 } = opts;
    const angle = (-0.05 - 0.2 * back + 0.1 * depth + lean) * amountUp;
    const hand: Pt = [pose.hip[0] + 5.4 - 1.2 * back, low - up];
    return {
      ...pose,
      hip: [
        pose.hip[0],
        pose.hip[1] + (0.9 * depth + 1.1 * back + drop) * amountUp,
      ],
      lean: pose.lean + angle,
      tip: pose.tip - 0.5 * angle,
      hands: [
        mixPt(pose.hands[0], hand, amountUp),
        mixPt(pose.hands[1], [hand[0] + 0.4, hand[1] + 2.5], amountUp),
      ],
    };
  };

  const hold = (
    pose: Pose,
    target: [Pt, Pt],
    angle: number,
    amountHeld = 1,
  ): Pose => ({
    ...pose,
    hip: [pose.hip[0], pose.hip[1] + 0.9 * depth * amountHeld],
    lean: pose.lean + angle * amountHeld,
    tip: pose.tip + (0.2 - 0.3 * angle) * amountHeld,
    hands: [
      mixPt(pose.hands[0], target[0], amountHeld),
      mixPt(pose.hands[1], target[1], amountHeld),
    ],
  });

  const gripDistance = (pose: Pose) =>
    pose.hands[0][0] - grip.gripX - (width - dateWidth);

  if (way === "haul") {
    return {
      at: (t, sit, gaze = 0) => {
        let pose: Pose;
        let tilt = 0;
        let pivot = 0;
        if (t < 1.5) {
          // He is already seated on the line: stand up, no second climb.
          const k = smooth(t / 0.85);
          const between = blendPose(sit, standEnd(inner), k);
          const arc = Math.sin(Math.PI * k);
          pose = {
            ...between,
            ankles: [
              add(between.ankles[0], [1.6 * arc, -1.2 * arc]),
              add(between.ankles[1], [1.6 * arc, -1.2 * arc]),
            ],
          };
        } else if (t < 2.2)
          pose = pullUp(standEnd(inner), smooth((t - 1.5) / 0.7), {
            lean: 0.14,
          });
        else if (t < base) {
          const k = smooth((t - 2.2) / (base - 2.2));
          pose = pullUp(
            blendPose(
              standEnd(inner),
              walkCyclePose(inner, passPoint, amount),
              k,
            ),
            1,
            {
              lean: 0.14 * (1 - k),
              back: 0.72 * k,
            },
          );
          tilt = 1.8 * k;
        } else if (t < walkEnd) {
          const k = (t - base) / (walkEnd - base);
          const eased = easeInOut(k);
          const back = 1 - smooth((k - 0.8) / 0.2);
          pose = pullUp(
            walkCyclePose(inner, passPoint - (steps / 2) * eased, amount),
            1,
            {
              back:
                (0.5 + 0.12 * Math.cos(steps * eased * Math.PI * 2)) * back +
                0.1,
            },
          );
          const look =
            steps > 3
              ? envelope(t - base - (walkEnd - base) * 0.38, 1.15, 0.3, 0.35)
              : 0;
          pose = { ...pose, yaw: 2 * look, tip: pose.tip + 0.12 * look };
          tilt = 4.5 * lerp(0.4, 1, smooth((t - base) / 0.6));
        } else if (t < settleEnd) {
          const k = smooth((t - walkEnd) / (settleEnd - walkEnd));
          pivot = 0.5 * k;
          tilt = 4.5;
          pose = blendPose(
            pullUp(walkCyclePose(inner, passPoint - steps / 2, amount), 1, {
              back: 0.1,
            }),
            pullUp(standEnd(haulX), 1, { up: tiltDate(tilt, pivot) }),
            k,
          );
        } else {
          pivot = 0.5;
          tilt =
            t < rise
              ? 4.5
              : t < tiltIn
                ? lerp(4.5, 1.4, easeOut((t - rise) / (tiltIn - rise)))
                : t < turnHead
                  ? 1.4
                  : t < release
                    ? lerp(
                        1.4,
                        0,
                        easeOut((t - turnHead) / (release - turnHead)),
                      )
                    : 0;
          const swing = tiltDate(tilt, pivot);
          const fromH = standEnd(haulX);
          const fromV = standEnd(anchorX);
          const hand: Pt = [
            width - dateWidth + topX,
            surface -
              (pivot * dateWidth - topX) * Math.sin((tilt * Math.PI) / 180),
          ];
          const handFar: [Pt, Pt] = [
            hand,
            [hand[0] - 0.9, hand[1] + grip.top + 1.6],
          ];
          const handNearA: Pt = [hand[0] - 1.4, hand[1] - 1.9];
          const handNearB: Pt = [hand[0] - 2.4, hand[1] + grip.top + 2.8];
          const handMix = (k: number): [Pt, Pt] => [
            mixPt(handFar[0], handNearA, k),
            mixPt(handFar[1], handNearB, k),
          ];
          const leanHold = (t0: number, t1: number, pose: Pose): Pose => {
            const k = envelope(t0, t1, 0.3, 0.25);
            return {
              ...pose,
              lean: pose.lean - 0.04 * k,
              tip: pose.tip + 0.24 * k,
            };
          };
          if (t < standT)
            pose = blendPose(
              pullUp(fromH, 1, { up: swing }),
              fromH,
              smooth((t - settleEnd) / (standT - settleEnd)),
            );
          else if (t < settle2)
            pose = leanHold(t - standT, settle2 - standT, fromH);
          else if (t < settle3)
            pose = walkTransition(t - settle2, haulX, anchorX);
          else if (t < rise)
            pose = hold(
              fromV,
              handFar,
              leanAmt,
              smooth((t - settle3) / (rise - settle3)),
            );
          else if (t < tiltIn)
            pose = hold(
              fromV,
              handFar,
              leanAmt + 0.05 * smooth((t - rise) / (tiltIn - rise)),
            );
          else if (t < tiltOut)
            pose = hold(
              fromV,
              handFar,
              leanAmt + 0.05 * (1 - smooth((t - tiltIn) / (tiltOut - tiltIn))),
            );
          else if (t < turnHead) {
            const k =
              t < turnHead - 0.02
                ? smooth((t - tiltOut) / 0.28)
                : 1 - smooth((t - (turnHead - 0.02)) / 0.02);
            pose = hold(fromV, handMix(k), lerp(leanAmt, 0.05, k));
          } else if (t < release)
            pose = hold(
              fromV,
              handFar,
              leanAmt + 0.04 * smooth((t - turnHead) / (release - turnHead)),
            );
          else if (t < settle4) {
            pose = hold(
              fromV,
              handMix(smooth((t - release) / 0.2)),
              leanAmt,
              1 - smooth((t - release - 0.12) / (settle4 - release - 0.12)),
            );
          } else if (t < finish)
            pose = leanHold(t - settle4, finish - settle4, fromV);
          else pose = dropToLine(anchorX + Q, t - finish + 0.2, gaze);
        }
        const shift =
          t < 2.2 ? far : t < settleEnd ? clamp(gripDistance(pose), 0, far) : 0;
        return { pose, shift, tilt, pivot };
      },
      total: finish + 0.2 + 0.6 + 0.3 + 0.6,
      hauled: release,
      edge: anchorX + Q,
      when: { E: settleEnd, M: finish },
    };
  }

  const spring = (t: number, amp: number) =>
    amp * Math.exp(-3.2 * t) * Math.cos((t * Math.PI * 2) / 0.62);
  const leanHold = (pose: Pose, t0: number, t1: number): Pose => {
    const k = envelope(t0, t1, 0.3, 0.25);
    return { ...pose, lean: pose.lean - 0.04 * k, tip: pose.tip + 0.24 * k };
  };
  const stepOff = (t: number, sit: Pose): Pose =>
    t < 1.25
      ? walkTransition(t, haulX, anchor)
      : t < 2.05
        ? leanHold(standEnd(anchor), t - 1.25, 0.8)
        : dropToLine(edge, t - 1.25 - 0.8 + 0.2, 0);

  if (way === "heave") {
    const liftA = 2.2 + 1.1;
    const liftB = liftA + 1.2;
    const liftWalkEnd = liftB + 0.93 * steps + 0.6;
    const down = liftWalkEnd + 0.5;
    const turn = down + 0.4;
    const finishHeave = turn + 1.3;
    const lift = (t: number) =>
      0.15 * smooth((t - 2.2) / 0.3) +
      (t < liftA
        ? 0.55 * envelope(t - 2.2 - 0.15, liftA - 2.2 - 0.15, 0.35, 0.35)
        : t < liftB
          ? 0.75 * envelope(t - liftA, liftB - liftA, 0.35, 0.35)
          : 0.7 * smooth((t - liftB) / 0.5));
    return {
      at: (t, sit, gaze = 0) => {
        let pose: Pose;
        if (t < 1.5) pose = landOnLine(width, t, sit);
        else if (t < 2.2)
          pose = pullUp(standEnd(inner), smooth((t - 1.5) / 0.7), {
            lean: 0.14,
          });
        else if (t < liftB) {
          const k = lift(t);
          pose = pullUp(standEnd(inner), 1, {
            lean: 0.14 * (1 - k) - 0.24 * k,
            back: 1.05 * k,
            drop: 2.2 * k,
          });
        } else if (t < liftWalkEnd) {
          const k = (t - liftB) / (liftWalkEnd - liftB);
          const eased = easeInOut(k, 0.2);
          const blend = smooth((t - liftB) / 0.5);
          const back = 1 - smooth((k - 0.85) / 0.15);
          pose = pullUp(
            blendPose(
              standEnd(inner),
              walkCyclePose(inner, passPoint - (steps / 2) * eased, amount),
              blend,
            ),
            1,
            {
              lean: -0.18 * back,
              back:
                (0.85 + 0.12 * Math.cos(steps * eased * Math.PI * 2)) * back +
                0.1,
              drop: 1.5 * back,
            },
          );
        } else if (t < down) {
          pose = blendPose(
            pullUp(walkCyclePose(inner, passPoint - steps / 2, amount), 1, {
              back: 0.1,
            }),
            pullUp(standEnd(haulX), 1),
            smooth((t - liftWalkEnd) / (down - liftWalkEnd)),
          );
        } else if (t < turn)
          pose = blendPose(
            pullUp(standEnd(haulX), 1),
            standEnd(haulX),
            smooth((t - down) / (turn - down)),
          );
        else if (t < finishHeave) {
          const base = standEnd(haulX);
          const reach = envelope(
            t - turn - 0.1,
            finishHeave - turn - 0.2,
            0.3,
            0.3,
          );
          const center = headCenter(base);
          pose = {
            ...base,
            lean: base.lean - 0.05 * reach,
            tip: base.tip - 0.12 * reach,
            hands: [
              mixPt(
                base.hands[0],
                [
                  center[0] + 2.6 - 2.2 * smooth((t - turn - 0.4) / 0.5),
                  center[1] - 1.9,
                ],
                reach,
              ),
              base.hands[1],
            ],
            reach: reach > 0.5,
          };
        } else pose = stepOff(t - finishHeave, sit);
        const tilt =
          t < 2.2
            ? 0
            : t < liftB
              ? 1.3 * lift(t)
              : t < down
                ? lerp(1.3, 4.5, smooth((t - liftB) / 0.6))
                : spring(t - down, 4.5);
        const pivot = t < down ? 0 : 0.5 * smooth((t - down) / 0.3);
        const shift =
          t < 2.2 ? far : t < down ? clamp(gripDistance(pose), 0, far) : 0;
        return { pose, shift, tilt, pivot };
      },
      total: finishHeave + 3.75,
      hauled: down + 1.8,
      edge,
      when: { E: liftWalkEnd, M: finishHeave + 1.25 + 0.8 },
    };
  }

  if (way === "tow") {
    const start = standEnd(inner);
    const edgeY = Math.max(low, start.hip[1] + 1.2);
    const stepsTow = Math.max(2, Math.round((inner - anchor) / 14));
    const walkEndTow = 3 + liftTime(stepsTow, 0.82);
    const turn = walkEndTow + 0.95;
    const leanTow = (pose: Pose, gripAmount: number): Pose => ({
      ...pose,
      lean: pose.lean + 0.15 * gripAmount,
      tip: pose.tip - 0.07 * gripAmount,
      hands: [
        mixPt(pose.hands[0], [pose.hip[0] - 5.4, edgeY], gripAmount),
        pose.hands[1],
      ],
    });
    const gripAt = (t: number) =>
      -leanTow(walkTransition(t - 3, -inner, -anchor, stepsTow, 0.82), 1)
        .hands[0][0] -
      grip.gripX -
      (width - dateWidth);
    let release = 3;
    while (release < walkEndTow && gripAt(release) > 3) release += 1 / 60;
    const pull = Math.max(0, gripAt(release));
    const pullTime = clamp(
      (2 * pull) /
        Math.max(4, (gripAt(release - 1 / 60) - gripAt(release)) * 60),
      0.2,
      0.6,
    );
    return {
      at: (t, sit, gaze = 0) => {
        let pose: Pose;
        let flip = false;
        if (t < 1.5) pose = landOnLine(width, t, sit);
        else if (t < 2.05) {
          const k = smooth((t - 1.5) / 0.55);
          pose = {
            ...start,
            lean: start.lean + 0.08 * k,
            hands: [
              start.hands[0],
              mixPt(start.hands[1], [inner + 5.4, edgeY], k),
            ],
          };
        } else if (t < 3) {
          const turned = turnAround(inner, 1, t - 2.05, 0.95);
          const k = smooth(((t - 2.05) / 0.95 - 0.55) / 0.45);
          flip = turned.flip;
          pose = {
            ...turned.pose,
            lean:
              turned.pose.lean +
              (flip ? 0.15 * k : 0.08 * (1 - smooth((t - 2.05) / 0.38))),
            tip: turned.pose.tip - (flip ? 0.07 * k : 0),
            hands: flip
              ? [[-inner - 5.4, edgeY], turned.pose.hands[1]]
              : [turned.pose.hands[0], [inner + 5.4, edgeY]],
          };
        } else if (t < walkEndTow) {
          flip = true;
          pose = leanTow(
            walkTransition(t - 3, -inner, -anchor, stepsTow, 0.82),
            1 - smooth((t - release) / 0.4),
          );
        } else if (t < turn) {
          const turned = turnAround(anchor, -1, t - walkEndTow, 0.95);
          pose = turned.pose;
          flip = turned.flip;
        } else
          pose =
            t < turn + 0.9
              ? leanHold(standEnd(anchor), t - turn, 0.9)
              : dropToLine(edge, t - turn - 0.9 + 0.2, gaze);
        const tilt =
          t < 3
            ? 0
            : t < release
              ? 3.15 * smooth((t - 3) / 0.5)
              : spring(t - release, 3.15);
        const pivot = t < release ? 0 : 0.5 * smooth((t - release) / 0.3);
        return {
          pose,
          shift:
            t < 3
              ? far
              : t < release
                ? clamp(gripAt(t), 0, far)
                : pull * (1 - clamp((t - release) / pullTime, 0, 1)) ** 2,
          tilt,
          pivot,
          flip,
        };
      },
      total: turn + 0.9 + 0.2 + 0.6 + 0.3 + 0.6,
      hauled: release + pullTime + 1.8,
      edge,
      when: { E: release, M: turn },
    };
  }

  if (way === "hand") {
    const walkEndHand = base + 0.6944 * steps + 0.5;
    const turn = walkEndHand + 0.45;
    const down = turn + 0.4;
    const holdHand = (pose: Pose, holdAmount: number, back = 0): Pose => {
      const p = pullUp(pose, holdAmount, { back });
      return { ...p, hands: [p.hands[0], pose.hands[1]] };
    };
    return {
      at: (t, sit, gaze = 0) => {
        let pose: Pose;
        if (t < 1.5) pose = landOnLine(width, t, sit);
        else if (t < 2.2)
          pose = holdHand(standEnd(inner), smooth((t - 1.5) / 0.7));
        else if (t < base) {
          const k = smooth((t - 2.2) / (base - 2.2));
          pose = holdHand(
            blendPose(
              standEnd(inner),
              walkCyclePose(inner, passPoint, amount),
              k,
            ),
            1,
            0.3 * k,
          );
        } else if (t < walkEndHand) {
          const k = (t - base) / (walkEndHand - base);
          const p = holdHand(
            walkCyclePose(
              inner,
              passPoint - (steps / 2) * easeInOut(k),
              amount,
            ),
            1,
            0.3 * (1 - smooth((k - 0.85) / 0.15)),
          );
          const look =
            envelope(t - base - (walkEndHand - base) * 0.2, 1.2, 0.3, 0.35) +
            (steps > 5
              ? envelope(t - base - (walkEndHand - base) * 0.62, 1.2, 0.3, 0.35)
              : 0);
          pose = { ...p, yaw: 2 * look, tip: p.tip + 0.12 * look };
        } else if (t < turn) {
          pose = blendPose(
            holdHand(walkCyclePose(inner, passPoint - steps / 2, amount), 1),
            holdHand(standEnd(haulX), 1),
            smooth((t - walkEndHand) / (turn - walkEndHand)),
          );
        } else if (t < down)
          pose = holdHand(
            standEnd(haulX),
            1 - smooth((t - turn) / (down - turn)),
          );
        else pose = stepOff(t - down, sit);
        const tilt =
          t < 2.2
            ? 0
            : t < base
              ? 1.8 * smooth((t - 2.2) / (base - 2.2))
              : t < turn
                ? 4.5 * lerp(0.4, 0.9, smooth((t - base) / 0.6))
                : spring(t - turn, 4.05);
        const pivot = t < turn ? 0 : 0.5 * smooth((t - turn) / 0.3);
        const shift =
          t < 2.2 ? far : t < turn ? clamp(gripDistance(pose), 0, far) : 0;
        return { pose, shift, tilt, pivot };
      },
      total: down + 3.75,
      hauled: turn + 1.8,
      edge,
      when: { E: walkEndHand, M: down + 1.25 + 0.8 },
    };
  }

  // "far": swing across the whole line and back.
  const farStart = haulX - 15;
  const farSteps = Math.max(3, Math.round((inner - farStart) / 11));
  const farAmount = (inner - farStart) / ((farSteps * cycle.stride) / 2);
  const farWalk = base + 0.62 * farSteps + 0.5;
  const farSettle = farWalk + 0.45;
  const farTurn = farSettle + 0.4;
  const farReach = farTurn + 1.2;
  const farStand = farReach + 0.5;
  const farStep = farStand + liftTime(1, 1.1);
  const farEnd = farStep + 0.4;
  const farLean = (pose: Pose, leanAmount: number): Pose =>
    pullUp(pose, leanAmount, { lean: 0.3, back: -0.35 });
  return {
    at: (t, sit, gaze = 0) => {
      let pose: Pose;
      if (t < 1.5) pose = landOnLine(width, t, sit);
      else if (t < 2.2)
        pose = pullUp(standEnd(inner), smooth((t - 1.5) / 0.7), { lean: 0.14 });
      else if (t < base) {
        const k = smooth((t - 2.2) / (base - 2.2));
        pose = pullUp(
          blendPose(
            standEnd(inner),
            walkCyclePose(inner, passPoint, farAmount),
            k,
          ),
          1,
          { lean: 0.14 * (1 - k), back: 0.72 * k },
        );
      } else if (t < farWalk) {
        const k = (t - base) / (farWalk - base);
        const eased = easeInOut(k);
        const back = 1 - smooth((k - 0.85) / 0.15);
        const p = pullUp(
          walkCyclePose(inner, passPoint - (farSteps / 2) * eased, farAmount),
          1,
          {
            back:
              (0.5 + 0.12 * Math.cos(farSteps * eased * Math.PI * 2)) * back +
              0.1,
          },
        );
        const look = envelope(t - base - 0.5, farWalk - base - 0.5, 0.35, 0.4);
        pose = { ...p, yaw: 2 * look, tip: p.tip + 0.12 * look };
      } else if (t < farSettle) {
        pose = blendPose(
          pullUp(walkCyclePose(inner, passPoint - farSteps / 2, farAmount), 1, {
            back: 0.1,
          }),
          pullUp(standEnd(farStart), 1),
          smooth((t - farWalk) / (farSettle - farWalk)),
        );
      } else if (t < farTurn)
        pose = blendPose(
          pullUp(standEnd(farStart), 1),
          standEnd(farStart),
          smooth((t - farSettle) / (farTurn - farSettle)),
        );
      else if (t < farReach) {
        const reach = envelope(t - farTurn, farReach - farTurn, 0.3, 0.3);
        const basePose = standEnd(farStart);
        const center = headCenter(basePose);
        pose = {
          ...basePose,
          tip: basePose.tip + 0.2 * reach,
          hands: [
            mixPt(
              basePose.hands[0],
              [
                center[0] - 1.2,
                center[1] - 3.2 + 0.5 * Math.sin((t - farTurn) * 11),
              ],
              reach,
            ),
            basePose.hands[1],
          ],
          reach: reach > 0.5,
        };
      } else if (t < farStand)
        pose = farLean(
          standEnd(farStart),
          smooth((t - farReach) / (farStand - farReach)),
        );
      else if (t < farStep)
        pose = farLean(walkTransition(t - farStand, farStart, haulX), 1);
      else if (t < farEnd)
        pose = farLean(
          standEnd(haulX),
          1 - smooth((t - farStep) / (farEnd - farStep)),
        );
      else pose = stepOff(t - farEnd, sit);
      const tilt =
        t < 2.2
          ? 0
          : t < base
            ? 1.8 * smooth((t - 2.2) / (base - 2.2))
            : t < farSettle
              ? 4.5 * lerp(0.4, 1, smooth((t - base) / 0.6))
              : spring(t - farSettle, 4.5);
      const pivot = t < farSettle ? 0 : 0.5 * smooth((t - farSettle) / 0.3);
      const shift =
        t < 2.2
          ? far
          : t < farSettle
            ? clamp(gripDistance(pose), -15, far)
            : t < farStand
              ? -15
              : t < farStep
                ? clamp(-15 + pose.hip[0] - farStart, -15, 0)
                : 0;
      return { pose, shift, tilt, pivot };
    },
    total: farEnd + 3.75,
    hauled: farEnd + 0.1,
    edge,
    when: { E: farWalk, M: farEnd + 1.25 + 0.8 },
  };
}

let chosenWay: WayName | null = null;

export function pickWay(): WayName {
  if (chosenWay) return chosenWay;
  try {
    const raw = localStorage.getItem("man-way");
    const index =
      raw === null
        ? Math.floor(Math.random() * WAY_ORDER.length)
        : (Number(raw) || 0) % WAY_ORDER.length;
    localStorage.setItem("man-way", String(index + 1));
    chosenWay = WAY_ORDER[index];
  } catch {
    chosenWay = WAY_ORDER[0];
  }
  return chosenWay;
}

/* ------------------------------------------------------------------ */
/* The word "New", written beside the latest note                      */
/* ------------------------------------------------------------------ */

const WORD_KERN = [1, 1.35, 1.2];
const WORD_SCALE = 13.5 / NEW_WORD.upm;
const WORD_STROKE = 150 * WORD_SCALE;

export const WORD = (() => {
  let cursor = 0;
  const starts = NEW_WORD.adv.map((advance, i) => {
    const start = cursor;
    cursor += advance * WORD_KERN[i];
    return start * WORD_SCALE;
  });
  const strokes = NEW_WORD.lines.map((line, i) =>
    line.map(([x, y]): Pt => [
      starts[i] + x * WORD_SCALE * WORD_KERN[i],
      -y * WORD_SCALE * WORD_KERN[i],
    ]),
  );
  const cumulative = strokes.map((line) => {
    const lengths = [0];
    for (let i = 1; i < line.length; i++) {
      lengths.push(
        lengths[i - 1] +
          Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]),
      );
    }
    return lengths;
  });
  const lengths = cumulative.map((line) => line[line.length - 1] ?? 0);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const upTo = (index: number, length: number): Pt[] => {
    const line = strokes[index];
    const marks = cumulative[index];
    const points: Pt[] = [line[0]];
    for (let i = 1; i < line.length; i++) {
      if (marks[i] <= length) points.push(line[i]);
      else {
        const k =
          (length - marks[i - 1]) / Math.max(1e-6, marks[i] - marks[i - 1]);
        if (k > 0.01)
          points.push([
            lerp(line[i - 1][0], line[i][0], k),
            lerp(line[i - 1][1], line[i][1], k),
          ]);
        break;
      }
    }
    return points;
  };
  return {
    text: "New",
    size: 13.5,
    starts,
    strokes,
    outlines: NEW_WORD.outlines,
    lengths,
    total,
    wide: cursor * WORD_SCALE + 1,
    took: 0.4 + total / 15 + 0.22 * (strokes.length - 1),
    upTo,
    strokeWidth: WORD_STROKE,
  };
})();

/** The visible part of the word after `amount` units of ink. */
export function wordPath(amount: number): string {
  if (amount <= 0) return "";
  let left = amount;
  let d = "";
  for (let i = 0; i < WORD.strokes.length && left > 0.2; i++) {
    d += polyline(WORD.upTo(i, Math.min(left, WORD.lengths[i])));
    left -= WORD.lengths[i];
  }
  return d;
}

export function wordAt(t: number): { ink: number; tip: Pt; at: number } {
  let local = t - 0.4;
  if (local < 0 || !WORD.strokes.length) {
    return { ink: 0, tip: WORD.strokes[0]?.[0] ?? [0, 0], at: 0 };
  }
  let ink = 0;
  for (let i = 0; i < WORD.strokes.length; i++) {
    const duration = WORD.lengths[i] / 15;
    if (local < duration) {
      const length = WORD.lengths[i] * easeInOut(local / duration, 0.1);
      const points = WORD.upTo(i, length);
      return { ink: ink + length, tip: points[points.length - 1], at: i };
    }
    ink += WORD.lengths[i];
    const last = WORD.strokes[i][WORD.strokes[i].length - 1];
    if (i === WORD.strokes.length - 1) return { ink, tip: last, at: i };
    if (local < 0.22) {
      const k = smooth(local / 0.22);
      const next = WORD.strokes[i + 1][0];
      return {
        ink,
        tip: [
          lerp(last[0], next[0], k),
          lerp(last[1], next[1], k) - 1.3 * Math.sin(Math.PI * k),
        ],
        at: i + local / 0.22,
      };
    }
    local -= 0.22;
  }
  return { ink, tip: [0, 0], at: 0 };
}

/* This mirrors the original: `local` is decremented between strokes. */
const wordClock = (() => {
  const raw = wordAt;
  return (t: number): { ink: number; tip: Pt; at: number } => {
    const local = t - 0.4;
    if (local < 0 || !WORD.strokes.length) return raw(t);
    let left = local;
    let ink = 0;
    for (let i = 0; i < WORD.strokes.length; i++) {
      const duration = WORD.lengths[i] / 15;
      if (left < duration) {
        const length = WORD.lengths[i] * easeInOut(left / duration, 0.1);
        const points = WORD.upTo(i, length);
        return { ink: ink + length, tip: points[points.length - 1], at: i };
      }
      left -= duration;
      ink += WORD.lengths[i];
      const last = WORD.strokes[i][WORD.strokes[i].length - 1];
      if (i === WORD.strokes.length - 1) return { ink, tip: last, at: i };
      if (left < 0.22) {
        const k = smooth(left / 0.22);
        const next = WORD.strokes[i + 1][0];
        return {
          ink,
          tip: [
            lerp(last[0], next[0], k),
            lerp(last[1], next[1], k) - 1.3 * Math.sin(Math.PI * k),
          ],
          at: i + left / 0.22,
        };
      }
      left -= 0.22;
    }
    return { ink, tip: [0, 0] as Pt, at: 0 };
  };
})();

const pencilDir = (x: number, y: number): Pt => {
  const d = Math.hypot(x, y) || 1;
  return [(x / d) * 9.5, (y / d) * 9.5];
};

/* ------------------------------------------------------------------ */
/* The route down to the latest note and back                          */
/* ------------------------------------------------------------------ */

export interface NoteBox {
  top: number;
  base: number;
  grey: number;
  start: number;
  end: number;
}

export interface RouteNote {
  y: number;
  left: number;
  grey: number;
  right: number;
}

export interface Route {
  at: (
    t: number,
    sit: Pose,
    gaze?: number,
  ) => { pose: Pose; ink: number; flip?: boolean };
  total: number;
  route: boolean;
  when: Record<string, number>;
}

export function buildRoute(
  entry: number,
  note: NoteBox,
  prior: RouteNote[] = [],
): Route {
  const targetX = clamp(dateX(entry) + 1.5, note.start + 8, note.end - 9);
  const walkSteps =
    Math.abs(targetX - dateX(entry) - 1.5) > 2
      ? Math.max(1, Math.round(Math.abs(targetX - dateX(entry) - 1.5) / 13))
      : 0;
  const walkFrom = walkSteps ? entry + targetX - dateX(entry) - 1.5 : entry;
  const walkLeft = walkSteps > 0 && walkFrom < entry;
  const turnTime = walkLeft ? 0.95 : 0;
  const arriveAt = 1.5 + 2 * turnTime + liftTime(walkSteps);
  const preTime = walkSteps ? arriveAt + 0.2 + 0.6 + 0.3 + 0.6 + 1.4 : 0;
  const seatX = dateX(walkFrom);
  const hipX = seatX + 1.5;
  const endX = note.end;
  const M = (pose: Pose): Pose => translatePose(pose, 0, note.top);

  const perched: Pose = {
    hip: [hipX, 20.5],
    lean: 0.05,
    head: [2.5, 1.3],
    tip: 0.2,
    yaw: 0,
    ankles: [
      [hipX + 1.6, 33.2],
      [hipX - 2.3, 33.8],
    ],
    toes: [1, 0.85],
    hands: [
      [hipX - 0.5, 1],
      [hipX + 0.9, 1],
    ],
    reach: true,
    shut: false,
  };

  const perchedMotion = (t: number): Pose => {
    const sway = 1.2 * Math.exp(-t / 0.8) * Math.sin((t * Math.PI * 2) / 1.1);
    const look = envelope(t - 0.15, 0.95, 0.25, 0.25);
    const settle = smooth((t - 1.05) / 0.3);
    return {
      ...perched,
      hip: [perched.hip[0] + 0.6 * sway, perched.hip[1]],
      lean: perched.lean - 0.05 * sway,
      head: [perched.head[0], perched.head[1] + 0.6 * settle],
      tip: perched.tip + 0.45 * settle,
      yaw: 0.8 * look,
      shut: t > 0.55 && t < 0.65,
      ankles: [
        [perched.ankles[0][0] + 1.7 * sway, perched.ankles[0][1]],
        [
          perched.ankles[1][0] +
            1.2 *
              Math.exp(-t / 0.8) *
              Math.sin(((t - 0.14) * Math.PI * 2) / 1.1) *
              2,
          perched.ankles[1][1],
        ],
      ],
    };
  };

  const settleStand = standEnd(hipX);
  const feet: [Pt, Pt] = [
    [settleStand.ankles[0][0] + 2, -1.5],
    [settleStand.ankles[1][0] - 1.6, -1.5],
  ];
  const hanging: Pose = {
    ...settleStand,
    hip: [hipX, -14.4],
    lean: 0.12,
    tip: 0.3,
    head: [0, 0],
    yaw: 0,
    ankles: feet,
    toes: [0.1, 0.1],
    hands: [
      [hipX + 2.2, -35.8],
      [hipX + 3.6, -36.4],
    ],
    twist: [0, 0],
    reach: true,
  };
  const lowering: Pose = {
    ...hanging,
    reach: false,
    hip: [hipX - 0.4, -6.4],
    lean: 0.52,
    tip: 0.1,
    toes: [0, 0],
    hands: [
      [hipX + 6, -1],
      [hipX - 5.4, -7],
    ],
  };
  const climbHeight = perched.hip[1];
  const targetHeight = note.top + hanging.hip[1];
  const dropIn = (t: number): Pose => {
    const blended = blendPose(
      translatePose(perchedMotion(9), 0, -climbHeight),
      translatePose({ ...hanging, toes: [0.6, 0.6] }, 0, -hanging.hip[1]),
      smooth(t / 0.3),
    );
    return translatePose(
      blended,
      0,
      climbHeight + (targetHeight - climbHeight) * (t / 0.66) ** 2,
    );
  };

  const pencil = pencilDir(4.4, -8.4);
  const cornerX = endX - 12.5;
  const writeSteps =
    Math.abs(cornerX - hipX) > 2.5
      ? Math.max(1, Math.round(Math.abs(cornerX - hipX) / 13))
      : 0;
  const writeX = writeSteps ? cornerX : hipX;
  const writeStand = standEnd(writeX);
  const withPencil = (pose: Pose): Pose => ({
    ...pose,
    hands: [[pose.hip[0] + 3.6, pose.hip[1] + 16.5 - 15.5], pose.hands[1]],
    pencil,
  });
  const crouch: Pose = {
    ...writeStand,
    hip: [writeX + 0.5, -7.2],
    lean: 0.6,
    tip: -0.25,
    hands: [
      [writeX + 7.2, -5.5],
      [writeX + 6.2, -1],
    ],
    pencil: pencilDir(3.5, -2),
  };
  const lyingX = endX - 6.5;
  const lying: Pose = {
    hip: [lyingX, -6.4],
    lean: 1.15,
    pelvis: 1.3,
    head: [-1.2, -1.4],
    tip: -0.2,
    yaw: 0,
    ankles: [
      [lyingX - 9.2, -2],
      [lyingX - 8.4, -2],
    ],
    toes: [1.3, 1.3],
    hands: [
      [lyingX + 8.5, -3.4],
      [lyingX + 9, -0.9],
    ],
    pencil: pencilDir(3.5, -1.2),
    shut: false,
  };
  const writingR = (t: number, e: number): Pose => {
    const angle = -0.12 + 0.13 * Math.sin((e * Math.PI * 2) / 3.6);
    const ankleX = t + 0.9 - 7.5;
    return {
      hip: [t, -2.1],
      lean: 1.3,
      pelvis: 1.52,
      head: [-2.2, -2.4],
      tip: 0,
      yaw: 0,
      ankles: [
        [t - 14.3, -1.5],
        [ankleX + 7.5 * Math.sin(angle), -1.4 - 7.5 * Math.cos(angle)],
      ],
      toes: [1.45, -2 + angle],
      hands: [
        [t + 10.5, -3],
        [t + 5.1, -0.9],
      ],
      pencil: pencilDir(3.6, 3.4),
      shut: false,
    };
  };
  const wordPoint = (p: Pt): Pt => [
    endX + 8 + p[0],
    note.base - note.top + p[1],
  ];
  const writeAnchor = endX + 1;
  const drawingAt = (t: number): Pose => {
    const { tip } = wordClock(t);
    const pose = writingR(writeAnchor, t);
    const point = wordPoint(tip);
    const shoulder: Pt = [
      writeAnchor + 9.7 * Math.sin(pose.lean),
      pose.hip[1] - 9.7 * Math.cos(pose.lean),
    ];
    const dx = point[0] - shoulder[0];
    const dy = point[1] - shoulder[1];
    const bend = lerp(1.35, 2.1, clamp(-dx / 8, 0, 1));
    const angle = lerp(
      bend,
      Math.atan2(dy, Math.max(dx, 0.01)),
      clamp((Math.hypot(dx, dy) - 8) / 12, 0, 1),
    );
    const dir: Pt = [9.5 * Math.cos(angle), 9.5 * Math.sin(angle)];
    return {
      ...pose,
      head: [pose.head[0] + 1.2 * clamp(dx / 14, 0, 1), pose.head[1]],
      hands: [
        [point[0] - dir[0], point[1] - dir[1]],
        [endX - 0.6, -0.9],
      ],
      pencil: dir,
      stretch: 1.5,
    };
  };

  const approachX = Math.max(note.start + 6, writeX - 9);
  const approach = standEnd(approachX);

  const start = 4.61 + 0.2;
  const afterCrouch = start + 0.6;
  const afterStand = afterCrouch + 0.7;
  const afterReach = afterStand + 0.4;
  const afterLift = afterReach + 0.4;
  const afterTurn = afterLift + 0.45;
  const afterPencil = afterTurn + 0.7;
  const afterReady = afterPencil + 0.35;
  const afterRetreat = afterReady + (writeSteps ? liftTime(writeSteps) : 0);
  const afterRise = afterRetreat + 0.5;
  const afterSettle = afterRise + 0.5;
  const afterMove = afterSettle + 0.55;
  const afterWord = afterMove + WORD.took;
  const afterLook = afterWord + 0.9;
  const afterLiftBody = afterLook + 0.5;
  const afterSit = afterLiftBody + 0.5;
  const afterFold = afterSit + 0.6;
  const afterWalk = afterFold + liftTime(1);
  const afterApproach = afterWalk + 1.1;
  const afterSettle2 = afterApproach + 0.4;
  const afterStandAgain = afterSettle2 + 0.4;

  const segments: {
    span: number;
    at: (t: number) => { pose: Pose; flip?: boolean };
  }[] = [];
  let routeX = walkFrom;
  let routeDir = 1;

  const addTurn = (z: number) => {
    const from = routeX;
    const dir = routeDir;
    segments.push({
      span: 0.8,
      at: (t) => {
        const turned = turnAround(from, dir, t, 0.8);
        return { pose: translatePose(turned.pose, 0, z), flip: turned.flip };
      },
    });
    routeDir = -dir;
  };
  const travelTo = (z: number, x: number) => {
    const delta = x - routeX;
    if (Math.abs(delta) <= 0.5) return;
    if (delta * routeDir < -16) addTurn(z);
    const from = routeX;
    const dir = routeDir;
    const stepsTo = Math.max(1, Math.round(Math.abs(delta) / 14));
    segments.push({
      span: liftTime(stepsTo, 0.64),
      at: (t) => ({
        pose: translatePose(
          walkTransition(t, from * dir, x * dir, stepsTo, 0.64),
          0,
          z,
        ),
        flip: dir < 0,
      }),
    });
    routeX = x;
  };

  const boxes = [
    { left: note.start, grey: note.grey, right: note.end },
    ...prior,
  ];
  const bestSpot = (dir: number): { x: number; score: number } | null => {
    let best: { x: number; score: number } | null = null;
    for (let x = boxes[0].left + 13; x <= boxes[0].right - 13; x += 1) {
      let valid = true;
      let score = 0;
      for (let i = 0; i < boxes.length && valid; i++) {
        const foot = x + 2.6 * dir * i;
        const next = foot + 2.6 * dir;
        const below = boxes[i + 1];
        if (foot < boxes[i].left + 13 || foot > boxes[i].right - 13)
          valid = false;
        if (below && (next < below.left + 13 || next > below.right - 13))
          valid = false;
        if (foot > boxes[i].grey + 5) score++;
      }
      if (!valid) continue;
      const value =
        10 * score -
        4 * ((x - approachX) * dir < -16 ? 1 : 0) -
        0.02 * Math.abs(x - approachX);
      if (!best || value > best.score) best = { x, score: value };
    }
    return best;
  };
  const spotRight = bestSpot(1);
  const spotLeft = bestSpot(-1);
  const spot =
    spotRight && (!spotLeft || spotRight.score >= spotLeft.score)
      ? { ...spotRight, f: 1 }
      : spotLeft
        ? { ...spotLeft, f: -1 }
        : null;
  const rowLevels = [...prior.map((p) => p.y), 0];
  const rises = rowLevels.map(
    (level, i) => (i ? rowLevels[i - 1] : note.top) - level,
  );
  const routePossible =
    prior.length > 0 && !!spot && rises.every((rise) => rise > 6 && rise < 80);

  segments.push({
    span: 0.9,
    at: (t) => {
      const hold = envelope(t, 0.9, 0.3, 0.25);
      return {
        pose: M({
          ...approach,
          lean: approach.lean - 0.05 * hold,
          tip: approach.tip - 0.6 * hold,
        }),
      };
    },
  });

  if (routePossible && spot) {
    travelTo(note.top, spot.x);
    if (routeDir !== spot.f) addTurn(note.top);
    const rows = [...prior.map((p) => p.y), 0];
    rows.forEach((rowY, i) => {
      const fromX = routeX;
      const dir = routeDir;
      const previous = i ? rows[i - 1] : note.top;
      const rise = previous - rowY;
      segments.push({
        span: 0.22,
        at: () => ({
          pose: translatePose(standEnd(fromX * dir), 0, previous),
          flip: dir < 0,
        }),
      });
      segments.push({
        span: (rise > 36 ? 1.89 : 0.85) + 0.42 + 0.42 + 0.45,
        at: (t) => ({
          pose: translatePose(rowStep(fromX * dir, rise, t), 0, rowY),
          flip: dir < 0,
        }),
      });
      routeX = fromX + 2.6 * dir;
    });
    const lastX = routeX;
    const lastDir = routeDir;
    segments.push({
      span: 0.3,
      at: () => ({ pose: standEnd(lastX * lastDir), flip: lastDir < 0 }),
    });
    travelTo(0, entry - Q);
    if (routeDir < 0) addTurn(0);
  }

  const routeTotal =
    afterStandAgain + segments.reduce((sum, segment) => sum + segment.span, 0);
  const total =
    preTime +
    (routePossible ? routeTotal + 0.2 + 0.6 + 0.3 + 0.6 : afterStandAgain);

  const idle = (t: number, gaze: number): Pose => {
    const block = Math.floor(t / 7);
    const local = t - 7 * block;
    const kind = block < 1 ? -1 : Math.floor(3 * fnvValue(`stood${block}`));
    const look = kind === 0 ? envelope(local - 1, 3.6) : 0;
    const tip = kind === 1 ? envelope(local - 1, 3.2) : 0;
    const blink =
      Math.floor(12 * local) ===
      Math.floor(12 * (2 + 3 * fnvValue(`blinks${block}`)));
    return {
      ...approach,
      tip: approach.tip + 0.3 * tip,
      yaw: 0.8 * Math.max(look, gaze),
      shut: blink,
    };
  };

  const at = (
    t: number,
    sit: Pose,
    gaze = 0,
  ): { pose: Pose; ink: number; flip?: boolean } => {
    if (t >= total && !routePossible)
      return { pose: M(idle(t - total, gaze)), ink: WORD.total };
    let seated = sit;
    if (walkSteps) {
      if (t < 1.5) return { pose: landOnLine(entry, t, sit), ink: -1 };
      if (turnTime) {
        if (t < 1.5 + turnTime) {
          const turned = turnAround(entry, 1, t - 1.5, turnTime);
          return { pose: turned.pose, ink: -1, flip: turned.flip };
        }
        if (t < 1.5 + turnTime + liftTime(walkSteps)) {
          return {
            pose: walkTransition(
              t - 1.5 - turnTime,
              -(entry - Q),
              -(walkFrom - Q),
              walkSteps,
            ),
            ink: -1,
            flip: true,
          };
        }
        if (t < arriveAt) {
          const turned = turnAround(
            walkFrom,
            -1,
            t - 1.5 - turnTime - liftTime(walkSteps),
            turnTime,
          );
          return { pose: turned.pose, ink: -1, flip: turned.flip };
        }
        seated = dropToLine(walkFrom, preTime - arriveAt + 0.2, 0);
        if (t < preTime)
          return { pose: dropToLine(walkFrom, t - arriveAt + 0.2, 0), ink: -1 };
      } else {
        if (t < 1.5 + liftTime(walkSteps))
          return {
            pose: walkTransition(t - 1.5, entry - Q, walkFrom - Q, walkSteps),
            ink: -1,
          };
        seated = dropToLine(
          walkFrom,
          preTime - 1.5 - liftTime(walkSteps) + 0.2,
          0,
        );
        if (t < preTime)
          return {
            pose: dropToLine(walkFrom, t - 1.5 - liftTime(walkSteps) + 0.2, 0),
            ink: -1,
          };
      }
    }
    const d = t - preTime;
    const baseSeated: Pose = {
      ...seated,
      lean: 0.3,
      pelvis: 0.3,
      tip: 0.45,
      head: [0.6, 0.4],
      yaw: 0,
      shut: false,
      hands: [
        [seatX + 2.4, -1.9],
        [seatX - 2.6, -1.9],
      ],
    };
    let pose: Pose;
    let ink = -1;
    if (d < 0.9) pose = blendPose(seated, baseSeated, smooth(d / 0.6));
    else if (d < 2.15)
      pose = blendPose(baseSeated, perched, smooth((d - 0.9) / 1.25));
    else if (d < 3.95) pose = perchedMotion(d - 2.15);
    else if (d < 4.61) pose = dropIn(d - 3.95);
    else if (d < start)
      pose = M(
        blendPose(hanging, lowering, easeOut((d - 4.61) / (start - 4.61))),
      );
    else if (d < afterCrouch)
      pose = M({
        ...lowering,
        tip: lerp(0.1, -0.32, smooth((d - start - 0.15) / 0.3)),
      });
    else if (d < afterStand)
      pose = M(
        blendPose(
          { ...lowering, tip: -0.32 },
          settleStand,
          smooth((d - afterCrouch) / (afterStand - afterCrouch)),
        ),
      );
    else if (d < afterReach) pose = M(settleStand);
    else if (d < afterLift)
      pose = M(
        blendPose(
          settleStand,
          {
            ...settleStand,
            lean: settleStand.lean - 0.03,
            hands: [[hipX - 1.6, -15.2], settleStand.hands[1]],
          },
          smooth((d - afterReach) / (afterLift - afterReach)),
        ),
      );
    else if (d < afterTurn) {
      const k = smooth((d - afterLift) / (afterTurn - afterLift));
      pose = M({
        ...settleStand,
        tip: settleStand.tip + 0.14 * k,
        hands: [
          [lerp(hipX - 1.6, hipX + 4.4, k), lerp(-15.2, -19.2, k)],
          settleStand.hands[1],
        ],
        pencil: pencilDir(lerp(1.6, 1, k), lerp(-3.2, -4.9, k)),
      });
    } else if (d < afterPencil) {
      pose = M(
        blendPose(
          {
            ...settleStand,
            tip: settleStand.tip + 0.14,
            hands: [[hipX + 4.4, -19.2], settleStand.hands[1]],
            pencil: pencilDir(1, -4.9),
          },
          withPencil(settleStand),
          smooth((d - afterTurn) / (afterPencil - afterTurn)),
        ),
      );
    } else if (d < afterReady)
      pose = M(
        withPencil(walkTransition(d - afterPencil, hipX, writeX, writeSteps)),
      );
    else if (d < afterRetreat)
      pose = M(
        blendPose(
          withPencil(writeStand),
          crouch,
          smooth((d - afterReady) / (afterRetreat - afterReady)),
        ),
      );
    else if (d < afterRise)
      pose = M(
        blendPose(
          crouch,
          lying,
          smooth((d - afterRetreat) / (afterRise - afterRetreat)),
        ),
      );
    else if (d < afterSettle)
      pose = M(
        blendPose(
          lying,
          drawingAt(0),
          smooth((d - afterRise) / (afterSettle - afterRise)),
        ),
      );
    else if (d < afterMove) {
      pose = M(drawingAt(d - afterSettle));
      ink = wordClock(d - afterSettle).ink;
    } else {
      ink = WORD.total;
      const written = drawingAt(WORD.took);
      const lift = {
        ...writingR(written.hip[0], WORD.took),
        head: [-2.6, -3] as Pt,
        tip: -0.12,
        hands: [[written.hip[0] + 15, -2.4], written.hands[1]] as [Pt, Pt],
        pencil: pencilDir(3.8, 1.3),
      };
      if (d < afterWord)
        pose = M(
          blendPose(
            written,
            {
              ...lift,
              ankles: writingR(written.hip[0], d - afterSettle).ankles,
              toes: writingR(written.hip[0], d - afterSettle).toes,
            },
            smooth((d - afterMove) / 0.35),
          ),
        );
      else if (d < afterLook)
        pose = M(
          blendPose(
            {
              ...lift,
              ankles: writingR(written.hip[0], afterWord - afterSettle).ankles,
            },
            lying,
            smooth((d - afterWord) / (afterLook - afterWord)),
          ),
        );
      else if (d < afterLiftBody)
        pose = M(
          blendPose(
            lying,
            crouch,
            smooth((d - afterLook) / (afterLiftBody - afterLook)),
          ),
        );
      else if (d < afterSit)
        pose = M(
          blendPose(
            crouch,
            withPencil(writeStand),
            smooth((d - afterLiftBody) / (afterSit - afterLiftBody)),
          ),
        );
      else if (d < afterFold)
        pose = M(
          withPencil(walkTransition(d - afterSit, writeX, approachX, 1)),
        );
      else if (d < afterWalk) {
        const k = envelope(d - afterFold, afterWalk - afterFold, 0.3, 0.25);
        pose = M(
          withPencil({
            ...approach,
            lean: approach.lean - 0.04 * k,
            tip: approach.tip + 0.34 * k,
          }),
        );
      } else if (d < afterApproach) {
        pose = M(
          blendPose(
            withPencil(approach),
            {
              ...approach,
              hands: [[approachX - 1.6, -15.2], approach.hands[1]],
              pencil: pencilDir(1.6, -3.2),
            },
            smooth((d - afterWalk) / (afterApproach - afterWalk)),
          ),
        );
      } else if (d < afterSettle2) {
        pose = M({
          ...approach,
          hands: [[approachX - 1.6, -15.2], approach.hands[1]],
        });
      } else if (d < afterStandAgain)
        pose = M(
          blendPose(
            {
              ...approach,
              hands: [[approachX - 1.6, -15.2], approach.hands[1]],
            },
            approach,
            smooth((d - afterSettle2) / (afterStandAgain - afterSettle2)),
          ),
        );
      else if (d < routeTotal && routePossible) {
        let local = d - afterStandAgain;
        let index = 0;
        while (index < segments.length - 1 && local >= segments[index].span)
          local -= segments[index++].span;
        const frame = segments[index].at(Math.min(local, segments[index].span));
        return { pose: frame.pose, ink, flip: frame.flip };
      } else pose = dropToLine(entry, d - routeTotal + 0.2, gaze);
    }
    return { pose, ink };
  };

  return {
    at,
    total,
    route: routePossible,
    when: {
      MOVE: preTime,
      A: 0.9,
      B: 1.65,
      C: 2.15,
      D: 2.15,
      F0: 3.95,
      F: 4.61,
      G: start,
      G1: afterCrouch,
      H: afterStand,
      P1: afterReach,
      P2: afterLift,
      P3: afterTurn,
      P4: afterPencil,
      I: afterRetreat,
      J1: afterRise,
      J2: afterSettle,
      J3: afterMove,
      K: afterWord,
      L0: afterLook,
      L1: afterLiftBody,
      L2: afterSit,
      L3: afterFold,
      L4: afterWalk,
      L5: afterApproach,
      L6: afterSettle2,
      L7: afterStandAgain,
      RISE: afterStandAgain + segments.reduce((sum, s) => sum + s.span, 0),
      V1: routeTotal,
    },
  };
}

function fnvValue(seed: string): number {
  return fnv(seed)();
}

/* ------------------------------------------------------------------ */
/* The butterfly and the paper plane                                   */
/* ------------------------------------------------------------------ */

export interface Bit {
  d: string;
  x: number;
  y: number;
  turn?: number;
  flip?: boolean;
  line?: boolean;
  still?: boolean;
}

export interface BitFrame {
  bits: Bit[];
  at: Pt | null;
  fade: number;
}

const NO_BITS: BitFrame = { bits: [], at: null, fade: 0 };
const BIT_NAMES = ["butterfly", "plane"] as const;
const FLAP_STEPS = FLAP;
const quantize = (v: number) => Math.round(4 * v) / 4;

const wingPath = (flap: number, side: number): string =>
  polyline(
    curve(
      WING.map(([x, y]) =>
        add([0, -0.3], rot([y * side, -x], side * (0.14 + 1.2 * flap))),
      ),
      3,
      true,
    ),
  );

function butterflyAt(t: number, at: Pt, width: number): BitFrame {
  if (t > 17.8) return NO_BITS;
  const rest: Pt = [at[0] - 0.6, at[1] - 1.7];
  const start: Pt = [width + 6, -31];
  const fly = (progress: number, clock: number, amp: number): Pt => {
    const k = easeInOut(progress, 0.3);
    const flutter = (1 - k) ** 0.8 * Math.min(1, 5 * k);
    return [
      lerp(start[0], rest[0], k) +
        flutter * (7 * Math.sin(2.1 * clock + 0.4) + 3 * Math.sin(5.3 * clock)),
      lerp(start[1], rest[1], k) -
        amp * Math.sin(Math.PI * k) +
        flutter * (5 * Math.sin(3.3 * clock + 1) + 2.4 * Math.sin(7.1 * clock)),
    ];
  };
  const frame = Math.round(12 * t);
  let pos: Pt;
  let flap: number;
  let face = true;
  if (t < 5.2) {
    pos = fly(t / 5.2, t, 9);
    flap = FLAP_STEPS[frame % 4];
  } else if (t < 13.2) {
    const local = t - 5.2;
    pos = rest;
    flap =
      Math.round(
        0.85 *
          (envelope(local - 1.6, 2.2, 0.5, 0.5) +
            envelope(local - 5, 1.8, 0.4, 0.5)) *
          4,
      ) / 4;
  } else {
    const local = t - 5.2 - 8;
    pos = fly(1 - local / 4.6, 20 - local, 13);
    flap = FLAP_STEPS[frame % 4];
    face = false;
  }
  const q: Pt = [quantize(pos[0]), quantize(pos[1])];
  return {
    bits: [
      { d: wingPath(flap, -1), x: q[0], y: q[1], flip: face },
      { d: wingPath(flap, 1), x: q[0], y: q[1], flip: face },
    ],
    at: q,
    fade: smooth((width - 2 - pos[0]) / 14),
  };
}

const planePath = polyline(
  curve([...(PLANE as Pt[]), PLANE[0] as Pt], 3, true),
);
const foldPath = polyline([PLANE[0] as Pt, PLANE[2] as Pt]);

function planeAt(t: number, anchor: number, width: number): BitFrame {
  const land: Pt = [Math.max(8, anchor - 72), -1.9];
  const start: Pt = [width + 8, -52];
  const fly = (progress: number): Pt => {
    const k = clamp(progress, 0, 1);
    return [
      lerp(start[0], land[0] + 4, k),
      lerp(start[1], land[1], k ** 1.5) -
        2.2 * Math.sin(2.3 * Math.PI * k) * (1 - k),
    ];
  };
  let pos: Pt;
  let turn = 0;
  if (t < 4.6) {
    const k = t / 4.6;
    pos = fly(k);
    const after = fly(k + 0.02);
    const before = fly(k - 0.02);
    turn =
      Math.atan2(after[1] - before[1], before[0] - after[0]) *
      (1 - smooth((k - 0.82) / 0.18));
  } else {
    pos = [land[0] + 4 * Math.exp(-(t - 4.6) / 0.22), land[1]];
  }
  const q: Pt = [quantize(pos[0]), quantize(pos[1])];
  const deg = 3 * Math.round((180 * turn) / Math.PI / 3);
  return {
    bits: [
      { d: planePath, x: q[0], y: q[1], turn: -deg, flip: true },
      { d: foldPath, x: q[0], y: q[1], turn: -deg, flip: true, line: true },
    ],
    at: t < 7.8 ? q : null,
    fade: smooth((width - 2 - pos[0]) / 14),
  };
}

export function bitsAt(
  t: number,
  index: number,
  anchor: number,
  width: number,
  delay = 6,
): BitFrame {
  if (t < delay) return NO_BITS;
  const cycle = Math.floor((t - delay) / 44);
  const local = t - delay - 44 * cycle;
  const kind = (i: number) => BIT_NAMES[(index + i) % BIT_NAMES.length];
  const past = Array.from({ length: cycle }, (_, i) => kind(i));
  const kept = past.includes("plane")
    ? planeAt(60, dateX(anchor), width).bits
    : [];
  const current =
    kind(cycle) === "butterfly"
      ? butterflyAt(local, [anchor - 4.6, -2.3], width)
      : planeAt(local, dateX(anchor), width);
  return {
    ...current,
    bits: [...kept.map((bit) => ({ ...bit, still: true })), ...current.bits],
    fade: current.bits.length ? current.fade : 1,
  };
}

let chosenBit: number | null = null;

export function pickBit(force = false): number {
  if (chosenBit === null || force) {
    try {
      chosenBit =
        (Number(localStorage.getItem("man-bit")) || 0) % BIT_NAMES.length;
      localStorage.setItem("man-bit", String(chosenBit + 1));
    } catch {
      chosenBit = ((chosenBit ?? -1) + 1) % BIT_NAMES.length;
    }
  }
  return chosenBit;
}

/* ------------------------------------------------------------------ */
/* Measuring the date so he can grab the line beside it                */
/* ------------------------------------------------------------------ */

function measureGlyph(
  text: string,
  font: string,
  size: number,
): Grip | undefined {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(4.8 * size);
    canvas.height = Math.ceil(5.6 * size);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.font = font.replace(/[\d.]+px/, `${4 * size}px`);
    const baseline = Math.round(4.4 * size);
    ctx.fillText(text.slice(0, 1), 0, baseline);
    const { data, width, height } = ctx.getImageData(
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const row = (y: number): number[] => {
      const out: number[] = [];
      for (let x = 0; x < width; x++)
        if (data[(y * width + x) * 4 + 3] > 96) out.push(x);
      return out;
    };
    let top = -1;
    for (let y = 0; y < height && top < 0; y++) if (row(y).length) top = y;
    if (top < 0 || baseline - top < 12) return;
    const topPixels = Array.from(
      { length: Math.max(1, Math.round((baseline - top) * 0.1)) },
      (_, i) => row(top + i),
    ).flat();
    const middle = row(Math.round((top + baseline) / 2));
    return {
      topX: topPixels.reduce((sum, x) => sum + x, 0) / topPixels.length / 4,
      top: (baseline - top) / 4,
      gripX: (middle.length ? middle[0] : 10) / 4 + 0.8,
    };
  } catch {
    return;
  }
}

/* ------------------------------------------------------------------ */
/* The controller                                                      */
/* ------------------------------------------------------------------ */

export type ManAct = "auto" | "sit" | "arrive";
export type ManInk = "shipped" | "between" | "clean";

export interface ManOptions {
  act?: ManAct;
  ink?: ManInk;
}

const SIT_START = 0.6 + 0.7 + 1.3 + 0.6 + 0.5 + 0.5 + 0.6;
const WALK_SECONDS = walkFilm.frames / 24;
const SIT_OFFSET = SIT_START + 0.35 + WALK_SECONDS + 0.4 + 0.6 + 0.3;
const ARRIVE_OFFSET = SIT_OFFSET + 0.6;
const FIRST_VISIT = ARRIVE_OFFSET + 4.5;

export function mountMan(
  stage: HTMLElement,
  options: ManOptions = {},
): () => void {
  const { act = "auto", ink = "shipped" } = options;
  const head = stage.closest<HTMLElement>(".st-head");
  const rule = head?.querySelector<HTMLElement>(".st-rule");
  const i = stage.querySelector<HTMLElement>("i");
  const svg = stage.querySelector<SVGSVGElement>("[data-man-art]");
  const dateEl = stage.querySelector<HTMLTimeElement>("[data-man-date]");
  const manGroup = svg?.querySelector<SVGGElement>("[data-man]");
  if (!svg || !dateEl || !i || !manGroup) return () => {};

  const slot = dateEl.parentElement;
  const visitGroup = svg.querySelector<SVGGElement>("[data-visit]");
  const bitPaths = Array.from(
    svg.querySelectorAll<SVGPathElement>("path[data-bit]"),
  );
  const parts = new Map<string, SVGPathElement>();
  svg
    .querySelectorAll<SVGPathElement>("path[data-part]")
    .forEach((path) => parts.set(path.dataset.part ?? "", path));

  setInk(ink === "clean" ? 2 : ink === "between" ? 1 : 0);

  const now = new Date();
  const dateText = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
  }).format(now);
  dateEl.textContent = dateText;
  dateEl.dateTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const latestKey = "intro";

  let level = 0;
  try {
    const stored = sessionStorage.getItem("man-sat");
    level =
      stored === "1" || localStorage.getItem("man-new") === latestKey
        ? 2
        : stored === "date"
          ? 1
          : 0;
  } catch {
    level = 0;
  }
  const notify = (value: number) => {
    if (level >= value) return;
    level = value;
    try {
      sessionStorage.setItem("man-sat", value === 2 ? "1" : "date");
      if (value === 2) localStorage.setItem("man-new", latestKey);
    } catch {
      /* private mode */
    }
  };

  let newDay = false;
  try {
    newDay =
      act === "auto" &&
      !reduced &&
      level === 2 &&
      localStorage.getItem("man-day") !== dateText;
  } catch {
    newDay = false;
  }
  let dayStored = false;
  const storeDay = () => {
    if (dayStored) return;
    dayStored = true;
    try {
      localStorage.setItem("man-day", dateText);
    } catch {
      /* private mode */
    }
  };

  const mode: "sit" | "arrive" =
    act === "sit" || reduced || (act === "auto" && level === 2 && !newDay)
      ? "sit"
      : "arrive";
  let skipArrival = act === "auto" && mode === "arrive" && level === 1;

  let width = stage.clientWidth;
  let dateWidth = dateEl.offsetWidth;
  let wayName: WayName = "haul";
  let way = wayLayout(width, dateWidth, 0, undefined, wayName);
  let grip: Grip | undefined;

  const resize = () => {
    width = stage.clientWidth;
    dateWidth = dateEl.offsetWidth;
    const d =
      rule && i
        ? rule.getBoundingClientRect().top - i.getBoundingClientRect().top
        : 0;
    svg.style.width = `${width}px`;
    svg.style.top = `${d - 72}px`;
    const style = getComputedStyle(dateEl);
    grip = measureGlyph(
      dateEl.textContent ?? "",
      `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
      parseFloat(style.fontSize) || 14,
    );
    way = wayLayout(width, dateWidth, -d, grip, wayName);
    const height = 40;
    svg.setAttribute("viewBox", `0 -72 ${Math.max(1, width)} ${72 + height}`);
    svg.style.height = `${72 + height}px`;
    if (reduced) requestAnimationFrame(render);
  };

  const applyBits = (frame: BitFrame) => {
    bitPaths.forEach((path, index) => {
      const bit = frame.bits[index];
      const d = bit?.d ?? "";
      if (path.getAttribute("d") !== d) path.setAttribute("d", d);
      if (!bit) return;
      const transform = `translate(${bit.x} ${bit.y})${bit.turn ? ` rotate(${bit.turn})` : ""}${bit.flip ? " scale(-1 1)" : ""}`;
      if (path.getAttribute("transform") !== transform)
        path.setAttribute("transform", transform);
      if (bit.line) path.dataset.line = "";
      else delete path.dataset.line;
      const opacity =
        "still" in bit ? "" : String(Math.round(8 * frame.fade) / 8);
      if (path.style.opacity !== opacity) path.style.opacity = opacity;
    });
  };

  const setDate = (state: WayPose | number | null) => {
    dateEl.style.visibility = state === null ? "hidden" : "visible";
    const shift = typeof state === "number" || state === null ? 0 : state.shift;
    const tilt = typeof state === "number" || state === null ? 0 : state.tilt;
    const pivot = typeof state === "number" || state === null ? 0 : state.pivot;
    const y = -pivot * dateWidth * Math.sin((tilt * Math.PI) / 180);
    const transform =
      state !== null && state !== 0 && (shift || tilt)
        ? `translate3d(${shift.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${tilt.toFixed(2)}deg)`
        : "";
    if (dateEl.style.transform !== transform)
      dateEl.style.transform = transform;
    const fade = `${clamp(shift, 0, 16).toFixed(1)}px`;
    if (slot && slot.style.getPropertyValue("--fade") !== fade)
      slot.style.setProperty("--fade", fade);
  };

  setDate(mode === "sit" ? 0 : null);

  const bitIndex = pickBit();
  let bitFrame = NO_BITS;
  let clock = 0;
  let last = 0;
  let lastTick = -1;
  let sitState: Pose | null = null;
  let pointer: Pt | null = null;
  let overList = false;
  let lastHead: Pt = [0, 0];
  let lastHip: Pt = [0, 0];
  let lastPose: Pose | null = null;
  let gazeAngle = 0;
  let gazeLean = 0;
  let lookAtYou = 0;
  let lookAlong = 0;
  let notifiedArrival = false;
  const sitOffset = mode === "sit" && !reduced ? 0 : 0;
  if (newDay) clock = Math.max(SIT_OFFSET, ARRIVE_OFFSET - 2.5);

  const render = (time: number) => {
    raf = requestAnimationFrame(render);
    clock += last ? Math.min(0.1, (time - last) / 1000) : 0;
    last = time;
    const arriveTotal = ARRIVE_OFFSET + way.total;
    if (skipArrival) {
      skipArrival = false;
      clock = arriveTotal;
      sitState = sitDown(width, ARRIVE_OFFSET - SIT_OFFSET);
    }
    if (mode === "arrive")
      setDate(
        clock < ARRIVE_OFFSET + 1.5 || !sitState
          ? null
          : clock < ARRIVE_OFFSET + way.hauled
            ? way.at(clock - ARRIVE_OFFSET, sitState)
            : 0,
      );
    const tick = Math.floor(12 * clock);
    if (tick === lastTick) return;
    lastTick = tick;
    const u = tick / 12;
    const edgeX = mode === "arrive" && u < ARRIVE_OFFSET ? width : way.edge;
    if (mode === "arrive" && !notifiedArrival && u > arriveTotal) {
      notifiedArrival = true;
      resize();
    }
    const idle =
      mode === "sit" ||
      (mode === "arrive" &&
        ((u > SIT_OFFSET && u < ARRIVE_OFFSET) || u > arriveTotal));
    const idleClock = reduced ? -1 : mode === "sit" ? u : u - arriveTotal;
    const anchor: Pt = [edgeX - 4.6, -2.3];
    if (lastPose && idle) {
      const [a, b] = [headCenter(lastPose), headCenter(sitPose(edgeX, 3))];
      anchor[0] += a[0] - b[0];
      anchor[1] += a[1] - b[1];
    }
    bitFrame =
      idleClock > 0
        ? bitsAt(idleClock, bitIndex, edgeX, width, level < 0 ? 6 : 2)
        : NO_BITS;
    let targetX = 0;
    let targetY = 0;
    let targetWeight = 0;
    let near = false;
    if (pointer) {
      const rect = svg.getBoundingClientRect();
      targetX = pointer[0] - rect.left - lastHead[0];
      targetY = pointer[1] - rect.top - 72 - lastHead[1];
      const hx = pointer[0] - rect.left - lastHip[0];
      const hy = pointer[1] - rect.top - 72 - lastHip[1];
      near = Math.abs(hx) < 9 && hy > -28 && hy < 18;
      targetWeight = overList
        ? 1
        : 1 - smooth((Math.hypot(targetX, targetY) - 110) / 110);
    }
    if (targetWeight < 0.5 && bitFrame.at && idle && !near) {
      targetX = bitFrame.at[0] - lastHead[0];
      targetY = bitFrame.at[1] - lastHead[1];
      targetWeight = bitFrame.fade;
    }
    let gazeTarget = 0;
    let leanTo = false;
    if (targetWeight > 0) {
      leanTo = idle && !near && targetX < -6 && targetWeight > 0.5;
      if (targetX > -6 || leanTo) {
        gazeTarget =
          clamp(
            Math.atan2(targetY, Math.max(6, Math.abs(targetX))),
            -0.75,
            0.85,
          ) * targetWeight;
      }
    }
    gazeAngle += (gazeTarget - gazeAngle) * 0.4;
    if (Math.abs(gazeTarget - gazeAngle) < 0.02) gazeAngle = gazeTarget;
    lookAlong = clamp(lookAlong + (leanTo ? 0.5 : -0.5), 0, 2);
    lookAtYou = clamp(lookAtYou + (near ? 0.34 : -0.25), 0, 1);

    let pose: Pose;
    let flip = false;
    let clip = false;
    if (mode === "arrive") {
      if (u < SIT_OFFSET) pose = climbUp(u, width);
      else if (u < ARRIVE_OFFSET) {
        sitState = sitDown(width, u - SIT_OFFSET, smooth(lookAtYou));
        pose = sitState;
      } else {
        const frame = way.at(
          u - ARRIVE_OFFSET,
          sitState ?? (sitState = sitDown(width, ARRIVE_OFFSET - SIT_OFFSET)),
          smooth(lookAtYou),
        );
        pose = frame.pose;
        flip = !!frame.flip;
      }
      clip = u < SIT_START - 0.6;
      if (u >= arriveTotal) storeDay();
      if (u >= arriveTotal) notify(1);
      if (u > arriveTotal + 1) notify(2);
    } else {
      pose = sitPose(edgeX, u + 3 + sitOffset, smooth(lookAtYou));
    }

    if (mode !== "arrive" || u > SIT_START) {
      const calm = 1 - (pose.calm ?? 0);
      const add = gazeAngle * calm;
      pose = {
        ...pose,
        tip: pose.tip + add,
        yaw: Math.max(pose.yaw, lookAlong * calm),
        head: [
          pose.head[0] + (lookAlong > 1 ? -0.4 : 0.4) * Math.abs(add),
          pose.head[1] + 0.5 * add,
        ],
      };
    }
    const face = headCenter(pose);
    lastHead = flip ? [-face[0], face[1]] : face;
    lastHip = [flip ? -pose.hip[0] : pose.hip[0], pose.hip[1]];
    lastPose = pose;

    const figure = drawFigure(pose);
    parts.forEach((path, name) => {
      const d = figure[name] ?? "";
      if (path.getAttribute("d") !== d) path.setAttribute("d", d);
    });
    applyBits(bitFrame);
    const clipValue = clip ? "url(#man-above)" : "";
    if (manGroup.getAttribute("clip-path") !== clipValue)
      manGroup.setAttribute("clip-path", clipValue);
    const transform = flip ? "scale(-1 1)" : "";
    if (manGroup.getAttribute("transform") !== transform)
      manGroup.setAttribute("transform", transform);
    if (visitGroup && reduced) cancelAnimationFrame(raf);
  };

  let raf = requestAnimationFrame(render);
  let disposed = false;
  document.fonts?.ready.then(() => {
    if (!disposed) resize();
  });

  const observer = new ResizeObserver(resize);
  observer.observe(stage);

  const onPointer = (event: PointerEvent) => {
    pointer = [event.clientX, event.clientY];
    overList =
      event.target instanceof Element &&
      !!event.target.closest(".st-work a, .st-work li, .st-work button");
  };
  const onLeave = () => {
    pointer = null;
    overList = false;
  };
  resize();
  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("resize", resize);
  document.documentElement.addEventListener("pointerleave", onLeave);

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    observer.disconnect();
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("resize", resize);
    document.documentElement.removeEventListener("pointerleave", onLeave);
  };
}
