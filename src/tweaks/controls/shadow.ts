// ── Shadow — a box-shadow editor; its color row opens the kit's own picker in a pane beside it. The value carries
// the CSS as `css`, built only from the numbers and a color the picker accepted as one color token (isColor) — a host
// string reaching a `style` sink could splice in a url(). Lazy. ──
import {
  el,
  txt,
  popover,
  placeBelow,
  onScreen,
  zoomOf,
  inPx,
  createSegmented,
  registerControl,
  isObj,
  words,
  clamp,
} from "../shared.js";
import { numField, triggerRow, dragGesture } from "../heavy.js";
import { createPickerBody, isColor } from "./color.js";
import type { OnChange, NumField } from "../shared.js";
import type { Meta } from "../schema.js";
import type { Control, ShadowValue, ShadowInput } from "../types.js";

const DEF = { x: 0, y: 8, blur: 24, spread: 0, color: "rgb(0 0 0 / 0.18)" };
const num = (v: unknown, d: number) => (v != null && v !== "" && Number.isFinite(+v) ? +v : d);
const fmt = (n: number) => String(+n.toFixed(1));
// One color function, no nesting, so a stray `)` can't extend the match.
const COLOR_RE = /#[0-9a-f]{3,8}\b|(?:oklch|oklab|rgba?|hsla?|hwb|lab|lch|color)\([^()]*\)/i;
const LEN_RE = /^(-?\d*\.?\d+)(px)?$/;
// Strict: optional `inset`, two to four px lengths, one color, one layer; anything else is null.
const parseShadow = (s: string): ShadowInput | null => {
  const m = COLOR_RE.exec(s);
  if (!m || !isColor(m[0])) return null;
  const rest = (s.slice(0, m.index) + " " + s.slice(m.index + m[0].length)).trim().split(/\s+/).filter(Boolean);
  const inset = rest.includes("inset"),
    lens = rest.filter((t) => t !== "inset");
  if (lens.length < 2 || lens.length > 4 || !lens.every((t) => LEN_RE.test(t))) return null;
  const n = lens.map((t) => +t.replace(/px$/, ""));
  return { inset, x: n[0], y: n[1], blur: n[2] ?? 0, spread: n[3] ?? 0, color: m[0] };
};

function createShadow(meta: Meta, onChange: OnChange): Control {
  const tr = words();
  const read = (v: unknown): ShadowInput | null => (typeof v === "string" ? parseShadow(v) : isObj(v) ? v : null);
  const init = read(meta.value ?? meta) || {}; // the fields may sit on the meta itself (verbose form)
  // A string it can't read starts on the default, but says so, as sides does: a shadow that quietly lost its value
  // looks like the page's bug.
  if (typeof meta.value === "string" && !parseShadow(meta.value))
    console.warn(
      `[tweaks] shadow "${meta.label || meta.key}": can’t read ${JSON.stringify(meta.value.slice(0, 60))}, so it starts on the default; it takes one layer of two to four px lengths and a color, like "0 4px 12px #0000004d"`,
    );
  let inset = !!init.inset;

  // ── Row — label, chip, summary. ──
  // ??: an explicit "" label renders none
  const { root, trigger, chip, valueEl } = triggerRow(
    "twk-shadow",
    meta.label ?? tr("shadow", "Shadow"),
    "twk-shadow-chip",
  );
  const chipTile = el("span", "twk-shadow-chip-tile");
  chip.append(chipTile);

  // ── Popover — a preview card, the position switch, the four lengths, the color's row. ──
  const pop = el("div", "twk-color-pop twk-shadow-pop");
  const stage = el("div", "twk-shadow-stage"),
    card = el("div", "twk-shadow-card");
  stage.append(card);
  const insetSeg = createSegmented(
    [
      { value: "outer", label: tr("outer", "Outer") },
      { value: "inner", label: tr("inner", "Inner") },
    ],
    inset ? "inner" : "outer",
    (m: unknown) => {
      if ((m === "inner") !== inset) {
        inset = m === "inner";
        update();
        emit();
      }
    },
    tr("shadowPosition", "Shadow position"),
  );
  const insetRow = el("div", "twk-row");
  insetRow.append(txt("span", "twk-row-label", tr("position", "Position")), insetSeg.el);
  const fields = el("div", "twk-fields twk-shadow-fields");
  // The four lengths live in their fields, read as the fields fit them: an authored 2.5 shows "3" and emits 3px, and
  // the blur's min clamps a negative one to 0.
  const field = (label: string, value: number, min?: number): NumField => {
    const f = numField({ label, value, step: 1, min, unit: "px" }, () => {
      update();
      emit();
    });
    fields.append(f.el);
    return f;
  };
  // keyed as the value names them, in box-shadow's order
  const F = {
    x: field("X", num(init.x, DEF.x)),
    y: field("Y", num(init.y, DEF.y)),
    blur: field(tr("blur", "Blur"), num(init.blur, DEF.blur), 0),
    spread: field(tr("spread", "Spread"), num(init.spread, DEF.spread)),
  };
  const lengths = () => Object.values(F).map((f) => f.get());
  // The subject, w × h: the element the shadow is for. The card is it scaled to fit 64 × 40, never up, in its shadow
  // scaled as much: the element's own picture, shrunk. The lengths as written made the card a 64px subject, which a large
  // negative spread empties; a scale() on a box the subject's size would tile the shadow in WebKit. `size` names it: a
  // width at the card's 8:5 or `[w, h]` (markup "w,h"), 1 to 1e5 px. Without it, the smallest from 64 wide up that keeps
  // the shadow in view, refit as the control builds, takes a value or opens, not while the pane edits it.
  const z = meta.size;
  const [sw, sh = sw * 0.625] = (Array.isArray(z) ? z : typeof z == "string" ? z.split(",") : [z]).map((n) =>
    typeof n == "number" || typeof n == "string" ? +n : NaN,
  );
  const sized = Math.min(sw, sh) >= 1 && Math.max(sw, sh) <= 1e5;
  let w = sw,
    h = sh,
    k = 1;
  const fit = () => {
    if (!sized) {
      // a spread up to a quarter of its height, an offset and blur to about the stage's edge
      const [x, y, blur, spread] = lengths().map(Math.abs);
      w = Math.max(64, 6.4 * spread, 2 * Math.max(x, y) + blur);
      h = w * 0.625;
    }
    k = Math.min(1, 64 / w, 40 / h);
  };
  // The color is a row of the pane, as a color is a row of a panel: it opens the picker in a pane of its own.
  const {
    root: colorRoot,
    trigger: colorRow,
    chip: cSwatch,
    valueEl: cText,
  } = triggerRow("", tr("color", "Color"), "twk-color-swatch");
  colorRow.classList.add("twk-shadow-color");
  const body = createPickerBody(
    { value: typeof init.color === "string" && isColor(init.color) ? init.color : DEF.color, onMode: () => update() },
    () => {
      update();
      emit();
    },
  );
  const colorPop = el("div", "twk-color-pop");
  colorPop.append(body.el);
  // Beside the shadow's pane and level with it, on the side with the room, the right first: the preview stays in view
  // as the color changes. With room on neither side it goes against its row, as any pane.
  const beside: typeof placeBelow = (row, cp, o) => {
    placeBelow(row, cp, o);
    const z = zoomOf(cp),
      r = inPx(pop.getBoundingClientRect(), z),
      [sl, st, sr, sb] = onScreen(z),
      w = cp.offsetWidth,
      x = r.right + w + 14 <= sr ? r.right + 6 : r.left - w - 14 >= sl ? r.left - w - 6 : NaN;
    if (x != x) return;
    cp.style.left = x + "px";
    cp.style.top = Math.max(st + 6, Math.min(r.top, sb - cp.offsetHeight - 6)) + "px";
    cp.dataset.side = "below"; // it drops in, whichever side its row would have had it
  };
  popover(colorRoot, colorRow, colorPop, { place: beside, fallbackH: 282, onOpen: body.reflow, onReflow: body.reflow });
  pop.append(stage, insetRow, fields, colorRoot);
  root.append(pop);

  const cssAt = (s: number) =>
    `${inset ? "inset " : ""}${lengths()
      .map((n) => `${fmt(n * s)}px`)
      .join(" ")} ${body.get()}`;
  const value = (): ShadowValue => {
    const [x, y, blur, spread] = lengths().map((n) => +fmt(n));
    return { inset, x, y, blur, spread, color: body.get(), css: cssAt(1) };
  };
  const emit = () => onChange(value());
  // The card, or the chip's tile at 12/64 of it: the subject × s, in its shadow × s. Centred with the shadow, half the
  // offset back (at most `room`, in whole px), so a long one stays in the frame; an inset one stays inside, so stays put.
  // `still` leaves it where it is.
  const draw = (node: HTMLElement, v: number, room: number, still?: boolean) => {
    const s = k * v,
      [x, y] = lengths(),
      mid = (n: number) => (inset ? 0 : Math.round(clamp((-n * s) / 2, -room, room)));
    Object.assign(node.style, {
      width: `${fmt(w * s)}px`,
      height: `${fmt(h * s)}px`,
      boxShadow: cssAt(s),
    });
    if (!still) node.style.transform = `translate(${mid(x)}px, ${mid(y)}px)`;
  };
  let held = false; // while the shadow is dragged the card holds still, so the shadow alone follows the pointer
  const update = () => {
    const [x, y, blur, spread] = lengths();
    stage.classList.remove("is-settling"); // only a drag's release eases the card back
    draw(card, 1, 22, held);
    draw(chipTile, 0.1875, 5);
    valueEl.textContent = `${inset ? tr("inset", "in") + " " : ""}${fmt(x)} ${fmt(y)} ${fmt(blur)}${spread ? " " + fmt(spread) : ""}`;
    cSwatch.style.background = body.swatchCss();
    cText.textContent = body.valueText();
  };
  const refit = () => {
    fit();
    update();
  };
  popover(root, trigger, pop, { fallbackH: 300, onOpen: refit });
  refit();

  // ── Drag in the stage: the shadow follows the pointer in the card's scale, so the part under it stays there; ⇧ keeps
  // it to one axis, and Escape puts it back. The keyboard has the X and Y fields.
  const put = (x: number, y: number) => {
    const was = lengths().join();
    F.x.set(x);
    F.y.set(y);
    if (lengths().join() != was) {
      update();
      emit();
    }
  };
  let from: number[] = [],
    sx = 0,
    sy = 0,
    per = 1; // screen px to a length
  dragGesture(stage, {
    onDown: (e) => {
      e.preventDefault();
      held = true;
      from = lengths();
      sx = e.clientX;
      sy = e.clientY;
      per = zoomOf(stage) * k;
      stage.classList.add("is-grabbing");
    },
    onMove: (e) => {
      let dx = (e.clientX - sx) / per,
        dy = (e.clientY - sy) / per;
      if (e.shiftKey) Math.abs(dx) < Math.abs(dy) ? (dx = 0) : (dy = 0);
      put(from[0] + dx, from[1] + dy);
    },
    onEnd: () => {
      held = false;
      update();
      stage.classList.replace("is-grabbing", "is-settling");
    },
    hold: () => () => put(from[0], from[1]), // onDown has set `from` by the time it's called
  });

  // Set/restore: the object form or a strict box-shadow string; `css` is ignored, and the color goes through the
  // picker.
  const set = (v: unknown) => {
    const inp = read(v);
    if (!inp) return;
    if (inp.inset != null) {
      inset = !!inp.inset;
      insetSeg.set(inset ? "inner" : "outer");
    }
    for (const k of Object.keys(F) as (keyof typeof F)[]) if (inp[k] != null) F[k].set(num(inp[k], F[k].get()));
    if (typeof inp.color === "string" && isColor(inp.color)) body.set(inp.color);
    refit();
  };
  return { el: root, set, get: value };
}

registerControl("shadow", createShadow);
