// ── Color — wide-gamut OKLCH picker. Lazy: dynamic-imported on first use, and
// the only module that loads wide-gamut.js (so basic panels never pay for it).
import { el, txt, clamp, rangeStep, quietFocus, activeIn, registerControl, words, using } from "../shared.js";
import { escapeReverts, numField, grabSurface, boxFrac, arrowStep, sayWhenKeysStop } from "../heavy.js";
import {
  oklchGamutProbe,
  chromaCeil,
  toGamut,
  hexByte,
  hexToOklch,
  channelValues,
  withChannel,
  gamutLabel,
  showsGamutBoundary,
  readout,
  serialize,
  EDIT_MODES,
  MODE_LABELS,
  MODE_CHANNELS,
  MAX_CHROMA,
  convert,
  oklchToRgbFn,
  num,
} from "../../wide-gamut.js";
import type { Vec3, Space, Gamut } from "../../wide-gamut.js";
import type { NumField } from "../shared.js";
import type { Control, ColorMode } from "../types.js";

/** A parsed color: OKLCH plus alpha. */
export type Oklcha = [number, number, number, number];
/** What the picker body is built from: the opening color, the notation, and an onMode hook for the host's trigger. */
export interface PickerOptions {
  value?: string;
  mode?: ColorMode;
  onMode?: () => void;
  /** What the picker edits now (a gradient's stop): a drag's Escape puts back only what it took from the same one. */
  target?: () => unknown;
}
/** The picker body's handle — a Control plus the mode and trigger-painting surface. */
export interface PickerBody extends Control {
  el: HTMLDivElement;
  /** `keep` holds the notation it is in, as a seeded mode does: a gradient's stops are edited in its blend space. */
  set(v: string, keep?: boolean): void | false;
  get(): string;
  /** The color at another alpha, in the notation it writes. */
  at(alpha: number): string;
  /** Another color as this one is written: in its notation, at its alpha. */
  like(v: string): string;
  mode(): ColorMode;
  setMode(m: ColorMode): void;
  reflow(): void;
  swatchCss(): string;
  valueText(): string;
}

// ── Color-area rendering. The plane stretches to the P3 gamut, drawn at device-pixel
// resolution in a Display-P3 canvas where supported, so wide colors render true. ──
const WIDE_CANVAS = (() => {
  try {
    return (
      document.createElement("canvas").getContext("2d", { colorSpace: "display-p3" })?.getContextAttributes?.()
        .colorSpace === "display-p3"
    );
  } catch {
    return false;
  }
})();
const CANVAS_CS: CanvasRenderingContext2DSettings & ImageDataSettings = WIDE_CANVAS ? { colorSpace: "display-p3" } : {};
const ENGINE_GAMUT: Gamut = WIDE_CANVAS ? "p3" : "srgb"; // working gamut for the rasterized pixels
const sampleCurve = (curve: Float64Array, t: number) => {
  const last = curve.length - 1,
    pos = Math.max(0, Math.min(last, t * last)),
    i = Math.floor(pos),
    f = pos - i;
  return curve[i] * (1 - f) + curve[Math.min(i + 1, last)] * f;
};
const gamutCurve = (hue: number, gamut: Gamut) => {
  const probe = oklchGamutProbe(hue, gamut),
    c = new Float64Array(128);
  for (let i = 0; i < 128; i++) c[i] = chromaCeil(probe, i / 127);
  return c;
};
const CHECKER = "var(--twk-checker)"; // the alpha checker, a tweaks.css token

// Parsing: any CSS color (hex / oklch / oklab / lab / lch / color() / rgb / hsl / named) → [L, C, H, alpha].
// The CSS Color 4 functions are parsed by regex + the engine; the canvas fallback is only safe
// for sRGB-family colors, since its fillStyle getter echoes wide colors in their own notation.
// Null-prototype: the space name comes from the parsed string, so `color(constructor …)` must
// miss rather than resolve to a member of Object.prototype and reach convert().
const COLOR_FN_SPACES: Record<string, Space> = Object.assign(Object.create(null), {
  srgb: "srgb",
  "display-p3": "p3",
  rec2020: "rec2020",
  "prophoto-rgb": "prophoto-rgb",
  "a98-rgb": "a98-rgb",
  "srgb-linear": "srgb-linear",
  xyz: "xyz-d65",
  "xyz-d65": "xyz-d65",
  "xyz-d50": "xyz-d50",
});
// sRGB-family functions; no nested parens
const SRGB_FN_RE = /^(rgba?|hsla?|hwb)\([ \t\n\r\f]*([^)]*?)[ \t\n\r\f]*\)$/i;
const ENGINE_FN_RE = /^(oklch|oklab|lch|lab|color)\([ \t\n\r\f]*([^)]*?)[ \t\n\r\f]*\)$/i; // the engine's own functions
const HEX_RE = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i; // 3/4/6/8 digits only; 5/7 is junk
// The one scratch 2D context; null where the DOM has no canvas (jsdom), and that is cached too.
let c2dCache: CanvasRenderingContext2D | null;
const canvas2d = () =>
  c2dCache === undefined ? (c2dCache = document.createElement("canvas").getContext("2d")) : c2dCache;
// Shape first, then grammar: a stop's text is concatenated into a `linear-gradient()`, where a
// stray ")" could splice in a url(), and a color-shaped `oklch(a b c)` makes a browser drop the
// whole gradient. A bare keyword is put to the canvas against two sentinels, so a legitimate
// `black` isn't mistaken for the "junk leaves fillStyle unchanged" echo.
const COLOR_TOKEN = /^(#[0-9a-f]{3,8}|[a-z][a-z-]*(?:\([\w\s.,%+\-\/]*\))?)$/i;
/** Is `str` one CSS color token and nothing more? The gate a gradient stop passes before it reaches a style sink. */
// CSS's named colors, for a page with no canvas to ask: without them any word passed as a color.
const NAMED = new Set(
  "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen transparent currentcolor".split(
    " ",
  ),
);
export function isColor(str: string | null | undefined) {
  str = String(str == null ? "" : str).trim();
  if (!COLOR_TOKEN.test(str)) return false;
  if (HEX_RE.test(str)) return true;
  if (ENGINE_FN_RE.test(str)) return engineFn(str);
  if (SRGB_FN_RE.test(str)) return srgbFn(str) !== null;
  // no canvas (jsdom, a worker): only CSS's own names, so "junk" isn't read as black
  const c2d = canvas2d();
  if (!c2d) return !str.includes("(") && NAMED.has(str.toLowerCase());
  return ["#000", "#fff"].some((sentinel) => {
    c2d.fillStyle = sentinel;
    const before = c2d.fillStyle;
    c2d.fillStyle = str;
    return c2d.fillStyle !== before;
  });
}
// The sRGB-family functions by CSS Color 4's own grammar — modern and legacy syntax, `none`,
// percentages, angle units — and nothing looser, so a color-shaped string CSS would reject
// (`rgb(a b c)`, a mixed legacy `rgb(255, 0%, 0)`) is null here. Channels clamp where CSS clamps.
const CSS_NUM = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:e[+-]?\\d+)?"; // CSS's <number>; a trailing dot ("1.") is not one
// keywords are ASCII case-insensitive
const TOK_NUM = new RegExp("^" + CSS_NUM + "$", "i"),
  TOK_PCT = new RegExp("^" + CSS_NUM + "%$", "i"),
  TOK_ANGLE = new RegExp("^(" + CSS_NUM + ")(deg|grad|rad|turn)$", "i"),
  CSS_WS = /[ \t\n\r\f]+/,
  NONE = /^none$/i;
const cssTrim = (t: string) => t.replace(/^[ \t\n\r\f]+|[ \t\n\r\f]+$/g, "");
const tokKind = (t: string) =>
  NONE.test(t) ? "none" : TOK_NUM.test(t) ? "num" : TOK_PCT.test(t) ? "pct" : TOK_ANGLE.test(t) ? "angle" : null;
// num() on both paths: Infinity % 360 is NaN, which would zero every channel.
const parseAngle = (t: string) => {
  const m = TOK_ANGLE.exec(t);
  if (!m) return num(parseFloat(t));
  const n = parseFloat(m[1]),
    u = m[2].toLowerCase();
  return num(u === "turn" ? n * 360 : u === "grad" ? n * 0.9 : u === "rad" ? (n * 180) / Math.PI : n);
};
function srgbFn(str: string): [Vec3, number] | null {
  const m = SRGB_FN_RE.exec(str);
  if (!m) return null;
  const fn = m[1].toLowerCase().replace(/a$/, "") as "rgb" | "hsl" | "hwb",
    body = m[2];
  let ch: string[], alpha: string | undefined, kinds: Array<ReturnType<typeof tokKind>>;
  if (body.includes(",")) {
    // legacy: rgb()/hsl() only, no none, no mixed units
    if (fn === "hwb") return null;
    const parts = body.split(",").map(cssTrim);
    if (parts.length < 3 || parts.length > 4) return null;
    ch = parts.slice(0, 3);
    alpha = parts[3];
    kinds = ch.map(tokKind);
    if (
      fn === "rgb"
        ? !(kinds.every((k) => k === "num") || kinds.every((k) => k === "pct"))
        : !((kinds[0] === "num" || kinds[0] === "angle") && kinds[1] === "pct" && kinds[2] === "pct")
    )
      return null;
    if (alpha !== undefined && tokKind(alpha) !== "num" && tokKind(alpha) !== "pct") return null;
  } else {
    const slash = body.split("/");
    if (slash.length > 2) return null;
    ch = slash[0].split(CSS_WS).filter(Boolean);
    if (ch.length !== 3) return null;
    if (slash.length === 2) {
      alpha = cssTrim(slash[1]);
      const ak = tokKind(alpha);
      if (!ak || ak === "angle") return null;
    }
    kinds = ch.map(tokKind);
    if (
      fn === "rgb"
        ? !kinds.every((k) => k && k !== "angle")
        : !(kinds[0] && kinds[0] !== "pct" && kinds[1] && kinds[1] !== "angle" && kinds[2] && kinds[2] !== "angle")
    )
      return null;
  }
  // never NaN; ±Infinity meets the clamp below
  const n = (t: string, max: number) => (NONE.test(t) ? 0 : /%$/.test(t) ? (parseFloat(t) / 100) * max : parseFloat(t));
  const A = alpha === undefined ? 1 : clamp(n(alpha, 1), 0, 1);
  const k =
    fn === "rgb"
      ? convert(
          [clamp(n(ch[0], 255) / 255, 0, 1), clamp(n(ch[1], 255) / 255, 0, 1), clamp(n(ch[2], 255) / 255, 0, 1)],
          "srgb",
          "oklch",
        )
      : convert(
          [kinds[0] === "none" ? 0 : parseAngle(ch[0]), clamp(n(ch[1], 100), 0, 100), clamp(n(ch[2], 100), 0, 100)],
          fn,
          "oklch",
        );
  return [k, A];
}
// The engine's own functions by the same standard: three channel tokens (the hue slot of
// lch()/oklch() takes an angle, not a percentage), an optional `/ alpha`, and for color() a predefined space first.
const engineFn = (str: string) => {
  const m = ENGINE_FN_RE.exec(str);
  if (!m) return false;
  const fn = m[1].toLowerCase(),
    slash = m[2].split("/");
  if (slash.length > 2) return false;
  const toks = slash[0].split(CSS_WS).filter(Boolean);
  if (fn === "color" && !COLOR_FN_SPACES[(toks.shift() || "").toLowerCase()]) return false;
  if (toks.length !== 3) return false;
  const hue = fn === "lch" || fn === "oklch";
  if (
    !toks.every((t, i) => {
      const k = tokKind(t);
      return k && (hue && i === 2 ? k !== "pct" : k !== "angle");
    })
  )
    return false;
  if (slash.length === 2) {
    const ak = tokKind(cssTrim(slash[1]));
    if (!ak || ak === "angle") return false;
  }
  return true;
};
// A parsed color as the picker holds it: no NaN, chroma capped at MAX_CHROMA (`oklch(0.5 1e999 0)` parsed to C =
// Infinity and hung the gamut map's bisection), and the hue in [0,360) so a negative input can't strand the thumb.
const held = (k: Vec3, A: number): Oklcha => [
  num(k[0]),
  clamp(num(k[1]), 0, MAX_CHROMA),
  ((num(k[2]) % 360) + 360) % 360,
  A,
];
function parseColor(str: string | null | undefined): Oklcha {
  str = String(str == null ? "" : str).trim();
  if (HEX_RE.test(str)) {
    let hx = str.replace("#", ""),
      A = 1;
    if (hx.length === 4) {
      A = parseInt(hx[3] + hx[3], 16) / 255;
      hx = hx.slice(0, 3);
    } else if (hx.length === 8) {
      A = parseInt(hx.slice(6, 8), 16) / 255;
      hx = hx.slice(0, 6);
    }
    const [L, C, H] = hexToOklch("#" + hx);
    return [L, C, H, A];
  }
  const m = ENGINE_FN_RE.exec(str);
  if (m) {
    const fn = m[1].toLowerCase();
    const [body, aRaw] = m[2].split("/").map((s) => s.trim());
    let toks = body.split(/\s+/).filter(Boolean),
      space = fn as Space;
    // an unsupported color() space degrades to the default
    if (fn === "color") {
      space = COLOR_FN_SPACES[(toks[0] || "").toLowerCase()];
      toks = toks.slice(1);
      if (!space) return [0.7, 0.1, 280, 1];
    }
    // One channel: `none` → 0, `%` scales by the slot's ratio, num() keeps NaN out (a seed degrades, it doesn't
    // reject).
    const ch = (t: string | undefined, pctScale = 1) =>
      !t || NONE.test(t) ? 0 : num(parseFloat(t)) * (/%$/.test(t) ? pctScale : 1);
    const A = aRaw ? clamp(ch(aRaw, 0.01), 0, 1) : 1;
    // L and chroma clamp at parse time, as CSS Color 4 does.
    const c: Vec3 =
      // L% is 0–100 as-is; a/b 100% ↔ ±125
      fn === "lab"
        ? [clamp(ch(toks[0]), 0, 100), ch(toks[1], 1.25), ch(toks[2], 1.25)]
        : // C 100% ↔ 150; H takes angle units
          fn === "lch"
          ? [clamp(ch(toks[0]), 0, 100), Math.max(0, ch(toks[1], 1.5)), parseAngle(toks[2] || "0")]
          : fn === "color"
            ? [ch(toks[0], 0.01), ch(toks[1], 0.01), ch(toks[2], 0.01)]
            : // L% → 0–1; a/b 100% ↔ ±0.4
              fn === "oklab"
              ? [clamp(ch(toks[0], 0.01), 0, 1), ch(toks[1], 0.004), ch(toks[2], 0.004)]
              : // oklch
                [clamp(ch(toks[0], 0.01), 0, 1), Math.max(0, ch(toks[1], 0.004)), parseAngle(toks[2] || "0")];
    return held(space === "oklch" ? c : convert(c, space, "oklch"), A);
  }
  // rgb() / hsl() / hwb() by CSS's own grammar; a string it rejects parses as black like any junk.
  if (SRGB_FN_RE.test(str)) {
    const sf = srgbFn(str);
    return sf ? held(...sf) : [0, 0, 0, 1];
  }
  // Named colors and `transparent` normalize via a canvas, whose fillStyle getter echoes
  // "#rrggbb" or "rgba(r,g,b,a)". Junk, or no canvas at all (a headless DOM), parses as black.
  const c2d = canvas2d();
  if (!c2d) return [0, 0, 0, 1];
  c2d.fillStyle = "#000";
  c2d.fillStyle = str;
  const norm = c2d.fillStyle as string; // a string was set, so the getter echoes a string
  if (HEX_RE.test(norm)) return parseColor(norm); // gated on the hex shape, so the recursion is bounded
  // A color-mix() or a relative color echoes as a color function, color(srgb …) or the space it was mixed in, which
  // is read above. An echo is its own echo, so this ends there.
  if (!/^rgba?\(/i.test(norm) && norm !== str) return parseColor(norm);
  const rm = norm.match(/^rgba?\(([^)]*)\)/i);
  const cm = ((rm ? rm[1] : "").match(/-?[\d.]+(?:e[+-]?\d+)?/gi) || [0, 0, 0]).map(Number);
  const k = convert([cm[0] / 255, cm[1] / 255, cm[2] / 255], "srgb", "oklch");
  return [num(k[0]), num(k[1]), num(k[2]), cm[3] != null ? clamp(num(cm[3]), 0, 1) : 1];
}

// Whether a written color is handed back as written: a color in a notation the picker edits, or in a color() space it
// reads but has no mode for (xyz, a98-rgb, prophoto-rgb…), with every number a plain one. Anything else (1e999, a named
// color) is normalized, as the picker reads it. Only a function's arguments are numbers: a hex's digits read as
// exponents (#1E40AF as 1e40) and `rec2020` as 2020, so those came back rewritten.
const verbatim = (v: unknown): v is string =>
  typeof v === "string" &&
  isColor(v) &&
  (notationOf(v) !== null || /^\s*color\(/i.test(v)) &&
  (HEX_RE.test(v.trim()) ||
    (v.replace(/^\s*[a-z]+\(\s*(?:[a-z][\w-]*\s)?/i, "").match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).every(
      (n) => Math.abs(+n) <= 1000,
    ));
// The edit mode a written color's notation maps to; null for one with no mode of its own (a named color, lab() with
// alpha in a form the picker can't echo), which opens in OKLCH.
const notationOf = (v: unknown): ColorMode | null => {
  const t = String(v ?? "")
    .trim()
    .toLowerCase();
  if (HEX_RE.test(t)) return "hex";
  const fn = /^([a-z]+)\(\s*([a-z0-9-]*)/.exec(t);
  if (!fn) return null;
  if (fn[1] === "rgb" || fn[1] === "rgba") return t.includes(",") ? "css" : "srgb";
  if (fn[1] === "color")
    return fn[2] === "display-p3" ? "p3" : fn[2] === "rec2020" ? "rec2020" : fn[2] === "srgb" ? "srgb" : null;
  return (
    (["hsl", "hwb", "oklch", "oklab", "lch", "lab"] as const).find(
      (m) => m === fn[1] || (fn[1] === "hsla" && m === "hsl"),
    ) ?? null
  );
};
// What a written color's notation says beyond its mode, kept through an edit until another mode is picked: the name
// (rgba, hsla), legacy commas and an alpha slot, color(srgb …) for rgb(). An edit wrote color(srgb 1 0 0) as rgb().
type Flavor = { name: string; legacy: boolean; alphaSlot: boolean };
const flavorOf = (v: string): Flavor | null => {
  const m = /^\s*(rgba?|hsla?|color)\(\s*([^)]*)\)\s*$/i.exec(v);
  if (!m) return null;
  const name = m[1].toLowerCase(),
    args = m[2].split(",").length;
  if (name === "color") return /^srgb\s/i.test(m[2]) ? { name, legacy: false, alphaSlot: false } : null;
  return { name, legacy: args > 1, alphaSlot: args === 4 };
};
// The dropdown's name for a kept flavor its mode doesn't write on its own ("color(srgb)", "rgba()", "hsl(,)" for
// commas), short as the mode names, since a select is as wide as its widest option; null when the mode writes it anyway
// (rgb() in RGB, rgba(…, 1) in CSS).
const keptLabel = (f: Flavor | null, mode: ColorMode) => {
  if (!f) return null;
  if (f.name === "color") return "color(srgb)";
  const plain =
    mode === "css"
      ? { name: "rgba", legacy: true, alphaSlot: true }
      : { name: mode === "hsl" ? "hsl" : "rgb", legacy: false, alphaSlot: false };
  return f.name === plain.name && f.legacy === plain.legacy && f.alphaSlot === plain.alphaSlot
    ? null
    : `${f.name}(${f.legacy ? "," : ""})`;
};
// serialize()'s string in the written flavor, rebuilt from its numbers. Legacy syntax has no `none`: a gray's hue
// writes 0.
const flavored = (s: string, f: Flavor | null, oklch: Vec3, A: number) => {
  if (!f) return s;
  const alpha = A < 0.999 ? String(+A.toFixed(3)) : f.alphaSlot ? "1" : "";
  // p3's precision
  if (f.name === "color")
    return `color(srgb ${toGamut(oklch, "srgb")
      .map((x) => +clamp(num(x), 0, 1).toFixed(3) + 0)
      .join(" ")}${alpha && ` / ${alpha}`})`;
  const ch = (/\((.*)\)$/.exec(s)?.[1] ?? "").split(/\s*[,/]\s*|\s+/).slice(0, 3);
  return f.legacy
    ? `${f.name}(${ch.map((t) => (t === "none" ? "0" : t)).join(", ")}${alpha && `, ${alpha}`})`
    : `${f.name}(${ch.join(" ")}${alpha && ` / ${alpha}`})`;
};

// Select the whole value on focus (the hex field: you type a new color, never edit a digit).
// Browsers collapse a focus-time selection on the click's own mouseup, so the first primary
// mouseup after a pointer-initiated focus is swallowed while the whole value is still selected.
const selectAllOnFocus = (input: HTMLInputElement) => {
  let swallowUp = false;
  input.addEventListener("pointerdown", (e) => {
    swallowUp = e.button === 0 && activeIn(input) !== input;
  });
  input.addEventListener("focus", () => input.select());
  input.addEventListener("mouseup", (e) => {
    if (!swallowUp) return;
    swallowUp = false;
    if (
      e.button === 0 &&
      activeIn(input) === input &&
      input.selectionStart === 0 &&
      input.selectionEnd === input.value.length
    )
      e.preventDefault();
  });
};

// ── Picker body ──
/** The editor surface: L×C plane, hue + alpha strips, mode dropdown + gamut label, and per-mode channel inputs.
 *  No trigger or popover of its own: the color control mounts one in its popover, the gradient editor re-points one at
 *  the selected stop. */
function createPickerBody(meta: PickerOptions, onChange: (c: string) => void): PickerBody {
  const tr = words();
  // the kit's default color, for none or junk (parseColor reads junk as black)
  let [L, C, H, A] = parseColor(isColor(meta.value) ? meta.value : "#7c5cff");
  // It opens in the notation the color was written in, unless the host seeds a mode, and hands back that exact string
  // until it's edited: "#ff0000" read back as oklch(63% 0.26 29), so code expecting hex broke and pasted values
  // drifted.
  // a host's mode (the gradient's blend space) holds; only an unseeded picker follows a color's notation
  const seeded = EDIT_MODES.includes(meta.mode);
  let mode = seeded ? meta.mode : (notationOf(meta.value) ?? "oklch");
  let raw: string | null = verbatim(meta.value) ? meta.value.trim() : null;
  let flavor = !seeded && isColor(meta.value) ? flavorOf(String(meta.value)) : null; // until another mode is picked
  let paintedHue = NaN,
    curveKey = "",
    chromaCurve: Float64Array,
    chanFields: NumField[] = [];
  // The plane's per-lightness chroma ceiling at a hue, in the gamut the plane stretches to; the last one is kept, so a
  // hue drag builds one per move and the plane, its keys and the thumbs all read the same one, painted or not.
  const plane = () => (showsGamutBoundary(mode) ? "p3" : "srgb");
  const curveNow = () => {
    const k = H + plane();
    if (k !== curveKey) {
      curveKey = k;
      chromaCurve = gamutCurve(H, plane());
    }
    return chromaCurve;
  };
  const ceilAt = (l: number) => sampleCurve(curveNow(), l);
  // A gray's hue is noise (#808080 reads 89.9°), so a color with no chroma keeps the hue it had: chroma dragged to
  // nothing and back comes back the same hue, and the strip's thumb doesn't jump.
  const keepHue = (c: Oklcha | Vec3) => {
    if (c[1] < 5e-5) c[2] = H;
    return c;
  };
  const colorStr = () => raw ?? flavored(serialize([L, C, H], mode, A), flavor, [L, C, H], A);

  const root = el("div", "twk-color-body");
  const area = el("div", "twk-wg-area");
  const areaCanvas = document.createElement("canvas");
  areaCanvas.className = "twk-wg-canvas";
  const areaThumb = el("div", "twk-wg-thumb");
  area.append(areaCanvas, areaThumb);
  const hueBar = el("div", "twk-wg-hue");
  const hueCanvas = document.createElement("canvas");
  hueCanvas.className = "twk-wg-hue-canvas";
  const hueThumb = el("div", "twk-wg-hue-thumb");
  hueBar.append(hueCanvas, hueThumb);
  const alphaBar = el("div", "twk-wg-alpha");
  const alphaGrad = el("div", "twk-wg-alpha-grad");
  const alphaThumb = el("div", "twk-wg-hue-thumb");
  alphaBar.append(alphaGrad, alphaThumb);
  // The rasters are decoration; the plane and strips carry the names and live values.
  areaCanvas.setAttribute("aria-hidden", "true");
  hueCanvas.setAttribute("aria-hidden", "true");
  // Keyboard-operable plane: a focusable group (no ARIA role fits a 2D value; the readout rides on aria-description).
  area.tabIndex = 0;
  area.setAttribute("role", "group");
  area.setAttribute("aria-label", tr("colorPlane", "Color plane: chroma across, lightness up"));
  const modeRow = el("div", "twk-color-mode-row");
  const modeSel = el("select", "twk-color-mode");
  modeSel.setAttribute("aria-label", tr("colorMode", "Color mode"));
  EDIT_MODES.forEach((m) => {
    const o = document.createElement("option");
    o.value = m;
    o.textContent = MODE_LABELS[m];
    modeSel.append(o);
  });
  // A kept flavor shows as its own option beside its mode's, selected, so picking the mode the dropdown would otherwise
  // show is a change, and drops it: re-picking the shown option fires nothing, so rgb() couldn't come back from
  // color(srgb).
  const keptOpt = document.createElement("option");
  keptOpt.value = "kept";
  const showMode = () => {
    const label = keptLabel(flavor, mode);
    if (label) {
      keptOpt.textContent = label;
      modeSel.querySelector(`option[value="${mode}"]`)!.after(keptOpt);
      modeSel.value = "kept";
    } else {
      keptOpt.remove();
      modeSel.value = mode;
    }
  };
  showMode();
  const gamut2 = el("span", "twk-color-gamut");
  modeRow.append(modeSel, gamut2);
  const channels = el("div", "twk-color-channels");
  root.append(area, hueBar, alphaBar, modeRow, channels);

  const actx = areaCanvas.getContext("2d", CANVAS_CS);
  const hctx = hueCanvas.getContext("2d", CANVAS_CS);

  // One offscreen raster per body: a hue drag repaints every move.
  const off = document.createElement("canvas");
  const octx = off.getContext("2d", CANVAS_CS);
  let offData: ImageData | null = null;
  const renderArea = () => {
    // Layout size: getBoundingClientRect includes the pop's entrance scale.
    const cssW = area.clientWidth,
      cssH = area.clientHeight;
    if (cssW < 2) return;
    const dpr = window.devicePixelRatio || 1;
    const stretch = plane(),
      curve = curveNow();
    const backingW = Math.round(cssW * dpr),
      backingH = Math.round(cssH * dpr);
    // gradient rasterized at 1/4 res
    const W = Math.max(1, Math.round(backingW / 4)),
      Hh = Math.max(1, Math.round(backingH / 4));
    if (off.width !== W || off.height !== Hh) {
      off.width = W;
      off.height = Hh;
      offData = new ImageData(W, Hh, CANVAS_CS);
    }
    const data = offData.data;
    const invH = Hh > 1 ? 1 / (Hh - 1) : 0,
      invW = W > 1 ? 1 / (W - 1) : 0;
    // H is constant for the raster, so fold the oklch→RGB chain once instead of a per-pixel convert().
    const toRgb = oklchToRgbFn(H, ENGINE_GAMUT),
      rgb = [0, 0, 0];
    for (let y = 0; y < Hh; y++) {
      const Lp = 1 - y * invH,
        rowMax = sampleCurve(curve, Lp);
      for (let x = 0; x < W; x++) {
        toRgb(Lp, x * invW * rowMax, rgb);
        const o = (y * W + x) * 4;
        data[o] = Math.round(clamp(rgb[0], 0, 1) * 255);
        data[o + 1] = Math.round(clamp(rgb[1], 0, 1) * 255);
        data[o + 2] = Math.round(clamp(rgb[2], 0, 1) * 255);
        data[o + 3] = 255;
      }
    }
    octx.putImageData(offData, 0, 0);
    areaCanvas.width = backingW;
    areaCanvas.height = backingH;
    actx.imageSmoothingEnabled = true;
    actx.drawImage(off, 0, 0, backingW, backingH);
    // Gamut boundaries: solid sRGB line inside, dashed P3 line on the displayable edge.
    if (stretch !== "srgb") {
      const trace = (gamut: Gamut, color: string, width: number, dash: number[]) => {
        const probe = oklchGamutProbe(H, gamut),
          pts: [number, number][] = [];
        for (let s = 0; s <= 100; s++) {
          const Lp = s / 100,
            edge = sampleCurve(curve, Lp);
          if (edge <= 0) continue;
          const c = chromaCeil(probe, Lp, edge);
          if (c <= 0) continue;
          pts.push([Math.min((c / edge) * backingW, backingW - (width * dpr) / 2), (1 - Lp) * backingH]);
        }
        if (pts.length < 2) return;
        actx.save();
        actx.strokeStyle = color;
        actx.lineWidth = width * dpr;
        actx.lineJoin = actx.lineCap = "round";
        actx.setLineDash(dash.map((d) => d * dpr));
        actx.beginPath();
        pts.forEach((p, i) => (i ? actx.lineTo(p[0], p[1]) : actx.moveTo(p[0], p[1])));
        actx.stroke();
        actx.restore();
      };
      trace("srgb", "rgba(255,255,255,0.7)", 1.5, []);
      trace("p3", "rgba(255,255,255,0.4)", 1, [3, 3]);
    }
    paintedHue = H;
  };
  // The strip shows each hue as a drag there would leave the color: at this lightness, and at the same share of that
  // hue's ceiling as the color holds of its own. Near black, white or gray every hue would read alike, so the strip's
  // lightness keeps to 0.25–0.9 and its share to at least 0.3, and stays a strip of hues.
  const stripLC = (): [number, number] => {
    const c0 = ceilAt(L);
    return [clamp(L, 0.25, 0.9), clamp(c0 > 0 ? C / c0 : 0, 0.3, 1)];
  };
  const stripAt = (hue: number, [l, f]: [number, number]): Vec3 => [
    l,
    f * chromaCeil(oklchGamutProbe(hue, plane()), l),
    hue,
  ];
  let hueKey = "",
    hueImg: ImageData | null = null;
  const renderHue = () => {
    // One row at a quarter of the layout width, stretched over the bar as the plane's raster is: a plane drag repaints
    // it on every move, and each column is a gamut search.
    const n = Math.ceil(hueBar.clientWidth / 4),
      lc = stripLC(),
      k = [n, plane(), ...lc.map((v) => v.toFixed(3))].join();
    if (n < 2 || k === hueKey) return;
    hueKey = k;
    if (hueCanvas.width !== n || !hueImg) {
      hueCanvas.width = n;
      hueCanvas.height = 1;
      hueImg = new ImageData(n, 1, CANVAS_CS);
    }
    const d = hueImg.data;
    for (let x = 0; x < n; x++) {
      const rgb = convert(stripAt((x / (n - 1)) * 360, lc), "oklch", ENGINE_GAMUT);
      for (let i = 0; i < 3; i++) d[x * 4 + i] = Math.round(clamp(rgb[i], 0, 1) * 255);
      d[x * 4 + 3] = 255;
    }
    hctx.putImageData(hueImg, 0, 0);
  };
  const positionThumbs = () => {
    const ceil = ceilAt(L); // thumb x is C as a fraction of the row's ceiling
    // The area thumb may overhang, so a color at the gamut boundary reads as fully selected.
    const at = (frac: number) => `${clamp(frac, 0, 1) * 100}%`;
    // The strip thumbs stay inside their track: the center runs from +w/2 at 0 to −w/2 at 1.
    const inside = (frac: number, w: number) => {
      const f = clamp(frac, 0, 1);
      return `calc(${f * 100}% + ${(0.5 - f) * w}px)`;
    };
    areaThumb.style.left = at(ceil > 0 ? C / ceil : 0);
    areaThumb.style.top = at(1 - L);
    hueThumb.style.left = inside(H / 360, 16);
    alphaThumb.style.left = inside(A, 16);
    alphaBar.setAttribute("aria-valuenow", String(+A.toFixed(2)));
    // H may be 360: End reads as the top of the range
    const hDeg = Math.round(H);
    hueBar.setAttribute("aria-valuenow", String(hDeg));
    hueBar.setAttribute("aria-valuetext", `${hDeg}°`);
    area.setAttribute(
      "aria-description",
      tr("colorReadout", "lightness {l}%, chroma {c}", { l: Math.round(L * 100), c: +C.toFixed(3) }),
    );
    alphaGrad.style.background = `linear-gradient(to right, oklch(${L} ${C} ${H} / 0), oklch(${L} ${C} ${H}))`;
    // Filled rings: a grabbed thumb scales past its track, so each ring carries its own
    // color instead of revealing the dropdown bg in the slivers above and below the strip.
    areaThumb.style.background = `oklch(${L} ${C} ${H})`;
    alphaThumb.style.background = solid() + "var(--twk-dropdown-bg)";
    // the ring is the strip's own color under it
    const [rl, rc, rh] = stripAt(H, stripLC());
    hueThumb.style.background = `oklch(${rl} ${rc} ${rh})`;
  };
  const hexText = () => serialize([L, C, H], "hex", A);
  // the color over whatever is under it, as one layer
  const solid = () => {
    const c = `oklch(${L} ${C} ${H} / ${A})`;
    return `linear-gradient(${c}, ${c}), `;
  };
  const refresh = () => {
    // sRGB and P3 are names
    const g = gamutLabel([L, C, H], mode);
    gamut2.textContent = g === "wide" ? tr("wide", "wide") : g;
    if (mode === "hex") {
      const hx = channels.querySelector<HTMLInputElement>(".twk-color-chan-input");
      if (hx && activeIn(hx) !== hx) hx.value = hexText();
    } else {
      const vals = channelValues([L, C, H], mode);
      chanFields.forEach((f, i) => {
        if (!f.el.contains(activeIn(f.el))) f.set(vals[i]);
      });
    }
  };
  // mounted at real size → rasterize + place the thumbs
  const reflow = () => {
    renderHue();
    renderArea();
    positionThumbs();
  };
  // renderArea bails on zero width, so an offscreen repaint is a cheap no-op.
  const sync = (repaint: boolean) => {
    if (repaint && H !== paintedHue) renderArea();
    renderHue();
    positionThumbs();
    refresh();
  };
  // an edit writes the picker's own notation
  const commit = (repaint: boolean) => {
    raw = null;
    sync(repaint);
    onChange(colorStr());
  };

  const renderChannels = () => {
    channels.replaceChildren();
    chanFields = [];
    if (mode === "hex") {
      channels.classList.add("twk-color-channels--hex");
      const wrap = el("div", "twk-color-chan");
      // select all: you replace a color, not a digit
      const inp = el("input", "twk-color-chan-input");
      inp.type = "text";
      inp.spellcheck = false;
      inp.setAttribute("aria-label", tr("hex", "Hex color"));
      quietFocus(inp);
      selectAllOnFocus(inp);
      inp.addEventListener("change", () => {
        const v = inp.value.trim();
        if (HEX_RE.test(v)) {
          [L, C, H, A] = keepHue(parseColor(v));
          commit(true);
        }
      });
      // refresh() skips a focused field; catch up on blur (change fires first, so a typed edit is in).
      inp.addEventListener("blur", refresh);
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") inp.blur();
      });
      escapeReverts(inp, hexText);
      wrap.append(txt("span", "twk-color-chan-label", "Hex"), inp);
      channels.append(wrap);
    } else {
      // The same field as Point/Spring, so a color's channels scrub by a drag too.
      channels.classList.remove("twk-color-channels--hex");
      const vals = channelValues([L, C, H], mode);
      MODE_CHANNELS[mode].forEach((ch, i) => {
        const f = numField({ label: ch.k, value: vals[i], min: ch.min, max: ch.max, step: ch.step, hold }, (v) => {
          [L, C, H] = keepHue(withChannel([L, C, H], mode, i, clamp(v, ch.min, ch.max)));
          commit(true);
        });
        f.el.addEventListener("focusout", refresh); // as the hex field: catch up on the way out
        chanFields.push(f);
        channels.append(f.el);
      });
    }
    refresh();
  };

  // What a drag began from, raw string and all, so Escape gives back the color exactly as it was written; and what it
  // was editing (meta.target). Pointed at another since (a gradient's stop selected mid-drag), the picker edits that one,
  // and the color taken from the first goes back to neither.
  const hold = () => {
    const was: [number, number, number, number, string | null] = [L, C, H, A, raw],
      of = meta.target?.();
    return () => {
      if (meta.target?.() !== of) return;
      [L, C, H, A, raw] = was;
      sync(true);
      onChange(colorStr());
    };
  };
  grabSurface(
    area,
    (e) => {
      const [fx, fy] = boxFrac(e, area);
      L = 1 - fy;
      C = fx * ceilAt(L);
      commit(false);
    },
    hold,
  );
  // Arrows move the thumb, not the raw channels: chroma steps as a fraction of its row, so a
  // vertical step stays in gamut. Home/End mean nothing for a 2D point and are swallowed so they don't scroll the page.
  const say = sayWhenKeysStop(area);
  area.addEventListener("keydown", (e) => {
    if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      return;
    }
    const k = e.shiftKey ? 10 : 1,
      [ax, ay] = arrowStep(e);
    const dx = ax * k,
      dy = ay ? ay * k : e.key === "PageUp" ? 10 : e.key === "PageDown" ? -10 : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    const c0 = ceilAt(L),
      fx = clamp((c0 > 0 ? C / c0 : 0) + dx * 0.01, 0, 1);
    L = clamp(L + dy * 0.01, 0, 1);
    C = fx * ceilAt(L);
    commit(false);
    say();
  });
  // The hue and alpha strips: one slider each, from 0 to `max`, dragged across or stepped by the slider keys.
  const strip = (
    bar: HTMLElement,
    label: string,
    max: number,
    step: number,
    get: () => number,
    put: (v: number) => void,
  ) => {
    bar.tabIndex = 0;
    bar.setAttribute("role", "slider");
    bar.setAttribute("aria-label", label);
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", String(max));
    grabSurface(bar, (e) => put(boxFrac(e, bar)[0] * max), hold);
    bar.addEventListener("keydown", (e) => {
      const nv = rangeStep(e, get(), step, 0, max, max / 10); // Page Up/Down a tenth, as every slider
      if (nv == null) return;
      e.preventDefault();
      put(clamp(nv, 0, max));
    });
  };
  strip(
    hueBar,
    tr("hue", "Hue"),
    360,
    1,
    () => H,
    // chroma keeps its share of the ceiling, so a vivid color stays vivid at every hue and a muted one muted, the way
    // the strip shows them; a color past the plane's gamut keeps its share past it
    (v) => {
      const c0 = ceilAt(L);
      H = v;
      if (c0 > 0) C = Math.min((C / c0) * ceilAt(L), MAX_CHROMA);
      commit(true);
    },
  );
  strip(
    alphaBar,
    tr("alpha", "Alpha"),
    1,
    0.01,
    () => A,
    (v) => {
      A = v;
      commit(false);
    },
  );

  // A mode switch is formatting-only and never emits: notifying would push a no-op change into
  // undo and rewrite a gradient's stored stop strings. The dropdown also repaints the host's trigger (meta.onMode);
  // setMode is the host pushing a mode in, so it fires neither.
  // The channel fields are rebuilt for the new mode, after the build: under the picker's own words again.
  const remode = (m: ColorMode) => {
    mode = m;
    raw = null;
    flavor = null;
    showMode();
    using(tr.s, renderChannels);
    renderArea();
    renderHue(); // the plane's gamut, and so the strip's ceiling, may have changed
    positionThumbs();
  };
  // the dropdown holds EDIT_MODES and the kept flavor
  modeSel.addEventListener("change", () => {
    if (modeSel.value === "kept") return;
    remode(modeSel.value as ColorMode);
    meta.onMode && meta.onMode();
  });

  renderChannels();

  return {
    el: root,
    // Blur a focused text field before re-pointing: its change handler commits typed text against
    // the OLD state, so stop-hopping can't land stop A's text on stop B. Only text fields: blurring the plane reads as
    // focus leaving the popover, which closes it.
    // remode() first: it clears raw
    set: (v: string, keep?: boolean) => {
      if (!isColor(v)) {
        console.warn(`[tweaks] color: "${String(v).slice(0, 40)}" isn’t a color — kept ${colorStr()}`);
        return false; // refused, as a number field's set() says it: a paste counts it out
      }
      const ae = activeIn(root) as HTMLElement;
      if (ae && root.contains(ae) && ae.matches("input")) ae.blur();
      // oklch() says its hue outright, at no chroma too: that one is the color's, as it is on a row built from it
      const c = parseColor(v);
      [L, C, H, A] = /^\s*oklch\((?!.*none)/i.test(v) ? c : keepHue(c);
      const m = seeded || keep ? null : notationOf(v);
      if (m && m !== mode) remode(m);
      flavor = m ? flavorOf(v) : null;
      showMode();
      raw = verbatim(v) ? v.trim() : null;
      sync(true);
    },
    get: () => colorStr(),
    at: (a: number) => flavored(serialize([L, C, H], mode, a), flavor, [L, C, H], a),
    // another color as this one is written: its notation and its alpha
    like: (v: string) => {
      const [l, c, h] = parseColor(v);
      return flavored(serialize([l, c, h], mode, A), flavor, [l, c, h], A);
    },
    // The gradient reads the mode to choose its blend space and re-points it on a stored ramp.
    mode: () => mode,
    setMode: (m: ColorMode) => {
      if (m !== mode && EDIT_MODES.includes(m)) remode(m);
    },
    reflow,
    // The host paints its own trigger from these — the body carries no swatch/value of its own.
    swatchCss: () => solid() + CHECKER,
    valueText: () =>
      readout([L, C, H], mode) + (A < 0.999 ? (mode === "hex" ? hexByte(A) : ` / ${+A.toFixed(2)}`) : ""),
  };
}

/** An oklch() string at display precision, alpha appended only when translucent. */
const oklchStr = (L: number, C: number, H: number, A: number) =>
  `oklch(${+L.toFixed(4)} ${+C.toFixed(4)} ${+H.toFixed(2)}${A < 0.999 ? ` / ${+A.toFixed(3)}` : ""})`;

export { createPickerBody, parseColor, oklchStr, selectAllOnFocus, CHECKER };
// The color control is gradient.ts, which builds on this. The picker is registered so createColorPicker()
// (standalone.ts) reaches it through the registry, without a static import that would pull the color engine into the
// basic bundle.
registerControl("colorpicker", createPickerBody);
