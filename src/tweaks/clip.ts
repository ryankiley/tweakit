/* The paste's parse, checks and report: a lazy chunk the first paste fetches, so none of it rides in a basic
 * panel's download. A runtime import here of a module only core reaches (schema.ts, feedback.ts) would split
 * that module into a shared chunk of its own, so the caller lends what it needs (Report, ClipCtx); shared.ts is
 * already shared with the lazy controls. */
import type { Entry, Snapshot } from "./panel.js";
import type { PanelState } from "./types.js";
import type { Meta } from "./schema.js";
import { isObj, isColorStr, optValue, hasOwn, isReservedKey, atPath } from "./shared.js";
import type { Tr } from "./shared.js";

/** Where a pasted value can land: a control's path, its current value, its meta and its row (a disabled one takes
 * nothing). */
export interface Slot {
  path: string[];
  get: () => unknown;
  m: Meta;
  el?: Element;
}
/** How a paste reports: the words a screen reader hears, and whether its panel is still there. */
export interface Report {
  announce: (msg: string) => void;
  alive: () => boolean;
  tr: Tr;
}
/** What a panel lends the paste. */
export interface ClipCtx extends Report {
  entries: Entry[];
  fromJSON: (state: PanelState) => void;
}
/** What a scoped ⌘C / ⌘V acts on: one row, or every row under a folder's path. */
export type Scope = { kind: "row"; entry: Entry; label: string } | { kind: "folder"; path: string[]; label: string };

// Write `v` at `path` in a nested snapshot, making the folders on the way; a non-object in the way is replaced.
const setAt = (out: Snapshot, path: string[], v: unknown) => {
  let o = out;
  for (const s of path.slice(0, -1)) o = isObj(o[s]) ? o[s] : (o[s] = {});
  o[path[path.length - 1]] = v;
};
/** ⇧-copy's output is a flat map by dotted path; nested, "folder.child" lands where set() would put it. A reserved
 *  segment is dropped, so a pasted "__proto__.x" can't write onto Object.prototype. */
const unflatten = (flat: Record<string, unknown>): Snapshot => {
  const out: Snapshot = {};
  for (const k of Object.keys(flat)) {
    const path = k.split(".");
    if (!path.some(isReservedKey)) setAt(out, path, flat[k]);
  }
  return out;
};

// A pasted value fits where it's going when it has the current value's shape: the same JSON type all the way down, a
// finite number, a tuple (an interval, a curve) of the same length, a color or a gradient the browser can parse
// wherever a color control stands, and for a list control one of its options. Anything else would be coerced or ignored by set() — null to 0, a stray string
// to black, a short tuple dropped — so it's skipped, and counted as not pasted; so is anything for a disabled row, and
// a gradient the color control can't read (pasteScope).
const isCssColor = (v: unknown) =>
  isColorStr(v) &&
  (typeof CSS === "undefined" ||
    !CSS.supports ||
    CSS.supports(/gradient\(/i.test(v as string) ? "background-image" : "color", v as string));
const sameShape = (cur: unknown, v: unknown, col: boolean): boolean => {
  if (Array.isArray(cur))
    return Array.isArray(v) && v.length === cur.length && v.every((x, i) => sameShape(cur[i], x, col));
  if (isObj(cur)) return isObj(v) && !Array.isArray(v) && Object.keys(cur).every((k) => sameShape(cur[k], v[k], col));
  return (
    typeof v === typeof cur &&
    (typeof v !== "number" || Number.isFinite(v)) &&
    (!col || !isColorStr(cur) || isCssColor(v))
  );
};
// A motion takes either mode's shape, which its set() switches to.
const fits = (s: Slot, v: unknown) =>
  v != null &&
  !s.el?.closest(".is-disabled") &&
  (s.m.type === "motion"
    ? isObj(v) && (v.mode === "easing" || v.mode === "spring")
    : sameShape(s.get(), v, s.m.type === "color")) &&
  (s.m.gradient !== false || !/gradient\(/i.test(v as string)) && // a color kept to one color takes no gradient
  (!s.m.options || s.m.options.some((o) => JSON.stringify(optValue(o)) === JSON.stringify(v)));

/** The values in `values` that fit their slots, each slot read at its path below `base`. */
const pick = <S extends Slot>(slots: S[], values: unknown, base: string[] = []): Array<[S, unknown]> =>
  slots.map((s): [S, unknown] => [s, atPath(values, s.path.slice(base.length))]).filter(([s, v]) => fits(s, v));

// Only what fits is written, through fromJSON: a bag key or a value set() would coerce stays as it is.
// Write the hits as one restore, and hand back the rows whose control refused its value: a gradient the browser takes
// isn't always one the control reads (a var() stop, a calc() place). Each row's first set() is the paste's; one a host
// listener makes after it isn't asked about.
const write = (ctx: ClipCtx, hits: Array<[Entry, unknown]>) => {
  const out: Snapshot = {},
    refused = new Set<Entry>(),
    asked = new Set<Entry>(),
    own = hits.map(([e]) => [e, e.set] as const);
  for (const [e, set] of own)
    e.set = (v: unknown) => {
      const r = set(v);
      if (!asked.has(e) && (asked.add(e), r === false)) refused.add(e);
      return r;
    };
  for (const [e, v] of hits) setAt(out, e.path, v);
  try {
    ctx.fromJSON({ values: out });
  } finally {
    for (const [e, set] of own) e.set = set;
  }
  return refused;
};

/** ⌘V on a row or folder. A row takes a bare value or its own one-key object. A folder takes its values object, or any
 *  copy that holds the folder at its own path (a whole-panel copy, a changed-only map), only into its own rows: each
 *  reading is tried, as it stands and unflattened, at the folder's path and as the folder's own, and the one that lands
 *  most wins (a folder whose subfolder shares its name reads its own copy right). */
export function pasteScope(ctx: ClipCtx, s: Scope, text: string): number | false {
  const data = JSON.parse(text);
  let hits: Array<[Entry, unknown]>;
  if (s.kind === "row") {
    const e = s.entry,
      v =
        isObj(data) && !Array.isArray(data) && Object.keys(data).length === 1 && hasOwn(data, e.key)
          ? data[e.key]
          : data;
    hits = fits(e, v) ? [[e, v]] : [];
  } else {
    if (!isObj(data) || Array.isArray(data)) return false;
    const rows = ctx.entries.filter((e) => e.path.length > s.path.length && s.path.every((k, i) => e.path[i] === k));
    hits = [];
    for (const d of [data, unflatten(data)])
      for (const v of [atPath(d, s.path), d]) {
        const h = isObj(v) ? pick(rows, v, s.path) : [];
        if (h.length > hits.length) hits = h;
      }
  }
  if (!hits.length) return false;
  const refused = write(ctx, hits);
  return hits.filter(([e]) => !refused.has(e)).length;
}

const flashes = new WeakMap<Element, ReturnType<typeof setTimeout>>();
/** Every paste ends here. `text` is what the browser's paste event carried (null: none); `apply` returns how many
 *  values it took, or false for nothing usable (a throw counts the same). A screen reader hears which, and a picked
 *  `band` flashes it; the result is whether anything landed, or undefined when the panel went while this chunk
 *  loaded. */
export function pasteInto(text: string | null, apply: (text: string) => number | false, r: Report, band?: Element) {
  if (!r.alive()) return;
  let n: number | false = false;
  if (text !== null)
    try {
      n = apply(text);
    } catch {}
  const tr = r.tr;
  r.announce(
    !n
      ? text === null
        ? tr("clipboardUnread", "Couldn’t read the clipboard")
        : tr("nothingToPaste", "Nothing to paste")
      : tr("pasted", (v) => `${v.n} value${v.n === 1 ? "" : "s"} pasted`, { n }),
  );
  if (band) {
    // a quick second paste on the same row restarts the flash: the first one's timer mustn't cut it short
    const c = n ? "is-pasted" : "is-refused";
    band.classList.remove("is-pasted", "is-refused");
    band.classList.add(c);
    clearTimeout(flashes.get(band));
    flashes.set(
      band,
      setTimeout(() => band.classList.remove(c), 450),
    );
  }
  return !!n;
}
