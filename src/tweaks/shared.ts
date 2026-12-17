/* Tweaks — shared building blocks: DOM + math helpers, theming, the popover shell and
 * the control registry. core.js and the lazy controls/*.js import what they each use. */
import type { Control, Option, Panel, Theme, Strings } from "./types.js";
import type { Meta } from "./schema.js";

// ── Internal types ──
/** A control's change callback. `live`: the value is passing through (a frame of a play), not an edit: listeners hear
 *  it, and it holds up neither the save nor an undo step. */
type OnChange = (value: unknown, live?: boolean) => void;
/** The resolved `--twk-*` custom-property map a theme turns into (resolveTheme). */
type ThemeVars = Record<string, string>;
/** A panel root; panel.ts hangs its live theme, edit hook and ready promise on the node. */
interface PanelEl extends HTMLElement {
  _twTheme?: ThemeVars | null;
  ready?: Promise<Panel>;
}
/** A pane (popover), tagged with the row it opens from: while that row is in the page, so is the closed pane. */
interface PaneEl extends HTMLElement {
  _twRow?: Element;
}
/** A node applyThemeVars has written to; remembers which properties, to clear them next time. */
interface ThemedEl extends HTMLElement {
  _twAppliedVars?: string[] | null;
}
/** A single-select radio button carrying its option's real value (dataset stringifies). */
interface RadioBtn extends HTMLButtonElement {
  _twVal?: string | number;
}
/** setAttribute() / style.setProperty() taking a number as well as a string (the DOM
 *  stringifies either). Type-level only. */
interface Stringifying {
  setAttribute(name: string, value: string | number): void;
  style: { setProperty(name: string, value: string | number | null, priority?: string): void };
}
type Built<E extends Element> = E & Stringifying;
/** The labeled numeric field's spec (numField). */
// unit: muted suffix, also in the accessible name
interface NumSpec {
  label: string;
  value?: unknown;
  min?: unknown;
  max?: unknown;
  step?: unknown;
  soft?: boolean;
  row?: boolean;
  unit?: string;
  /** What Escape mid-scrub puts back, when the owner holds a finer value than the field shows (see dragGesture). */
  hold?: () => () => void;
  /** The control's value is this field's: its default stays as written (see onGrid). */
  exact?: boolean;
}
/** The numeric field's handle: set() coerces and fits, get() reads the fitted number. */
interface NumField {
  el: HTMLDivElement;
  set(v: number | string): void | boolean;
  get(): number;
  grid(v: number): number;
  stepBy(by: number): void;
  text(): string;
  range: [number, number];
}
/** The popover shell's handle (popover). */
interface Popover {
  open(): void;
  close(): void;
  isOpen(): boolean;
}
/** A control constructor: normalized meta in, handle out. The registry holds every one under
 *  the loose form; a lookup names the shape it expects — `getControl<TabsControl>("tabs")`. */
type ControlCtor<M = Meta, C = Control> = (meta: M, onChange?: OnChange) => C;

// ── helpers ──
// A word starts at a camel hump or where a capital opens a lowercase word ("myURLParser" → "My URL Parser").
// A key opening on one lowercase letter and capitals, or on an Apple OS, is a name written as meant ("sRGB", "iOS",
// "macOS", not "S RGB"), kept whole and the rest split after it ("sRGBGamut" → "sRGB Gamut"); a word ending in an
// acronym splits as any other ("showFPS" → "Show FPS").
const humanize = (s: string) =>
  s
    .replace(/([a-z])(?=[A-Z])|([A-Z\d])(?=[A-Z][a-z])/g, "$1$2 ")
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
const titleCase = (s: string) => {
  const m = /^(?:[a-z][A-Z]{2,}?|(?:mac|tv|watch|iPad|vision)OS)(?=[A-Z][a-z]|[^A-Za-z]|$)/.exec(s);
  return m ? `${m[0]} ${humanize(s.slice(m[0].length))}`.trim() : humanize(s);
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === "object";
// A number, or a numeric string: not null, "", " ", true or [], each of which `+x` reads as 0 or 1.
const numeric = (x: unknown) =>
  typeof x === "number" ? Number.isFinite(x) : typeof x === "string" && x.trim() !== "" && Number.isFinite(+x);
// Hex, any CSS color function, or a CSS gradient: routes a schema string to the color control.
const isColorStr = (v: unknown) =>
  typeof v === "string" &&
  /^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$|(oklch|oklab|rgba?|hsla?|hwb|lab|lch|color|(linear|radial|conic)-gradient)\()/i.test(
    v.trim(),
  );
// toFixed() throws past 100 digits, and a readout past 20 decimals is noise.
const MAX_FIXED = 20;
const stepPrecision = (step: number) => {
  const t = String(step);
  // String(1e-7) has no "." — read the exponent, or fine steps round to whole numbers.
  const e = /e-(\d+)$/i.exec(t);
  if (e) return Math.min(MAX_FIXED, Number(e[1]) + (t.split("e")[0].split(".")[1] || "").length);
  const i = t.indexOf(".");
  return i === -1 ? 0 : Math.min(MAX_FIXED, t.length - i - 1);
};
// Round to the min-anchored step grid. The anchor is rounded to the step's decimals too: a
// finer min put every grid point half a decimal off, and each re-round walked the value up.
const roundToStep = (v: number, min: number, step: number) => {
  if (!(step > 0)) return v;
  const p = stepPrecision(step),
    a = Number((+min).toFixed(p));
  // a huge value over a tiny step overflows; keep the raw
  const n = Math.round((v - a) / step);
  if (!Number.isFinite(n)) return v;
  return Number((a + n * step).toFixed(p));
};
// The reachable ends of a [min, max] step grid, so a clamp never lands off-grid; a range too
// narrow to hold a grid point pins to min. ±Infinity = open.
const gridEnds = (min: number, max: number, step: number, anchor = min): [number, number] => {
  const r = (v: number) => roundToStep(v, anchor, step);
  let lo = Number.isFinite(min) ? r(min) : -Infinity,
    hi = Number.isFinite(max) ? r(max) : Infinity;
  // A millionth of a step is float noise, not overshoot: 0.1 * 3's min rounds to 0.3, a hair under it, and trimmed to
  // 0.31.
  const eps = step * 1e-6;
  if (lo < min - eps) lo = r(lo + step);
  if (hi > max + eps) hi = r(hi - step);
  return lo > hi ? [min, min] : [lo, hi];
};
// A control's default is kept as written, on the step grid or off it, and so is a write of that same value (a reset,
// a restore), until it's touched; any other value lands on the grid. These serve that: whether a value sits on the grid
// (to float noise), its readout (the step's decimals on the grid, else ten significant digits, so a float's noise
// doesn't fill the row), the value as kept (snapped when it's only noise off the grid, 0.1 * 3), and where a key aimed
// at `to` lands from it: the grid point that way, never past the target (576.5 up by 1 is 577, as a number input
// steps; Home is the bound).
const onGrid = (v: number, anchor: number, step: number) =>
  Math.abs(roundToStep(v, anchor, step) - v) <= Math.min(step * 1e-6, 1e-9 * Math.max(1, Math.abs(v)));
const readNum = (v: number, anchor: number, step: number) =>
  onGrid(v, anchor, step) ? v.toFixed(stepPrecision(step)) : String(+v.toPrecision(10));
const asWritten = (v: number, anchor: number, step: number) =>
  onGrid(v, anchor, step) ? roundToStep(v, anchor, step) : v;
const stepToward = (v: number, to: number, anchor: number, step: number) => {
  const q = roundToStep(to, anchor, step);
  if (onGrid(v, anchor, step) || onGrid(to, anchor, step)) return q;
  return roundToStep(to > v ? (q > to ? q - step : q) : q < to ? q + step : q, anchor, step);
};
// By the span, then finer, a tenth at a time and at most twice, until each value the range was built around sits on the
// grid from min: a coarser grid would snap the default off what was written (37 over 0–110 to 40). A value finer still
// (3.14159) rounds to the last of those. A range across zero counts 0 among them, so -45's -135–135 steps by 1, not by
// 10 from -135 (…, -5, 5, …), which steps over 0. roundToStep anchors the grid at min rounded to the step's decimals,
// so min must keep its own decimals too (0.25 over 0.1 anchored at 0.3, and 1.25 came back 1.2); max joins them when a
// step within reach fits it, else the grid trims it as before.
const inferStep = (min: number, max: number, ...vals: number[]) => {
  const range = max - min;
  if (min < 0 && max > 0) vals.push(0);
  // A span under the finest step the bands reach (0.0001) starts at a hundredth of its own decade, or [5e-6, 0, 1e-5]
  // was 0–0.
  const base =
    range > 0 && range < 1e-4
      ? 10 ** Math.floor(Math.log10(range)) / 100
      : range <= 1
        ? 0.01
        : range <= 10
          ? 0.1
          : range <= 100
            ? 1
            : 10;
  const on = (n: number) => !Number.isFinite(n) || Math.abs(n - Math.round(n)) <= 1e-6;
  const fits = (step: number, vs: number[]) => on(min / Math.min(step, 1)) && vs.every((v) => on((v - min) / step));
  const finest = (vs: number[]) => {
    let step = base;
    for (let i = 0; i < 2 && !fits(step, vs); i++) step /= 10;
    return step;
  };
  const withMax = finest([...vals, max]);
  return fits(withMax, [...vals, max]) ? withMax : finest(vals);
};
// The range a value implies when no bound is given, widened by each value (defaultRange), and its step. A range
// mirrored about zero steps like its positive half (-0.5 by 0.01, like 0.5), not by its doubled span, and its ends keep
// 0 on the grid.
const derivedRange = (...vals: number[]) => {
  const rs = (vals.length ? vals : [0]).map(defaultRange);
  const min = Math.min(...rs.map((r) => r[0])),
    max = Math.max(...rs.map((r) => r[1]));
  return {
    min,
    max,
    step: min < 0 && min === -max ? inferStep(0, max, max, ...vals.map(Math.abs)) : inferStep(min, max, ...vals),
  };
};
// A console notice for a mistake. Its words live in the lazy heavy chunk (heavy.ts NOTICES), so a panel that makes none
// never downloads them; it lands a moment later, which a console doesn't mind.
// Once the heavy chunk is in (always on the single-file build), a notice prints at once, so code that reads the console
// right after the set() that caused it sees it; before, it waits for the chunk.
let says: ((kind: string, args: unknown[]) => void) | null = null;
const sayNow = (f: typeof says) => {
  says = f;
};
const notice = (kind: string, ...args: unknown[]) => {
  if (says) says(kind, args);
  else
    import("./heavy.js").then(
      (m) => m.notice(kind, args),
      () => {},
    );
};
// Normalize a slider-style range: an absent or non-finite bound derives from the values, an inverted pair swaps (with a
// note, given the control's label), and only then does an absent or unusable step infer, so a NaN min can't hand it a
// NaN span. Every range source funnels here.
const normalizeRange = (rawMin: unknown, rawMax: unknown, rawStep: unknown, vals: number[] = [], label?: string) => {
  const given = (n: unknown) => n != null && n !== "" && Number.isFinite(+n!);
  vals = vals.filter(Number.isFinite);
  const d = derivedRange(...vals);
  let min = given(rawMin) ? +rawMin! : d.min,
    max = given(rawMax) ? +rawMax! : d.max,
    step = +rawStep!;
  // One bound written at or past the values' own other end: that end derives from the written bound, as a bare number
  // its size would, and steps a span past it when that's still no range, so [5, 20] slides 20–60 and [0.5, 1] 1–2, not
  // 15–20 or 1–1.
  if (given(rawMin) !== given(rawMax) && !(max > min)) {
    const up = given(rawMin),
      b = up ? min : max,
      r = derivedRange(b);
    if (up) max = r.max > b ? r.max : b + r.max - r.min;
    else min = r.min < b ? r.min : b - r.max + r.min;
  }
  if (max < min) {
    if (label != null) notice("swap", label, min, max);
    [min, max] = [max, min];
  }
  if (!(step > 0) || step > max - min) step = given(rawMin) || given(rawMax) ? inferStep(min, max, ...vals) : d.step;
  return { min, max, step };
};
// One keyboard model for every 1-D range surface: arrows step (⇧ = ×10), Home/End snap to
// the ends, PageUp/Down jump by `page`. Null when the key isn't the range's to handle.
const rangeStep = (e: KeyboardEvent, cur: number, step: number, lo: number, hi: number, page: number | null = null) => {
  const coarse = e.shiftKey ? 10 : 1;
  switch (e.key) {
    case "ArrowRight":
    case "ArrowUp":
      return cur + step * coarse;
    case "ArrowLeft":
    case "ArrowDown":
      return cur - step * coarse;
    case "PageUp":
      return page != null ? cur + page : null;
    case "PageDown":
      return page != null ? cur - page : null;
    case "Home":
      return lo;
    case "End":
      return hi;
  }
  return null;
};
// Does a handle's pixel span [hx, hx+hw] overlap the label or value text?
const overlapsText = (m: number[], hx: number, hw: number) =>
  (hx < m[2] && hx + hw > m[1]) || (hx < m[4] && hx + hw > m[3]);
// The boxes that dodge reads, as [track width, label left, label right, readout left, readout right], measured when one
// of them changes size (fonts landing, a resize, a tab revealed, a longer readout) and `redo`ne then, rather than read on
// every move: a render that writes styles and then reads layout has the browser lay the panel out twice a frame through
// a drag. Without ResizeObserver each call reads, and redo runs once laid out and on a window resize.
const textBoxes = (wrap: HTMLElement, labelEl: HTMLElement, valueEl: HTMLElement, redo: () => void) => {
  let m: number[] | undefined;
  const read = () => {
    const ll = labelEl.offsetLeft,
      vl = valueEl.offsetLeft;
    return [wrap.offsetWidth, ll, ll + labelEl.offsetWidth, vl, vl + valueEl.offsetWidth];
  };
  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver(() => {
      m = read();
      redo();
    });
    for (const n of [wrap, labelEl, valueEl]) ro.observe(n);
  } else {
    onReady(redo);
    onLive(wrap, [[window, "resize"]], redo);
  }
  return () => m || read();
};
// Default range for a number with no bounds: 0–1 keeps 0–1, a positive spans 0–3× (100 as a
// last resort), and a negative spans that much either side of zero, so it can still cross it
// (rotate: -45 → −135 to 135).
const defaultRange = (v: number): [number, number] => {
  // NaN would span NaN–NaN; every entry point reads it as 0, as a verbose slider does
  if (!Number.isFinite(v)) return [0, 1];
  const x3 = Number((Math.abs(v) * 3).toPrecision(12)); // 2.3 × 3 is 6.8999…, which the grid trimmed to 6.8
  if (v >= 0) return [0, v <= 1 ? 1 : x3 || 100];
  const m = v >= -1 ? 1 : x3;
  return [-m, m];
};

// An option is a string, a { value, label } object, or a bare primitive that is its own value.
const optValue = (o: Option) => (o == null ? undefined : typeof o === "object" ? o.value : o);
// An object's readable form: its JSON, or String() when it can't be stringified (a cycle).
const json = (v: unknown) => {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
};
// A string option shows as written ("px", "sRGB"): it's the author's text, not a key. A { value }
// option with no label reads as its value's string; an object with neither, as its JSON.
const optLabel = (o: Option) =>
  o == null
    ? ""
    : typeof o === "string"
      ? o
      : typeof o === "object"
        ? (o.label ?? (o.value !== undefined ? String(o.value) : json(o)))
        : String(o);

// The DOM factory, typed by tag like createElement (svgEl in heavy.ts is its SVG twin). A field it
// makes is a setting, not a form: autofill and the password managers leave it alone.
const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  html?: string,
): Built<HTMLElementTagNameMap[K]> => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  if (tag == "input" || tag == "textarea")
    (n.setAttribute("autocomplete", "off"),
      n.setAttribute("data-1p-ignore", ""),
      n.setAttribute("data-lpignore", "true"));
  return n;
};
// Every <button> is type="button" — inside a host's <form> the default would submit — and
// text goes through textContent, never innerHTML: labels are host data.
const btn = (cls: string, html?: string) => {
  const b = el("button", cls, html);
  b.type = "button";
  return b;
};
const txt = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text: string) => {
  const n = tag === "button" ? btn(cls) : el(tag, cls);
  n.textContent = text;
  return n as Built<HTMLElementTagNameMap[K]>;
};
// Stop a node's pointer events and clicks leaking to the page behind it.
const stopPointerLeak = (node: EventTarget) =>
  ["pointerdown", "pointermove", "pointerup", "click"].forEach((t) =>
    node.addEventListener(t, (e) => e.stopPropagation()),
  );
// Run fn next frame and again once web fonts load — font swaps change the metrics controls measure.
const onReady = (fn: () => void) => {
  requestAnimationFrame(fn);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fn);
};
// Whether a node is in the page: connected, or in a closed pane whose row is (a pane is taken out of the document
// once it has faded, and put back on the next open).
const inPage = (n: Element | null | undefined): boolean =>
  !!n && (n.isConnected || inPage(n.closest<PaneEl>(".twk-portal")?._twRow));
// The life of a node bound to page-wide events, as a test of whether it's over: pending until it's first in the page
// (a host appends right after building, so that's looked for next frame as well as on each test), then in the page
// (connected, or parked in a closed pane), then gone once it has left the page. destroy() marks the owner: gone even
// if it never mounted.
const lifeOf = (owner: Element) => {
  let seen = false;
  const gone = () => {
    const here = inPage(owner);
    seen ||= here;
    return !here && (seen || !!owner.closest("[data-twk-destroyed]"));
  };
  gone();
  if (!seen) requestAnimationFrame(gone);
  return gone;
};
// Listen on global targets for a DOM-bound owner while it's connected; the first event after it's gone (lifeOf) drops
// the listener set. Returns the release fn.
const onLive = (owner: Element, targets: Array<[EventTarget, string]>, fn: (e?: Event) => void) => {
  const gone = lifeOf(owner);
  const h = (e: Event) => {
    if (gone()) off();
    else if (owner.isConnected) fn(e);
  };
  const off = () => targets.forEach(([t, ev]) => t.removeEventListener(ev, h));
  targets.forEach(([t, ev]) => t.addEventListener(ev, h));
  return off;
};
// Ask every measured surface to re-measure next frame after a display:none → shown flip.
// Namespaced, not a real "resize": host pages listen to that.
const requestReflow = () => requestAnimationFrame(() => window.dispatchEvent(new Event("twk-reflow")));
// Toggle .is-hover while the pointer is over a node; onEnter runs on entry.
const wireHoverClass = (el: HTMLElement, onEnter: () => void) => {
  el.addEventListener("pointerenter", () => {
    el.classList.add("is-hover");
    onEnter();
  });
  el.addEventListener("pointerleave", () => el.classList.remove("is-hover"));
};
// ── Quiet mouse focus — :focus-visible always matches a focused text field, so a plain
// click drew the keyboard ring. One document-level modality note: a pointer press quiets
// the next focus, any key restores the ring. Installs once per page. ──
let pointerModality = false;
if (typeof document !== "undefined") {
  document.addEventListener(
    "pointerdown",
    () => {
      pointerModality = true;
    },
    true,
  );
  document.addEventListener(
    "keydown",
    () => {
      pointerModality = false;
    },
    true,
  );
}
const quietFocus = (input: HTMLElement) => {
  input.addEventListener("focus", () => input.classList.toggle("twk-focus-quiet", pointerModality));
  input.addEventListener("blur", () => input.classList.remove("twk-focus-quiet"));
};
// The part of the page on screen, as [left, top, right, bottom] in the px that getBoundingClientRect and position:
// fixed use. Pinch zoom or an on-screen keyboard leaves it smaller than the window, so a pane placed by the window could
// open off screen or under the keyboard.
// `z`: in the px of a node drawn at that zoom (zoomOf).
const onScreen = (z = 1): [number, number, number, number] => {
  const v = window.visualViewport,
    s: number[] = v
      ? [v.offsetLeft, v.offsetTop, v.offsetLeft + v.width, v.offsetTop + v.height]
      : [0, 0, window.innerWidth, window.innerHeight];
  return s.map((n) => n / z) as [number, number, number, number];
};
// The zoom a node is drawn at: CSS `zoom` on it or an ancestor, <html>'s included. A portal's left, top and width are
// in its own px, which that zoom scales again, where getBoundingClientRect and the pointer give the screen's: under
// `zoom: 2` a pane landed twice as far off and twice as wide. Where the browser has no currentCSSZoom, the product of
// each ancestor's computed zoom, which is the same number.
const zoomOf = (n: Element) => {
  const cz = (n as Element & { currentCSSZoom?: number }).currentCSSZoom;
  if (cz) return cz;
  let z = 1;
  for (let e: Element | null = n; e; e = e.parentElement) z *= parseFloat(getComputedStyle(e).zoom) || 1;
  return z;
};
// A screen rect in the px of a node drawn at zoom `z`.
const inPx = (r: DOMRect, z: number) =>
  z === 1
    ? r
    : {
        left: r.left / z,
        right: r.right / z,
        top: r.top / z,
        bottom: r.bottom / z,
        width: r.width / z,
        height: r.height / z,
      };
/** Place a portaled popover under its trigger, flipping above when it won't fit, clamped into
 *  the part of the page on screen. width:"match" sizes it to the trigger; align:"end" lines up the right edges.
 *  `tall` is the tallest it grows while open: the side it opens on has room for that. */
export const placeBelow = (
  trigger: Element,
  pop: HTMLElement,
  {
    width,
    fallbackH = 300,
    tall = 0,
    gap = 6,
    align = "start",
    prefer = "below",
  }: {
    width?: number | "match";
    fallbackH?: number;
    tall?: number;
    gap?: number;
    align?: "start" | "end" | "center";
    prefer?: "above" | "below";
  } = {},
) => {
  const z = zoomOf(pop),
    r = inPx(trigger.getBoundingClientRect(), z),
    [sl, st, sr, sb] = onScreen(z);
  if (width === "match") pop.style.width = r.width + "px";
  // drawn width, which min-width may hold above a match
  const w = pop.offsetWidth || (width === "match" ? r.width : width || 0);
  // A match held wider by min-width grows left from the trigger's right edge, so under a row narrower than the
  // panel's own (one control mounted in a small host) it still ends where the row does.
  const end = align === "end" || (width === "match" && w > r.width + 0.5);
  const x = end ? r.right - w : align === "center" ? r.left + r.width / 2 - w / 2 : r.left;
  pop.style.left = Math.max(sl + 8, Math.min(x, sr - w - 8)) + "px";
  const h = pop.offsetHeight || fallbackH;
  const below = sb - r.bottom,
    above = r.top - st,
    need = Math.max(h, tall) + 12;
  // The preferred side if it fits, else the other if it fits, else whichever has more room.
  const fitsBelow = below >= need,
    fitsAbove = above >= need;
  const goAbove =
    prefer === "above" ? fitsAbove || (!fitsBelow && above >= below) : !fitsBelow && (fitsAbove || above > below);
  const top = goAbove ? r.top - h - gap : r.bottom + gap;
  // onto the screen; one taller than the room keeps its top edge on it, so its start can be read and it scrolls
  pop.style.top = Math.max(st + gap, Math.min(top, sb - h - gap)) + "px";
  // For the CSS entrance: the side it opened on, and its height.
  pop.dataset.side = goAbove ? "above" : "below";
  pop.style.setProperty("--twk-pop-h", String(h));
};

// ── Theming — the panel runs on --twk-* custom properties, so a theme is a set of those vars, which applyThemeVars
// sets inline. A key that isn't a token is skipped out loud.
const resolveTheme = (theme: Theme | null | undefined): ThemeVars | null => {
  if (!theme || typeof theme !== "object") return null;
  const out: ThemeVars = {};
  for (const [k, v] of Object.entries(theme)) {
    if (v == null) continue; // unset, as an optional spread leaves a key
    if (k.startsWith("--twk-")) out[k] = String(v);
    else notice("theme", k);
  }
  return Object.keys(out).length ? out : null;
};
// Clear the previous application first, so a partial theme reverts what it no longer names.
const applyThemeVars = (node: ThemedEl | null | undefined, vars: ThemeVars | null | undefined) => {
  if (!node) return;
  if (node._twAppliedVars) for (const k of node._twAppliedVars) node.style.removeProperty(k);
  node._twAppliedVars = vars ? Object.keys(vars) : null;
  if (vars) for (const k in vars) node.style.setProperty(k, vars[k]);
};
// Watch the page for a [data-twk-scheme] pin set, changed or dropped. CSS re-themes what the cascade reaches; what it
// can't (a portal on <body>, a canvas, a shadow panel) follows through this. Returns the release.
const watchScheme = (fn: MutationCallback) => {
  if (typeof MutationObserver !== "function") return () => {};
  const obs = new MutationObserver(fn);
  obs.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["data-twk-scheme"] });
  return () => obs.disconnect();
};
// Carry a forced scheme onto a node portaled to <body>, where the cascade can't reach. Copy
// the WINNING scheme, not the nearest pin: pins resolve flat (light outranks dark; tweaks.css).
// A carry that changes nothing writes nothing: every open pane watches these writes, and setting the pin it already
// has would still wake a second pane (a shadow's color pane), whose own write wakes the first, without end.
const carryScheme = (portal: Element, anchor: Element | null | undefined) => {
  const s = anchor?.closest('[data-twk-scheme="light"]')
    ? "light"
    : anchor?.closest('[data-twk-scheme="dark"]')
      ? "dark"
      : null;
  if (!s) portal.removeAttribute("data-twk-scheme");
  else if (portal.getAttribute("data-twk-scheme") != s) portal.setAttribute("data-twk-scheme", s);
};
// …and the anchor panel's live theme (read at carry time — setTheme() swaps the object).
// A shadow panel's portal host (shadow-root.ts) also takes the panel's tokens, which page CSS set on the panel's host.
const carrySkin = (portal: HTMLElement, anchor: Element | null | undefined) => {
  // a pane keeps the theme it took, for a pane opened from a row inside it
  applyThemeVars(
    portal,
    ((portal as PanelEl)._twTheme = anchor?.closest<PanelEl>(".twk-panel, .twk-portal")?._twTheme),
  );
  carryScheme(portal, anchor);
  ((anchor?.getRootNode() as ShadowRoot | undefined)?.host as any)?._twSync?.();
};

// ── Shadow roots: a panel built with opts.shadow lives in its host's shadow root, and its portals in a second host on
// <body> (shadow-root.ts), where a transformed ancestor can't capture them. home(): where a portal from `n` goes: that
// panel's portal root, the kit's own root `n` is already in (a portal's, or a shadow panel's before its dressing
// lands), else <body>, as for a light panel inside a page's own web component.
// activeIn(): focus as `n`'s tree sees it, since document.activeElement stops at a shadow host. holds(): `t` is in
// `box`,
// or is the host `box`'s tree shows as, the relatedTarget of focus crossing between a panel's root and its portals'. ──
// Inside an open <dialog>, portals go in the dialog: a modal one makes the rest of the page inert, so a pane on <body>
// would show under it and take no clicks.
const top = (n: Element) => n.closest?.("dialog[open]") || document.body;
const home = (n: Node): Node => {
  const h = (n.getRootNode() as ShadowRoot).host as any;
  return h ? h._twPortal || (h.matches(".twk-host, .twk-portal-host") ? h.shadowRoot : top(h)) : top(n as Element);
};
const activeIn = (n: Node) => (n.getRootNode() as Document | ShadowRoot).activeElement;
// Focus in `box`, or in an open pane opened from inside it: a pane is portaled out of its row.
const focusIn = (box: Node) => {
  let t: Node | null = activeIn(box);
  if (box.contains(t)) return true;
  for (let i = openPops.length; i--;) {
    const p = openPops[i];
    if (p.pop.contains(t) || p.pop.contains(activeIn(p.pop))) t = p.trigger;
  }
  return !!t && box.contains(t);
};
const holds = (box: Node, t: Node | null) => !!t && (box.contains(t) || t === (box.getRootNode() as ShadowRoot).host);
// opts.shadow (a panel, mountControl, createColorPicker): `root` goes in a shadow root on a host of its own, hidden
// until shadow-root.ts has styled it. Returns what goes in the page, the promise `ready` waits for (it holds the
// dressing's own teardown), and the teardown, which waits for the dressing if a destroy() comes first. A dressing that
// fails, its chunk or dress() itself, costs the styling and no more: the root shows, unstyled, and works.
const isolate = (root: HTMLElement, shadow: boolean | { href?: string } | undefined) => {
  if (!shadow) return { box: root, end: () => {} };
  const box = el("twk-host" as "div", "twk-host");
  box.attachShadow({ mode: "open" }).append(root);
  root.classList.add("twk-in-shadow");
  box.style.visibility = "hidden";
  const dressed = import("./shadow-root.js")
    .then((m) => m.dress(box, root, shadow))
    .catch((e) => {
      box.style.visibility = "";
      console.error("[tweaks] shadow:", e);
    });
  return {
    box,
    dressed,
    end: () => {
      box.remove();
      dressed.then((stop) => stop && stop());
    },
  };
};
// Put a portal where `from`'s portals go; in a shadow root .twk-in-shadow leaves its tokens to that root's :host.
const portalTo = (n: HTMLElement, from: Node) => {
  const h = home(from);
  n.classList.toggle("twk-in-shadow", h.nodeType == 11); // a shadow root
  if (n.parentNode !== h) h.appendChild(n);
};

// ── Popover — the portal-to-<body> shell behind every transient surface. Opens under its
// trigger at its width (unless opts.width), carries the host theme, closes on outside-press / Esc / scroll-out.
// Globally
// single-open, but for a pane opened from a row inside the open one (a shadow's color): that one stays open under it,
// and closes it when it goes. onOpen runs once it's placed at real size; onReflow on resize while open. ──
// The open panes, outermost first.
const openPops: { close: () => void; trigger: HTMLElement; pop: HTMLElement }[] = [];
// Closes the open popover when its trigger lives inside `owner`.
const closeActivePopover = (owner: Element) => openPops.find((p) => owner.contains(p.trigger))?.close();
function popover(
  root: HTMLElement,
  trigger: HTMLButtonElement,
  pop: HTMLElement,
  opts: {
    width?: number | "match";
    fallbackH?: number;
    tall?: number;
    align?: "start" | "end";
    /** What it is placed against, when that isn't the trigger: a row whose trigger is only part of it. */
    anchor?: Element;
    /** Places it, in placeBelow's stead. */
    place?: typeof placeBelow;
    movable?: boolean;
    onOpen?: () => void;
    onReflow?: () => void;
    initialFocus?: () => HTMLElement | null | undefined;
  } = {},
): Popover {
  let open = false,
    unscheme = () => {},
    removeTimer: ReturnType<typeof setTimeout> | undefined,
    byPointer = false,
    sizeObs: ResizeObserver | null = null;
  const anchor = opts.anchor || trigger;
  const me = { trigger, pop, close: () => close() };
  // Whether `has` holds for this pane or one opened from inside it, which counts as part of it.
  const mine = (has: (p: HTMLElement) => boolean) => openPops.slice(openPops.indexOf(me)).some((p) => has(p.pop));
  // Focus goes back to the row as the pane was opened: quietly after a click, even when an Escape closes it.
  // preventScroll: a pane closed by a scroll that took its row out of view mustn't scroll the page back to it.
  const refocus = () => trigger.focus({ focusVisible: !byPointer, preventScroll: true });
  pop.classList.add("twk-portal"); // portal-wide CSS rules key off this
  (pop as PaneEl)._twRow = trigger; // what its content's lifeOf asks, once it's closed and out of the document
  // A pane is a dialog named for its row, unless it says what it is (a list's listbox, the presets menu).
  if (!pop.hasAttribute("role")) pop.setAttribute("role", "dialog");
  if (!trigger.hasAttribute("aria-haspopup")) trigger.setAttribute("aria-haspopup", pop.getAttribute("role")!);
  const named = pop.hasAttribute("aria-label") || pop.hasAttribute("aria-labelledby");
  // ⌥⌫ (the panel's reset chord) in a pane is its row's: the pane is portaled out of the row that listens for it.
  pop.addEventListener("keydown", (e) => {
    if (!e.altKey || e.metaKey || e.ctrlKey || (e.key != "Backspace" && e.key != "Delete") || e.defaultPrevented)
      return;
    e.stopPropagation();
    const K = (trigger.ownerDocument.defaultView || window).KeyboardEvent, // the row's own window's (an iframe's)
      k = new K("keydown", { key: e.key, altKey: true, bubbles: true, cancelable: true, composed: true });
    if (!trigger.dispatchEvent(k)) e.preventDefault();
  });
  // A closed pop stays in the DOM at opacity 0; inert keeps it out of the tab order and a11y tree.
  pop.inert = true;
  // Relay pointerdowns to the host panel's edit hook — on <body>, its own listener can't see them.
  stopPointerLeak(pop); // on <body>, outside the panel's own pointer-stop
  // A scroll carries the pop along at its offset from the trigger (follow) instead of
  // re-placing it; once the row has left the viewport the pop closes.
  let dx = 0,
    dy = 0;
  // A movable pane drags by its edge (heavy.ts dragPane, bound on the first open); `st` is the state the two share.
  const st = { open: false, moved: false };
  let dragBound = false;
  const keepInView = (m = 8) => {
    const [sl, st, sr, sb] = onScreen(zoomOf(pop));
    // its top-left corner stays on screen when it's bigger than the room, as placeBelow keeps it
    pop.style.left = Math.max(sl + 8, Math.min(parseFloat(pop.style.left), sr - pop.offsetWidth - 8)) + "px";
    pop.style.top = Math.max(st + m, Math.min(parseFloat(pop.style.top), sb - pop.offsetHeight - m)) + "px";
  };
  // `hold` keeps it where it is, on screen (placeBelow's 6px from the edge), instead of placing it against its row.
  const place = (hold?: boolean) => {
    if (st.moved) keepInView();
    else if (hold) keepInView(6);
    else (opts.place || placeBelow)(anchor, pop, { ...opts, width: opts.width ?? "match" });
    const r = inPx(anchor.getBoundingClientRect(), zoomOf(pop));
    dx = parseFloat(pop.style.left) - r.left;
    dy = parseFloat(pop.style.top) - r.top;
  };
  // A detached trigger has a zero rect: if the host has unmounted the panel, close instead.
  const reflow = () => {
    if (open) {
      if (!root.isConnected) return close();
      place();
      opts.onReflow && opts.onReflow();
    }
  };
  const follow = () => {
    if (!open) return;
    if (!root.isConnected) return close();
    const r = anchor.getBoundingClientRect();
    // a floating panel scrolls, and clips its rows (an inline one holds them all)
    const sr = trigger.closest(".twk-panel, .twk-portal")?.getBoundingClientRect();
    // hidden, or scrolled out
    if (
      !(r.width || r.height) ||
      r.bottom < 0 ||
      r.top > window.innerHeight ||
      r.right < 0 ||
      r.left > window.innerWidth ||
      (sr?.height && (r.bottom < sr.top || r.top > sr.bottom))
    )
      return close();
    const z = zoomOf(pop);
    pop.style.left = r.left / z + dx + "px";
    pop.style.top = r.top / z + dy + "px";
  };
  // the path, as a shadow host retargets e.target
  const onOutside = (e: PointerEvent) => {
    const p = e.composedPath();
    if (!p.includes(root) && !mine((n) => p.includes(n))) close();
  };
  // Escape closes and stops propagation, so a host dialog doesn't close too. A field reverting an edit stops it first.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open && !e.defaultPrevented && openPops[openPops.length - 1] == me) {
      e.preventDefault();
      e.stopPropagation();
      close();
      refocus();
    }
  };
  // Focus leaving both the pop and its trigger closes. A blur with no relatedTarget is
  // ambiguous (a press on a drag surface inside the pop blurs to <body> too), so the modality
  // note decides. A Tab that lands outside the panel comes back to the trigger a tick later.
  const onFocusOut = (e: FocusEvent) => {
    if (!open) return;
    // WebKit sends a press on what takes no focus to the modal <dialog> the pane is in (through any shadow root),
    // where others send it nowhere.
    const to = e.relatedTarget as Element | null;
    let n: Node | null = to?.localName == "dialog" ? pop : null;
    while (n && n != to) n = n.parentNode || (n as ShadowRoot).host;
    const t = n ? null : to;
    if (!t && !document.hasFocus()) return; // the window lost focus (a file dialog, another app): the pane waits for it
    if (t ? root.contains(t) || mine((n) => n.contains(t)) : pointerModality) return;
    // Focus crossing between a shadow panel's root and its portals' root reads as their host: look where it landed.
    if (t && (holds(root, t) || holds(pop, t))) {
      setTimeout(() => {
        if (open && !root.contains(activeIn(root)) && !pop.contains(activeIn(pop))) close();
      }, 0);
      return;
    }
    close();
    if (t && !trigger.closest(".twk-panel, .twk-portal")?.contains(t))
      setTimeout(() => {
        if (!open && activeIn(t) === t) trigger.focus();
      }, 0);
  };
  root.addEventListener("focusout", onFocusOut);
  pop.addEventListener("focusout", onFocusOut);
  const firstFocusable = () =>
    pop.querySelector<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    );
  // Re-carry the host scheme + theme while open: the cascade can't reach <body>, so a mid-open
  // flip would strand a mismatched popover. The pane's own write wakes this too, and ends there: a carry that changes
  // nothing writes nothing (carryScheme).
  const recarry = () => carrySkin(pop, root);
  const openPop = () => {
    if (open) return; // a second open would stack a second set of observers that close() can't reach
    // close any other open popover first: all but one this trigger sits in
    for (let p; (p = openPops[openPops.length - 1]) && !p.pop.contains(trigger);) p.close();
    openPops.push(me);
    open = st.open = true;
    root.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
    // the row's name as it reads now (a fill's trigger says Solid or gradient), not its readout; a label's first text,
    // before any hint marker
    if (!named) {
      const l = trigger.querySelector(".twk-trigger-label") || root.querySelector(".twk-row-label, .twk-select-label");
      pop.setAttribute(
        "aria-label",
        trigger.getAttribute("aria-label") || (l?.firstChild || trigger).textContent!.trim(),
      );
    }
    // Reopened mid-fade, it's still in the page; re-appending would kill the transition, so it reverses in place.
    // a pop parked in its row isn't fading
    clearTimeout(removeTimer);
    const fading = pop.parentNode === home(root);
    st.moved = false;
    byPointer = pointerModality;
    pop.classList.toggle("is-still", !byPointer); // opened from the keyboard: no entrance
    pop.inert = false;
    if (!fading) portalTo(pop, root);
    if (!dragBound && opts.movable !== false) {
      dragBound = true;
      import("./heavy.js").then(
        (m) => m.dragPane(pop, st, place),
        () => {},
      );
    }
    carrySkin(pop, root);
    window.addEventListener("twk-retheme", recarry); // setTheme() while open
    unscheme = watchScheme(recarry); // host scheme flip while open
    // Place with transitions off: the recorded side and height set the closed state the entrance starts from.
    if (fading) place();
    else {
      pop.style.transition = "none";
      place();
      void pop.offsetWidth;
      pop.style.transition = "";
    }
    // A pane that changes size while open (a mode switch, a gradient's rows) holds its top edge, so the switch just
    // pressed stays under the pointer: it grows down, over its row if it opened above, and moves only to stay on
    // screen.
    if (typeof ResizeObserver === "function") {
      sizeObs = new ResizeObserver(() => {
        if (open) place(true);
      });
      sizeObs.observe(pop);
    }
    requestAnimationFrame(() => {
      if (!open) return; // a same-tick close already ran
      pop.classList.add("is-open");
      opts.onOpen && opts.onOpen();
      place(); // render at real size, then re-place
      // Focus moves into the pop, or Tab walks past the portaled node at the end of <body>.
      // initialFocus wins over the first focusable; a pointer-opened pop takes focus quietly.
      if (!pop.contains(activeIn(pop))) {
        const f = (opts.initialFocus && opts.initialFocus()) || firstFocusable();
        if (f) f.focus({ focusVisible: !pointerModality });
      }
    });
    // Unmount watchdog: a host removing the panel while open (an SPA route change) would
    // otherwise strand the portaled pop on screen. It also keeps the pane on its row when the row moves with no scroll
    // (a folder above it folding, the page's layout shifting), following once the row's spot has changed. A press
    // is no move: it scales the row a touch, and its rect with it, so the watch waits out the press and its release.
    let at: string | undefined,
      pressed = 0;
    requestAnimationFrame(function watch() {
      if (!open) return;
      if (!root.isConnected) return close();
      const now = performance.now();
      if (trigger.matches(":active")) pressed = now;
      if (now - pressed > 300) {
        const r = anchor.getBoundingClientRect(),
          k = r.left + " " + r.top + " " + r.width;
        if (at && k !== at) follow();
        at = k;
      }
      requestAnimationFrame(watch);
    });
    // Capture phase: the panel's own stopPointerLeak would swallow the event before it bubbles.
    // skip the opening click
    setTimeout(() => {
      if (open) document.addEventListener("pointerdown", onOutside, true);
    }, 0);
    document.addEventListener("keydown", onKey); // Esc closes from anywhere while open
    // capture: inner scrollers move the row too
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", reflow);
  };
  const close = () => {
    // a pane opened from inside this one goes first, handing focus back to its row here
    const i = openPops.indexOf(me);
    if (i >= 0) for (const p of openPops.splice(i).reverse()) p != me && p.close();
    // Focus stranded inside the pop returns to the trigger before the node is removed.
    if (pop.contains(activeIn(pop))) refocus();
    open = st.open = false;
    pop.classList.toggle("is-still", !pointerModality); // closed by a key: gone at once
    root.classList.remove("is-open");
    pop.classList.remove("is-open");
    pop.inert = true;
    trigger.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", onOutside, true);
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("scroll", follow, true);
    window.removeEventListener("resize", reflow);
    window.removeEventListener("twk-retheme", recarry);
    unscheme();
    sizeObs?.disconnect();
    sizeObs = null;
    removeTimer = setTimeout(() => {
      if (!open) pop.remove();
    }, 200); // remove the portaled node once it's faded out
  };
  // a disabled trigger stays inert to a synthetic click
  trigger.addEventListener("click", () => {
    if (trigger.disabled) return;
    open ? close() : openPop();
  });
  return { open: openPop, close, isOpen: () => open };
}

const REDUCE_MOTION: { matches: boolean } =
  typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
// ── Motion tokens — EASE_SPRING is the JS literal of the CSS --twk-ease-spring: WAAPI and
// nodes outside a .twk-panel can't read the custom property. ──
const EASE_SPRING = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASE_GLIDE = "cubic-bezier(0.34, 1.2, 0.64, 1)"; // press glide with a light overshoot
// Liquid pill stretch (segmented + tabs): a one-shot scaleX overshoot, origin pinned to the
// trailing edge so it reads directional. dir>0 = moving right.
const stretchPill = (pill: HTMLElement, dir: number) => {
  if (REDUCE_MOTION.matches) return;
  pill.style.transformOrigin = dir > 0 ? "left center" : "right center";
  pill.animate?.([{ transform: "scaleX(1)" }, { transform: "scaleX(1.18)" }, { transform: "scaleX(1)" }], {
    duration: 300,
    easing: EASE_SPRING,
  });
};
// Slide a pill to the active child of `container`, along a row or down a grid. The box reads come before the writes so
// a measure can't force an extra layout; a move along a row gets the stretch. Only a pick by pointer moves: one by a key,
// an undo or a restore, and every re-measure, lands at once (.is-still).
const measurePill = (container: Element, pill: HTMLElement, animate?: boolean) => {
  const a = container.querySelector<HTMLElement>('[data-active="true"]');
  if (!a) return;
  const x = a.offsetLeft,
    y = a.offsetTop,
    w = a.offsetWidth,
    h = a.offsetHeight,
    px = parseFloat(pill.style.left);
  animate &&= pointerModality;
  pill.classList.toggle("is-still", !animate);
  if (animate && y === parseFloat(pill.style.top) && x !== px) stretchPill(pill, x > px ? 1 : -1);
  Object.assign(pill.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
};
// A pill in `box` that follows the box's size: laid out, fonts landed, a tab page revealed or a row narrowed. `is-ready`
// marks it measured and showing; it drops while the box is hidden, so a pick made then lands on reveal rather than
// sliding from where it was measured last. Returns the measure, for a pick to slide it.
const addPill = (box: HTMLElement, cls: string) => {
  const pill = el("div", cls);
  box.append(pill);
  if (typeof ResizeObserver === "function")
    new ResizeObserver(() => {
      measurePill(box, pill);
      box.classList.toggle("is-ready", !!box.offsetWidth);
    }).observe(box);
  return (animate?: boolean) => measurePill(box, pill, animate);
};
// Slider rubber-band (slider + interval): dragged past an end by more than a 32px dead zone, the
// track widens toward the cursor, up to 8px on a sqrt falloff over the next 200px. rect is the wrap's box at press.
const RUBBER_DEAD = 32,
  RUBBER_RANGE = 200,
  RUBBER_MAX = 8;
const rubberBand = (track: HTMLElement, rect: DOMRect, clientX: number) => {
  const over = clientX < rect.left ? clientX - rect.left : clientX > rect.right ? clientX - rect.right : 0;
  const s = Math.sign(over) * RUBBER_MAX * Math.sqrt(clamp((Math.abs(over) - RUBBER_DEAD) / RUBBER_RANGE, 0, 1));
  track.style.width = s ? `calc(100% + ${Math.abs(s)}px)` : "";
  track.style.transform = s < 0 ? `translateX(${s}px)` : "";
};
// Release: spring the track home, then drop the transition so the next drag tracks 1:1.
const rubberRelease = (track: HTMLElement) => {
  track.style.transition = `width 0.35s ${EASE_SPRING}, transform 0.35s ${EASE_SPRING}`;
  track.style.width = "";
  track.style.transform = "";
  setTimeout(() => {
    track.style.transition = "";
  }, 360);
};

// Disable a row: `inert` goes on the children, not the row — an inert element hit-tests like
// pointer-events:none, so an inert row would never show its not-allowed cursor.
const setDisabled = (node: HTMLElement, d: boolean) => {
  // a closed popover child keeps its own inert
  node.classList.toggle("is-disabled", d);
  for (const c of node.children) if (!c.classList.contains("twk-portal")) (c as HTMLElement).inert = d;
  // an open pane is portaled out of reach of inert: a control disabled mid-edit closes it
  if (d) closeActivePopover(node);
};
// Collapse a section: the fold class, aria-expanded, and `inert` on the body so hidden controls leave the tab order.
const setCollapsed = (root: Element, toggle: Element, body: HTMLElement, c: boolean) => {
  root.classList.toggle("is-collapsed", c);
  toggle.setAttribute("aria-expanded", String(!c));
  body.inert = c;
};
// …and animate the fold over only the visible height: content past the height cap or the window would otherwise stall,
// then snap. Without the Animations API, or with reduced motion, the CSS transition runs; `done` runs once settled.
type Folding = HTMLElement & { _twFold?: Animation | null };
const foldBody = (root: Element, toggle: Element, body: Folding, c: boolean, done?: () => void) => {
  if (REDUCE_MOTION.matches || typeof body.animate !== "function") {
    setCollapsed(root, toggle, body, c);
    if (done) setTimeout(done, 370);
    return;
  }
  // Everything read before the class flips, so a collapse forces no layout after it.
  const r = body.getBoundingClientRect(),
    from = r.height; // mid-fold, the height it's drawn at
  // border-box, so the cap includes the padding
  const panel = root.closest<HTMLElement>(".twk-panel"),
    cs = panel && getComputedStyle(panel),
    maxH = cs ? parseFloat(cs.maxHeight) : NaN;
  const capBottom =
    cs && panel.dataset.mode === "floating" && maxH >= 0
      ? panel.getBoundingClientRect().top + maxH - parseFloat(cs.paddingBottom) - parseFloat(cs.borderBottomWidth)
      : Infinity;
  const room = Math.max(0, Math.min(window.innerHeight, capBottom) - r.top),
    easing = getComputedStyle(body).getPropertyValue("--twk-ease-fold").trim();
  body._twFold?.cancel();
  body._twFold = null;
  body.style.transition = "none";
  body.style.gridTemplateRows = "";
  setCollapsed(root, toggle, body, c);
  let to = 0; // collapsed is always 0
  if (!c) {
    // Finish the folder's padding transition first: it's hidden under the fold, and the end height must include it.
    for (const a of body.firstElementChild?.getAnimations?.() ?? [])
      if ((a as CSSTransition).transitionProperty !== "opacity") a.finish();
    to = body.getBoundingClientRect().height;
  }
  const f = Math.min(from, room),
    t = Math.min(to, room);
  // fill: forwards holds the last frame until the 1fr comes off; otherwise one frame would draw the whole body.
  const finish = () => {
    body.style.gridTemplateRows = "";
    void body.offsetHeight;
    body._twFold?.cancel();
    body._twFold = null;
    body.style.transition = "";
    done?.();
  };
  if (Math.abs(f - t) < 1) return finish();
  body.style.gridTemplateRows = "1fr"; // the rows stay laid out under the fold, clipped from the bottom
  const a = (body._twFold = body.animate([{ height: f + "px" }, { height: t + "px" }], {
    duration: 350,
    easing,
    fill: "forwards",
  }));
  // Started at the click's frame rather than the next: the first frame drawn is already on its way, so the fold
  // answers the click at once. Where there's no document timeline to read, it starts when the browser would start it.
  const now = document.timeline?.currentTime;
  if (now != null) a.startTime = now;
  a.onfinish = () => {
    if (body._twFold === a) finish();
  };
};
// The button whose (stringified) value is active — or, when none matches, the first: the
// group's roving tab stop. Only an empty group gives −1.
const activeIndex = (btns: RadioBtn[], value: unknown) => {
  const i = btns.findIndex((b) => b.dataset.value === String(value));
  return i < 0 && btns.length ? 0 : i;
};
// Reflect a single-select value onto a radio group: data-active, aria-checked, and a roving
// tabindex. Paint follows the real match; the tab stop follows activeIndex's fallback.
const setRadioActive = (btns: RadioBtn[], value: unknown) => {
  const stop = activeIndex(btns, value);
  btns.forEach((b, k) => {
    const on = b.dataset.value === String(value);
    b.dataset.active = String(on);
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = k === stop ? 0 : -1;
  });
};
// A single-select radio button. _twVal carries the option's real value — dataset stringifies,
// so a keyboard pick off dataset.value turned a numeric option into a string.
const radioButton = (cls: string, o: Option, onPick: (v: string | number | undefined) => void) => {
  const b: RadioBtn = txt("button", cls, optLabel(o));
  b.setAttribute("role", "radio");
  b._twVal = optValue(o);
  b.dataset.value = String(b._twVal);
  b.addEventListener("click", () => onPick(b._twVal));
  return b;
};
// Arrow-key navigation → the next index, or −1 when the key isn't the group's. cols > 0 jumps
// ↑/↓ by a row (the radio grid); 0 treats ↑/↓ as ←/→; < 0 leaves ↑/↓ to the page (the tab bar).
const navIndex = (key: string, i: number, n: number, cols = 0) => {
  switch (key) {
    case "ArrowRight":
      return (i + 1) % n;
    case "ArrowLeft":
      return (i - 1 + n) % n;
    case "ArrowDown":
      return cols < 0 ? -1 : cols ? (i + cols < n ? i + cols : i) : (i + 1) % n;
    case "ArrowUp":
      return cols < 0 ? -1 : cols ? (i - cols >= 0 ? i - cols : i) : (i - 1 + n) % n;
    case "Home":
      return 0;
    case "End":
      return n - 1;
  }
  return -1;
};
// ── Segmented control — a single-select pill row (the boolean toggle, the spring's mode switch). ──
// `onIs`: the boolean toggle, a two-segment row that is one switch to a screen reader (role="switch", aria-checked, one
// tab stop, Space or Enter flips it) rather than "radio button, On, 2 of 2"; its Off/On segments stay as the pointer's
// targets.
function createSegmented(options: Option[], value: unknown, onChange: OnChange, ariaLabel?: string, onIs?: unknown) {
  const sw = onIs !== undefined,
    seg = el("div", "twk-seg");
  seg.setAttribute("role", sw ? "switch" : "radiogroup");
  if (ariaLabel) seg.setAttribute("aria-label", ariaLabel);
  if (sw) seg.tabIndex = 0;
  const measure = addPill(seg, "twk-seg-pill");
  // lazy `set` — it's declared below; a clicked segment hands focus to the switch, never parks it hidden
  const btns = options.map((o) => {
    const b = radioButton("twk-seg-btn", o, (v) => set(v));
    if (sw) {
      b.setAttribute("aria-hidden", "true");
      b.addEventListener("focus", () => seg.focus());
    }
    seg.append(b);
    return b;
  });
  const reflect = () => {
    setRadioActive(btns, value);
    if (sw) {
      seg.setAttribute("aria-checked", String(value === onIs));
      btns.forEach((b) => (b.tabIndex = -1));
    }
    measure(true);
  };
  // null clears; a value matching no segment is refused
  const set = (v: unknown, fire = true) => {
    if (v != null && !btns.some((b) => b._twVal === v)) return false;
    value = v;
    reflect();
    if (fire) onChange(v);
  };
  seg.addEventListener("keydown", (e) => {
    const i = activeIndex(btns, value);
    if (i < 0) return;
    if (sw && (e.key === " " || e.key === "Enter")) {
      e.preventDefault();
      set(btns[1 - i]._twVal);
      return;
    }
    // A switch's arrows point at a side, Off or On, and stop there: wrapping, → on On turned it off.
    const j = sw
      ? (({ ArrowRight: 1, ArrowUp: 1, End: 1, ArrowLeft: 0, ArrowDown: 0, Home: 0 } as Record<string, number>)[
          e.key
        ] ?? -1)
      : navIndex(e.key, i, btns.length);
    if (j < 0) return;
    // _twVal: the real, possibly non-string value
    e.preventDefault();
    set(btns[j]._twVal);
    (sw ? seg : btns[j]).focus();
  });
  reflect();
  return { el: seg, set: (v: unknown) => set(v, false), get: () => value };
}

// One stroke-icon shell for every inline SVG. It lives here, not in icons.ts, because a lazy
// control imports it: anything both core and a lazy chunk import must sit in the shared chunk,
// or esbuild hoists the module into a third chunk every basic panel has to fetch.
// Every icon is drawn on the one grid (icons.ts): a 16px box, a 1.5px stroke, round ends.
const icon = (body: string, cls = "") =>
  `<svg${cls ? ` class="${cls}"` : ""} viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

// The handle a display/action control returns: no value, so build skips entry/reset/persist
// wiring. `destroy` lets panel.destroy() stop a control's loop even if the panel never connected.
const blade = (el: HTMLElement, destroy?: () => void): Control => ({
  el,
  set: () => {},
  get: () => undefined,
  destroy,
});

// Own-key lookup for objects used as maps: "toString" must miss, not hit Object.prototype.
const hasOwn = <T extends object>(o: T, k: PropertyKey): k is keyof T => Object.prototype.hasOwnProperty.call(o, k);
// The value at `path` in a nested values object, by own keys only: a control keyed toString must not read
// Object.prototype's. A primitive in the way ends the walk, so a string where a folder was saved (a text control since
// made a folder) doesn't hand its `length` or its characters to the folder's controls.
const atPath = (obj: unknown, path: string[]): unknown =>
  path.reduce<any>((o, k) => (isObj(o) && hasOwn(o, k) ? o[k] : undefined), obj);
// A key by one of these names would write through to Object.prototype on the params bag.
const isReservedKey = (k: string) => k === "__proto__" || k === "constructor" || k === "prototype";
// Identity for primitives, structural for the object-valued controls (a fresh object each
// get()). Gates notify(): a same-value echo from an on() listener recursed to stack exhaustion.
const valueChanged = (a: unknown, b: unknown) =>
  a !== b && !(isObj(a) && isObj(b) && JSON.stringify(a) === JSON.stringify(b));
// Reset: the form the control OPENED on first (it covers a value set() can't take as-is),
// then the authored value on top, so whatever the control CAN take lands exactly.
// a control, or the panel's entry for one
const restoreDefault = (ctrl: Pick<Control, "set">, raw: unknown, def: unknown) => {
  ctrl.set(def);
  ctrl.set(raw);
};
// the spring's and motion's fields, as schema.ts and markup.ts read them off a verbose form
const SPRING_KEYS = ["stiffness", "damping", "mass", "visualDuration", "bounce"];
// ── Control registry — type → constructor. Core controls register on load; a lazy one when
// its module is imported, so the loaded set drives what can be built. ──
// heterogeneous by design — see ControlCtor; null-prototype, so a type named "toString" finds nothing
const REGISTRY: Record<string, ControlCtor<any, any>> = Object.create(null);
export const registerControl = (type: string, ctor: ControlCtor<any, any>) => {
  REGISTRY[type] = ctor;
};
export const getControl = <C = Control, M = Meta>(type: string): ControlCtor<M, C> | undefined => REGISTRY[type];
export const controlTypes = () => Object.keys(REGISTRY);
// The markup chunk's enhance(), registered when markup.ts loads (enhance.ts fetches it, or single.ts imports it).
// any: the kit's type lives in markup.ts, which imports this
let MARKUP: ((root: Document | Element, kit: any, strings?: Words) => Promise<void>) | null = null;
export const setMarkup = (fn: typeof MARKUP) => {
  MARKUP = fn;
};
export const getMarkup = <K>() =>
  MARKUP as ((root: Document | Element, kit: K, strings?: Words) => Promise<void>) | null;

// ── Words: opts.strings over the English defaults, for the chrome and every control (types.ts Strings). A panel builds
// under its strings (using()), and each control takes the set in force as it's made (words()), so a pane, note or
// announcement it makes later speaks the same. The words function fills a key's {placeholders}, or calls a language's
// own function with them, for plurals that need more than one form. ──
type Word = string | ((v: any) => string);
type Words = Strings;
let inForce: Words = {};
const using = <T>(s: Words | null | undefined, fn: () => T): T => {
  const was = inForce;
  inForce = s || was;
  try {
    return fn();
  } finally {
    inForce = was;
  }
};
// `.s` is the set it reads, for a control that rebuilds a part after its build to do so under it again (using(tr.s,
// …)).
const words = (s: Words | null | undefined = inForce) =>
  Object.assign(
    (k: string, d: Word, v?: Record<string, unknown>): string => {
      const w = (s as Record<string, Word | undefined> | null | undefined)?.[k] ?? d;
      return typeof w === "function"
        ? w(v)
        : v
          ? w.replace(/\{(\w+)\}/g, (m, n) => (hasOwn(v, n) ? String(v[n]) : m))
          : w;
    },
    { s },
  );
type Tr = ReturnType<typeof words>;

// What a click or a run of keys did, in words, for a screen reader: one visually hidden status region for the page.
// It's cleared and written a beat later, so the same words twice are read twice.
let srEl: HTMLDivElement | null = null,
  srT = 0;
const announce = (msg: string) => {
  if (!srEl) {
    srEl = el("div", "twk-sr");
    srEl.setAttribute("role", "status");
  }
  // Beside where focus is: inside an open <dialog>, as a modal one makes the rest of the page inert and unheard (and
  // re-homed after a host replaced <body>'s content).
  let a: Element | null = document.activeElement;
  while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
  let d: Element | null = a;
  while (d && d.localName != "dialog") d = d.parentElement || ((d.getRootNode() as ShadowRoot).host ?? null);
  const h = d && (d as HTMLDialogElement).open ? d : document.body;
  if (srEl.parentNode !== h) h.appendChild(srEl);
  srEl.textContent = "";
  clearTimeout(srT);
  srT = setTimeout(() => {
    srEl!.textContent = msg;
  }, 100);
};
// Text onto the clipboard; resolves whether it got there.
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  // Fallback when the clipboard API is blocked (no user activation): textarea + execCommand.
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.top = "-9999px";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {}
  document.body.removeChild(ta);
  return ok;
}

export {
  titleCase,
  setCollapsed,
  clamp,
  isObj,
  numeric,
  isColorStr,
  stepPrecision,
  gridEnds,
  roundToStep,
  onGrid,
  readNum,
  asWritten,
  stepToward,
  defaultRange,
  normalizeRange,
  notice,
  sayNow,
  rangeStep,
  overlapsText,
  textBoxes,
  optValue,
  optLabel,
  json,
  el,
  btn,
  txt,
  stopPointerLeak,
  onReady,
  onLive,
  lifeOf,
  requestReflow,
  wireHoverClass,
  popover,
  onScreen,
  zoomOf,
  inPx,
  closeActivePopover,
  resolveTheme,
  applyThemeVars,
  carryScheme,
  top,
  carrySkin,
  watchScheme,
  atPath,
  activeIn,
  focusIn,
  portalTo,
  isolate,
  foldBody,
  setDisabled,
  activeIndex,
  setRadioActive,
  radioButton,
  navIndex,
  createSegmented,
  using,
  words,
  blade,
  quietFocus,
  addPill,
  rubberBand,
  rubberRelease,
  REDUCE_MOTION,
  EASE_SPRING,
  EASE_GLIDE,
  icon,
  announce,
  copyText,
  hasOwn,
  isReservedKey,
  valueChanged,
  restoreDefault,
  SPRING_KEYS,
};
export type { OnChange, ThemeVars, PanelEl, RadioBtn, Built, NumSpec, NumField, Popover, ControlCtor, Words, Tr };
