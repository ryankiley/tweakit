/* A CSS gradient, read and written: the color control's gradient as its editor holds it. Part of the color control's
 * chunk.
 * It reads `linear-`, `radial-` and `conic-gradient()` as Figma, devtools and a stylesheet write them, with or without
 * a `background:` in front or a second layer behind: `to` a side or a corner (a corner as its 45° on a square box), an
 * angle in any unit, `in <space>` and a hue method, a conic's `from`, `at` a position in percent or keywords, a radial's shape and size,
 * any color the picker takes (names too), one position or two per stop, and stops with none. What it can't hold reads
 * as CSS's default: a position in px or calc() is placed as if it had none, a stop past either end is brought to it,
 * and a color hint is skipped. A repeating gradient, or a stop whose color the picker can't read (a var()), isn't
 * read at all: null. A gradient as 0.7 saved it, an object of stops, reads as the linear gradient it was.
 * It writes one function, the space always named, each stop at its place. An easing is written out as stops, as
 * Larsen's "easing gradients" are, since the eye reads a straight blend's ends as an edge and no browser eases a
 * gradient itself (csswg-drafts#1332): 14 samples of the curve between each pair, each a color-mix in the gradient's
 * space. Read back, those are the easing again. */
import { clamp } from "./shared.js";
import { isColor } from "./controls/color.js";
import { KEYWORDS, easingSamples } from "./heavy.js";

/** Any number of degrees as one turn's: 370 is 10, −1 is 359. */
const turn = (v: number) => ((v % 360) + 360) % 360;

/** A color stop: a CSS color at a place along the gradient, 0 to 1. */
export type Stop = { color: string; pos: number };
/** How a gradient blends between neighbouring stops: CSS's own straight blend, or a CSS easing keyword. */
export type Easing = "linear" | "ease" | "ease-in" | "ease-out" | "ease-in-out";
/** A gradient as the editor holds it. */
export interface Gradient {
  kind: "linear" | "radial" | "conic";
  /** Two at least, in order. */
  stops: Stop[];
  /** The CSS `<color-interpolation-method>` it blends through: `oklch`, `srgb`, `display-p3` and the like. */
  interpolation: string;
  /** The way round the hue wheel when it isn't the shorter: `longer`, `increasing` or `decreasing`. Written only in a
   *  space that has a hue. */
  hue?: string;
  easing: Easing;
  /** Degrees as CSS counts them, 0 up and clockwise: a linear gradient's direction, or where a conic one starts. With
   *  none, the kind's own (facing()). */
  angle?: number;
  /** A radial or conic gradient's center, in percent of the box. */
  center: { x: number; y: number };
  /** A radial gradient's ending shape, when it isn't an ellipse. */
  shape?: "circle";
  /** A radial gradient's size as CSS words it: `closest-side` and the like, or one or two lengths in px or %. */
  size?: string;
}

// null-prototype: "constructor" is no keyword
const table = <T>(o: Record<string, T>): Record<string, T> => Object.assign(Object.create(null), o);
const HEAD = /(repeating-)?(linear|radial|conic)-gradient\(/i,
  NUM = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)`,
  ANGLE = new RegExp(`^(${NUM})(deg|grad|rad|turn)?$`),
  PERCENT = new RegExp(`^${NUM}%$`),
  UNIT = table({ deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 }),
  SIDE = table<[number, number]>({ top: [0, 1], bottom: [0, -1], left: [-1, 0], right: [1, 0] }),
  AT = table({ left: 0, top: 0, center: 50, right: 100, bottom: 100 }),
  // the spaces the editor blends in; another (`in xyz`) reads as if none were named
  SPACE = /^(?:srgb|hsl|hwb|oklch|oklab|lch|lab|display-p3|rec2020)$/,
  // CSS blends these in sRGB when a gradient names no space, and anything newer in Oklab
  LEGACY = /^(?:#|rgba?\(|hsla?\(|hwb\(|[a-z]+$)/i,
  POLAR = /^(?:hsl|hwb|lch|oklch)$/,
  HUE = /^(?:longer|increasing|decreasing)$/,
  MIX = /^color-mix\((.*)\)$/i,
  // A radial gradient's size as CSS takes it: an extent keyword, or one or two lengths in px or %.
  RADIAL_SIZE =
    /^(?:(?:closest|farthest)-(?:side|corner)|(?:\d+\.?\d*|\.\d+)(?:px|%)(?: (?:\d+\.?\d*|\.\d+)(?:px|%))?)$/;

// `s` cut at each top-level comma, or at each run of spaces: parentheses nest
const cut = (s: string, commas?: boolean) => {
  const out: string[] = [];
  let depth = 0,
    cur = "";
  for (const ch of s + (commas ? "," : " ")) {
    depth += ch === "(" ? 1 : ch === ")" ? -1 : 0;
    if (!depth && (commas ? ch === "," : /\s/.test(ch))) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  return out;
};
// an angle in degrees: a bare 0, or a number with its unit; NaN otherwise
const degrees = (t = "") => {
  const m = ANGLE.exec(t);
  return m && (m[2] || !+m[1]) ? +m[1] * UNIT[m[2] || "deg"] : NaN;
};
const percent = (t: string) => (PERCENT.test(t) ? parseFloat(t) : NaN);
// a stop's place as a fraction: a percentage, or round a conic an angle; NaN for what only a box could size
const place = (t: string, conic: boolean) =>
  t === "0" ? 0 : conic && !t.endsWith("%") ? degrees(t) / 360 : percent(t) / 100;

// a stop as read: one of an easing's samples carries the two colors it mixes and how far along, [from, to, progress]
type Read = Stop & { mix?: [string, string, number] };
const near = (a: number, b: number, by: number) => Math.abs(a - b) < by;

function parseGradient(css: unknown): Gradient | null {
  // What a panel persisted under 0.7, or a preset from then, still holds: { stops: [{ color, pos }], interpolation,
  // easing }, drawn left to right.
  const old = css as { stops?: unknown; interpolation?: unknown; easing?: unknown } | null;
  if (old && typeof old === "object" && Array.isArray(old.stops)) {
    const stops = (old.stops as Stop[])
        .filter((s) => s && typeof s.color == "string" && isColor(s.color) && Number.isFinite(s.pos))
        .map((s) => ({ color: s.color.trim(), pos: clamp(s.pos, 0, 1) }))
        .sort((a, b) => a.pos - b.pos),
      [space, hue] = String(old.interpolation).toLowerCase().split(" ");
    if (stops.length < 2) return null;
    const g: Gradient = {
      kind: "linear",
      stops,
      interpolation: SPACE.test(space) ? space : "oklch",
      easing: Object.keys(KEYWORDS).includes(old.easing as string) ? (old.easing as Easing) : "linear",
      center: { x: 50, y: 50 },
    };
    if (HUE.test(hue)) g.hue = hue;
    return g;
  }
  const m = typeof css === "string" && HEAD.exec(css);
  if (!m || m[1]) return null;
  const text = css as string,
    start = m.index + m[0].length;
  let end = start;
  for (let depth = 1; depth; end++) {
    if (end >= text.length) return null; // never closed
    depth += text[end] === "(" ? 1 : text[end] === ")" ? -1 : 0;
  }
  const parts = cut(text.slice(start, end - 1), true),
    kind = m[2].toLowerCase() as "linear" | "radial" | "conic",
    conic = kind === "conic",
    out: Gradient = { kind, stops: [], interpolation: "", easing: "linear", center: { x: 50, y: 50 } };
  if (kind !== "radial") out.angle = conic ? 0 : 180; // CSS's own: from the top, or top to bottom

  // What comes before the stops, if the first part holds no color: the direction, the center, the space.
  let space = "";
  const pre = cut(parts[0] || "").map((w) => w.toLowerCase());
  if (pre.length && !cut(parts[0]).some(isColor)) {
    if (/\(/.test(parts[0])) return null; // a first stop it can't read (a var()), not a direction
    parts.shift();
    const size: string[] = [];
    for (let k = 0; k < pre.length; k++) {
      const w = pre[k];
      if (w === "in") {
        space = pre[++k] || "";
        if (pre[k + 2] === "hue") {
          if (HUE.test(pre[k + 1])) out.hue = pre[k + 1]; // `shorter` is CSS's own, and goes unsaid
          k += 2;
        }
      } else if (w === "to") {
        let x = 0,
          y = 0;
        for (; SIDE[pre[k + 1]]; k++) {
          x += SIDE[pre[k + 1]][0];
          y += SIDE[pre[k + 1]][1];
        }
        if (x || y) out.angle = turn((Math.atan2(x, y) * 180) / Math.PI);
      } else if (w === "from") out.angle = turn(degrees(pre[++k]) || 0);
      else if (w === "at") {
        let a = pre[++k] || "center",
          b = pre[k + 1] && pre[k + 1] !== "in" ? pre[++k] : "center";
        if (/^(?:top|bottom)$/.test(a) || /^(?:left|right)$/.test(b)) [a, b] = [b, a];
        const n = (t: string) => (Number.isFinite(AT[t] ?? percent(t)) ? (AT[t] ?? percent(t)) : 50);
        out.center = { x: n(a), y: n(b) };
      } else if (kind === "linear") {
        if (Number.isFinite(degrees(w))) out.angle = turn(degrees(w));
      } else if (w === "circle") out.shape = w;
      else if (w !== "ellipse") size.push(w);
    }
    if (kind === "radial" && RADIAL_SIZE.test(size.join(" "))) out.size = size.join(" "); // one CSS would take
  }

  // The stops: a color with no place, one or two. A part with only a place is a hint between two stops, skipped.
  let stops: Read[] = [];
  for (const part of parts) {
    const words = cut(part),
      c = words.findIndex((w) => MIX.test(w) || isColor(w));
    if (c < 0) {
      if (words.length === 1 && stops.length && Number.isFinite(place(words[0].toLowerCase(), conic))) continue;
      return null;
    }
    const at = words.filter((_, k) => k !== c).map((w) => place(w.toLowerCase(), conic)),
      [, from, to] = cut(MIX.exec(words[c])?.[1] || "", true),
      [color, share] = cut(to || ""),
      stop: Read = { color: words[c], pos: at.length ? at[0] : NaN };
    if (share) stop.mix = [from, color, percent(share) / 100];
    stops.push(stop);
    if (at.length > 1) stops.push({ color: words[c], pos: at[1] });
  }
  if (!stops.length) return null;
  if (stops.length < 2) stops.push({ ...stops[0] }); // one stop is a solid fill
  // CSS's fix-up: the ends default to 0 and 1, a place behind an earlier one moves up to it, and a run with none is
  // spread evenly between its neighbours.
  const last = stops.length - 1;
  if (!Number.isFinite(stops[0].pos)) stops[0].pos = 0;
  if (!Number.isFinite(stops[last].pos)) stops[last].pos = 1;
  for (let a = 1; a <= last; a++) {
    let b = a;
    while (!Number.isFinite(stops[b].pos)) b++;
    const lo = stops[a - 1].pos,
      hi = (stops[b].pos = Math.max(stops[b].pos, lo));
    for (let k = a; k < b; k++) stops[k].pos = lo + ((hi - lo) * (k - a + 1)) / (b - a + 1);
    a = b;
  }
  // An easing written out reads back as the easing: every mix is one of the 14 between the two stops either side of
  // it, and they follow one keyword's curve. Mixes that aren't that are stops like any other, if the picker reads them.
  // How far its samples sit from a keyword's curve (summed), or NaN when they aren't that curve's.
  const eased = (curve: Array<[number, number]>) => {
    let a = stops[0], // the stop a run of samples starts from
      k = 1, // the sample due next
      off = 0;
    const fits = stops.every((s, i) => {
      if (!s.mix) {
        const whole = k === 1 || k === curve.length - 1; // a run is all 14, or none: a hard edge
        a = s;
        k = 1;
        return whole;
      }
      const b = stops.find((t, j) => j > i && !t.mix),
        span = b ? b.pos - a.pos : 0,
        [x, y] = curve[k++] || [],
        d = Math.abs((s.pos - a.pos) / span - x);
      off += d;
      return (
        span > 0 && s.mix[0] === a.color && s.mix[1] === b!.color && near(s.mix[2], y, 0.002) && d <= 0.02 + 1e-4 / span
      );
    });
    return fits ? off : NaN;
  };
  // The keyword that fits best: between stops a tenth of a percent apart, the places' rounding lets more than one fit.
  let name: string | undefined,
    best = Infinity;
  if (!stops[0].mix)
    for (const n of Object.keys(KEYWORDS)) {
      const off = eased(easingSamples(KEYWORDS[n]));
      if (off < best) [name, best] = [n, off];
    }
  if (name && stops.some((s) => s.mix)) {
    out.easing = name as Easing;
    stops = stops.filter((s) => !s.mix);
  } else if (!stops.every((s) => !MIX.test(s.color) || isColor(s.color))) return null;
  out.stops = stops.map((s) => ({ color: s.color, pos: clamp(s.pos, 0, 1) }));
  out.interpolation = SPACE.test(space) ? space : stops.every((s) => LEGACY.test(s.color)) ? "srgb" : "oklab";
  return out;
}

/** The angle a gradient turns on: its own, or with none left to right, and a conic one from the top. */
const facing = (g: Pick<Gradient, "kind" | "angle">) => g.angle ?? (g.kind === "conic" ? 0 : 90);
const pct = (n: number) => +(n * 100).toFixed(2);
// the space as CSS names it, with the hue's way round where the space has a hue
const blend = (g: Gradient) => g.interpolation + (g.hue && POLAR.test(g.interpolation) ? ` ${g.hue} hue` : "");

function stopList(g: Gradient): string {
  const plain = (s: Stop) => `${s.color} ${pct(s.pos)}%`,
    curve = KEYWORDS[g.easing] && easingSamples(KEYWORDS[g.easing]).slice(1, -1),
    out = [plain(g.stops[0])];
  for (let i = 1; i < g.stops.length; i++) {
    const a = g.stops[i - 1],
      b = g.stops[i],
      span = b.pos - a.pos;
    // Two stops at one position are a hard edge: no samples between. By the places as written: samples that print at
    // one place with a stop, or with each other, read back as another easing or none. To a hundredth of a percent,
    // and finer where the stops are closer than that leaves room for (stops 0.1% apart kept their easing only so).
    let at: number[] = [];
    for (let d = 2; curve && d <= 9; d++) {
      // between the places as printed, which are what reads back: written again, they print the same
      const A = pct(a.pos),
        B = pct(b.pos),
        p = [A, ...curve.map(([x]) => +(A + (B - A) * x).toFixed(d)), B];
      if (p.every((v, j) => !j || v > p[j - 1])) {
        at = p.slice(1, -1);
        break;
      }
    }
    if (at.length)
      curve!.forEach(([, y], j) => out.push(`color-mix(in ${blend(g)}, ${a.color}, ${b.color} ${pct(y)}%) ${at[j]}%`));
    out.push(plain(b));
  }
  return out.join(", ");
}

/** A gradient as CSS, ready for `background`. With a `direction`, any CSS takes, it is a linear gradient that way
 *  whatever its kind: the editor's bar, its stops left to right. */
function gradientCss(g: Gradient, direction?: string): string {
  const at = `at ${g.center.x}% ${g.center.y}%`,
    kind = direction ? "linear" : g.kind,
    head =
      direction ||
      (kind === "conic"
        ? `from ${facing(g)}deg ${at}`
        : kind === "radial"
          ? `${g.shape ? g.shape + " " : ""}${g.size ? g.size + " " : ""}${at}`
          : `${facing(g)}deg`);
  return `${kind}-gradient(in ${blend(g)} ${head}, ${stopList(g)})`;
}

export { parseGradient, gradientCss, facing, turn };
