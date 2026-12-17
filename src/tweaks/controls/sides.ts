// ── Sides — one row for a four-sided length (padding, margin, border width, or with `corners` a radius): one field
// linked; unlinked, the row opens in place and four fields sit two by two under it, in CSS order placed clockwise, so
// each lands on its own side or corner, its glyph inside its box.
// The value is the four numbers in CSS order plus the shorthand `css`, built only from the numbers and the unit —
// never a host string. Lazy. ──
import { el, txt, icon, registerControl, stepPrecision, words } from "../shared.js";
import { numField, decimalStep, iconBtn } from "../heavy.js";
import type { OnChange, NumField } from "../shared.js";
import type { Meta } from "../schema.js";
import type { Control, SidesValue } from "../types.js";

// Each on the kit's 16px grid (icons.ts).
// the four corner arcs of a rounded box, apart
const ICON_SPLIT = icon(
  '<path d="M5.33 2.67h-.66a2 2 0 0 0-2 2v.66M10.67 2.67h.66a2 2 0 0 1 2 2v.66M13.33 10.67v.66a2 2 0 0 1-2 2h-.66M5.33 13.33h-.66a2 2 0 0 1-2-2v-.66"/>',
);
// the top-left corner of a box, a turn that eases into its two sides; turned per corner in CSS
const ICON_CORNER = icon(
  '<path d="M13.33 2.67H11.2c-2.99 0-4.48 0-5.62.58-1 .51-1.82 1.33-2.33 2.33-.58 1.14-.58 2.63-.58 5.62v2.13"/>',
);
// the top side of a box: two of that corner's turns at half size, joined; centered on the box, so it turns in place
const ICON_EDGE = icon(
  '<path d="M2.67 11.33V8.67c0-1.4 0-2.1.27-2.64.24-.47.62-.85 1.09-1.09.54-.27 1.24-.27 2.64-.27h2.66c1.4 0 2.1 0 2.64.27.47.24.85.62 1.09 1.09.27.54.27 1.24.27 2.64v2.66"/>',
);
const LEN_RE = /^(-?\d*\.?\d+)([a-z%]*)$/i;
const num = (v: unknown) => (v != null && v !== "" && Number.isFinite(+v) ? +v : null);
// One to four numbers in CSS order to all four: a side the list stops short of takes its opposite's, as the shorthand
// does. By the list's length, not `??`: a hole in a sparse array is not a side left off.
const expand = (n: number[]) => {
  const k = n.length;
  return [n[0], n[k > 1 ? 1 : 0], n[k > 2 ? 2 : 0], n[k > 3 ? 3 : k > 1 ? 1 : 0]];
};
// A shorthand string as one to four [number, unit] pairs, or null for anything else: calc(), var(), five lengths, junk.
const lengths = (s: string) => {
  const m = s
    .trim()
    .split(/\s+/)
    .map((t) => LEN_RE.exec(t));
  return m.length <= 4 && m.every(Boolean)
    ? (m as RegExpExecArray[]).map((x) => [+x[1], x[2].toLowerCase()] as const)
    : null;
};
// Any form to four numbers, or null; an object fills in from `cur`, so `{ top: 4 }` moves one side.
const read = (v: unknown, cur: number[]): number[] | null => {
  if (typeof v === "number") return Number.isFinite(v) ? [v, v, v, v] : null;
  if (typeof v === "string") {
    const n = lengths(v);
    return n ? expand(n.map((x) => x[0])) : null;
  }
  if (Array.isArray(v)) {
    const n = v.map(num);
    return n.length >= 1 && n.length <= 4 && n.every((x) => x !== null) ? expand(n as number[]) : null;
  }
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>,
      out = cur.slice();
    let any = false;
    (["top", "right", "bottom", "left"] as const).forEach((k, i) => {
      const x = num(o[k]);
      if (x !== null) {
        out[i] = x;
        any = true;
      }
    });
    return any ? out : null;
  }
  return null;
};

// The unit a shorthand string says, when its sides agree: "1rem 2rem" is rem, and so is "0 1rem 2". A zero doesn't
// vote, as 0 is 0 in any unit. Mixed units can't be kept, since the control edits four numbers in one unit, so they
// warn and read as px, as every string did before; "" when the string names no unit.
const saidUnit = (v: unknown, name: string, sides: string[]) => {
  const n = typeof v === "string" && lengths(v);
  if (!n) return "";
  const said = expand(n.map((_, i) => i))
    .map((i, s) => [sides[s].toLowerCase(), n[i][0] ? n[i][1] : ""])
    .filter(([, u]) => u);
  if (new Set(said.map(([, u]) => u)).size < 2) return said.length ? said[0][1] : "";
  console.warn(
    `[tweaks] sides "${name}": "${v}" mixes units (${said.map((s) => s.join(" ")).join(", ")}) and the control edits one, so all four read as px; write one unit, or set unit`,
  );
  return "";
};

function createSides(meta: Meta, onChange: OnChange): Control {
  const corners = !!meta.corners,
    names = corners ? ["Top-left", "Top-right", "Bottom-right", "Bottom-left"] : ["Top", "Right", "Bottom", "Left"];
  // topLeft …; `names` stays the glyph's data-at
  const tr = words(),
    shown = names.map((n) =>
      tr(
        n.toLowerCase().replace(/-(\w)/, (_, c) => c.toUpperCase()),
        n,
      ),
    );
  const name = meta.label || meta.key,
    init = meta.value ?? meta;
  // an explicit unit wins over the string's
  const unit = (typeof meta.unit === "string" && meta.unit.trim()) || saidUnit(init, name, names) || "px";
  let v = read(init, [0, 0, 0, 0]);
  // Sides written beside a value (tuned fields pasted back onto the form, AGENTS.md) win over its numbers; the unit is
  // still the value's.
  if (v && meta.value != null) v = read(meta, v) || v;
  // No step: 1, or finer when a side has decimals, so "0.5rem 1.25rem" keeps its quarter rem (decimalStep, as the
  // number's).
  // a radius can't go negative; a margin can
  const spec = {
    step: meta.step ?? Math.min(1, ...(v || []).map(decimalStep)),
    min: meta.min ?? (corners ? 0 : undefined),
    max: meta.max,
    unit,
  };
  // the readout and css at the step's decimals, so 0.125rem isn't 0.13rem
  const fmt = (n: number) => String(+n.toFixed(Math.max(2, stepPrecision(+spec.step))));
  // A default it can't read still starts at 0, but says so: a padding that quietly lost its value looks like the page's
  // bug.
  // An object naming no side stays quiet, as markup hands its whole dataset over when there's no data-value.
  if (!v && meta.value != null && (typeof meta.value !== "object" || Array.isArray(meta.value)))
    console.warn(
      `[tweaks] sides "${name}": can’t read ${JSON.stringify(meta.value)?.slice(0, 60)}, so it starts at 0; it takes one to four numbers or plain lengths, like "8px 16px"`,
    );
  v = v || [0, 0, 0, 0];
  let linked = v.every((x) => x === v[0]);
  const root = el("div", "twk-sides");
  const all = numField({ label: meta.label, value: v[0], row: true, ...spec }, (n) => {
    v = [n, n, n, n];
    update();
    emit();
  });
  // One toggle, moved to whichever block is showing; last in both, so it sits on the same pixels either way. It says
  // what a click opens — each corner or side on its own — and is pressed while they are.
  const split = corners ? tr("splitCorners", "Independent corners") : tr("splitSides", "Independent sides");
  const link = iconBtn("twk-sides-link", ICON_SPLIT, split, () => toggle());
  // The head has the row's geometry, so opening moves nothing: the readout takes the field's place, with the unit once.
  // The four fields under it show each number, so the readout says the one they share, or that they differ.
  const multi = el("div", "twk-sides-multi"),
    head = el("div", "twk-sides-head"),
    sum = el("span", "twk-sides-sum"),
    nums = document.createTextNode(""),
    unitEl = txt("span", "twk-sides-unit", unit),
    mixed = tr("mixed", "Mixed");
  sum.append(nums, unitEl);
  head.append(txt("span", "twk-row-label", meta.label), sum);
  const fields = el("div", "twk-fields");
  const flds: NumField[] = shown.map((n, i) =>
    numField({ label: n, value: v[i], ...spec }, (x) => {
      v[i] = x;
      update();
      emit();
    }),
  );
  // The input and the tooltip carry the full name; on screen each field wears its glyph inside its box, before the
  // number, one drawing turned per place.
  flds.forEach((f, i) => {
    const lab = f.el.querySelector<HTMLElement>(".twk-field-label")!;
    lab.title = shown[i];
    lab.className = "twk-sides-glyph";
    lab.dataset.at = names[i].toLowerCase();
    lab.innerHTML = corners ? ICON_CORNER : ICON_EDGE;
    f.el.querySelector(".twk-num-wrap")!.prepend(lab);
    fields.append(f.el);
  });
  multi.append(head, fields);
  root.append(all.el, multi);
  // As the fields fitted them.
  v = flds.map((f) => f.get());

  const css = () => {
    const [t, r, b, l] = v.map(fmt),
      u = (s: string) => (s === "0" ? "0" : s + unit);
    return (t === b && r === l ? (t === r ? [t] : [t, r]) : r === l ? [t, r, b] : [t, r, b, l]).map(u).join(" ");
  };
  const value = (): SidesValue => ({ top: v[0], right: v[1], bottom: v[2], left: v[3], css: css() });
  const emit = () => onChange(value());
  const update = () => {
    root.classList.toggle("is-linked", linked);
    link.setAttribute("aria-pressed", String(!linked));
    (linked ? all.el : head).append(link);
    all.set(v[0]);
    flds.forEach((f, i) => f.set(v[i]));
    const same = v.every((x) => x === v[0]);
    nums.data = same ? fmt(v[0]) : mixed;
    if (same) sum.append(unitEl);
    else unitEl.remove();
  };
  const toggle = () => {
    linked = !linked;
    if (linked) v = [v[0], v[0], v[0], v[0]];
    update();
    emit();
    link.focus();
  };
  update();

  // Set/restore: equal sides re-link, unequal ones unlink, so a restored "8 16 8 16" opens the fields it needs. A set()
  // that changes nothing (a host writing back the value its on() just heard) leaves the link as the person left it.
  const set = (x: unknown) => {
    const n = read(x, v);
    if (!n) return;
    flds.forEach((f, i) => f.set(n[i]));
    const was = v;
    v = flds.map((f) => f.get());
    if (v.some((s, i) => s !== was[i])) linked = v.every((s) => s === v[0]);
    update();
  };
  return { el: root, set, get: value, range: all.range };
}

registerControl("sides", createSides);
