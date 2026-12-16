/* CSS easings as numbers: the keywords as cubic-beziers, a cubic-bezier() read from text, and a curve sampled
 * PARAMETRICALLY at 16 even t (x the position, y the progress), so any cubic-bezier works with no x→t solve. The
 * bezier and motion editors read them, and a gradient eases through the samples (gradient-css.ts). No DOM. */

/** cubic-bezier control points [x1, y1, x2, y2]. */
export type Bez = [number, number, number, number];

// The CSS easing keywords as cubic-beziers. Null-prototype, so "constructor" can't read a function off
// Object.prototype.
export const KEYWORDS: Record<string, Bez> = Object.assign(Object.create(null), {
  ease: [0.25, 0.1, 0.25, 1],
  "ease-in": [0.42, 0, 1, 1],
  "ease-out": [0, 0, 0.58, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
});
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const SAMPLES = 15; // 16 per segment, Larsen's count; the joins vanish

/** Bezier control points, or null for linear and anything unrecognized (bad input degrades to a
 *  straight blend). x1/x2 clamp into [0,1] as CSS requires; y may overshoot. */
export function parseEasing(e: unknown): Bez | null {
  if (typeof e !== "string") return null;
  const s = e.trim().toLowerCase();
  if (KEYWORDS[s]) return KEYWORDS[s];
  const m = /^cubic-bezier\(([^()]*)\)$/.exec(s);
  if (!m) return null;
  const n = m[1].split(",").map((x) => (x.trim() ? Number(x) : NaN)); // an empty field is NaN, not Number("") → 0
  if (n.length !== 4 || !n.every(Number.isFinite)) return null;
  return [clamp01(n[0]), n[1], clamp01(n[2]), n[3]];
}

/** The curve at 16 even t: [x, y] pairs, y clamped to [0,1] since it becomes a color-mix percentage. */
export function easingSamples(b: Bez): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let k = 0; k <= SAMPLES; k++) {
    const t = k / SAMPLES,
      u = 1 - t,
      p1 = 3 * u * u * t,
      p2 = 3 * u * t * t,
      p3 = t * t * t;
    out.push([p1 * b[0] + p2 * b[2] + p3, clamp01(p1 * b[1] + p2 * b[3] + p3)]);
  }
  return out;
}
