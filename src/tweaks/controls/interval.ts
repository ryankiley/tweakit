// ── Interval / range slider — dual-handle [lo,hi]. Lazy.
import {
  el,
  txt,
  clamp,
  words,
  roundToStep,
  readNum,
  asWritten,
  stepToward,
  gridEnds,
  normalizeRange,
  rangeStep,
  overlapsText,
  textBoxes,
  wireHoverClass,
  registerControl,
  rubberBand,
  rubberRelease,
} from "../shared.js";
import { dragGesture } from "../heavy.js";
import type { OnChange } from "../shared.js";
import type { Meta } from "../schema.js";
import type { Control } from "../types.js";

function createInterval(meta: Meta, onChange: OnChange): Control {
  const label = meta.label;
  const t0 = +(meta.value && meta.value[0]),
    t1 = +(meta.value && meta.value[1]);
  const lo0 = Number.isFinite(t0) ? t0 : 0,
    hi0 = Number.isFinite(t1) ? t1 : 1;
  // normalizeRange, the slider's guard: an absent or non-finite bound (data-min="abc") derives from the values, each
  // end widening it, for the shorthand and the verbose form alike: [20, 80] spans 0–240, not 20–80 (which pinned both
  // handles).
  let { min, max, step } = normalizeRange(meta.min, meta.max, meta.step, [lo0, hi0], label);
  [min, max] = gridEnds(min, max, step); // the slider's rule: no value past an off-grid bound
  const q = (v: number) => roundToStep(v, min, step);
  let lo = 0,
    hi = 0;
  // Missing tuple entries fall back to the bounds: value:[5] gives [5, max], not [5, NaN].
  const a0 = Number.isFinite(t0) ? t0 : min,
    b0 = Number.isFinite(t1) ? t1 : max,
    d0 = asWritten(Math.min(a0, b0), min, step),
    d1 = asWritten(Math.max(a0, b0), min, step);
  // Ordered and in bounds. An end at its default stays as written, between steps too (shared.ts onGrid); any other
  // lands on the grid.
  const end = (v: number, d: number) => (asWritten(v, min, step) === d ? d : q(v));
  const put = (a: number, b: number) => {
    lo = clamp(end(Math.min(a, b), d0), min, max);
    hi = clamp(end(Math.max(a, b), d1), min, max);
  };
  put(a0, b0);

  const wrap = el("div", "twk-slider-wrap");
  const track = el("div", "twk-slider twk-interval");
  const fill = el("div", "twk-slider-fill");
  const hLo = el("div", "twk-slider-handle"),
    hHi = el("div", "twk-slider-handle");
  const labelEl = txt("span", "twk-slider-label", label);
  const valueEl = el("span", "twk-slider-value"),
    numText = document.createTextNode("");
  // a muted unit after the pair, as the slider's: "20 – 80 px", "10 – 40%"
  const unit = typeof meta.unit === "string" ? meta.unit.trim() : "",
    joined = !unit ? "" : /^[%°×]$/.test(unit) ? unit : " " + unit;
  valueEl.append(numText);
  if (unit) valueEl.append(txt("span", "twk-slider-unit", joined));
  track.append(fill, hLo, hHi, labelEl, valueEl);
  wrap.append(track);

  const tr = words();
  (
    [
      ["intervalMin", "{label} minimum", hLo],
      ["intervalMax", "{label} maximum", hHi],
    ] as const
  ).forEach(([k, d, h]) => {
    h.tabIndex = 0;
    h.setAttribute("role", "slider");
    h.setAttribute("aria-label", tr(k, d, { label }));
  });

  const pctOf = (v: number) => ((v - min) / (max - min || 1)) * 100;
  // stay inset at the extremes, like the slider handle
  const handleLeft = (pct: number) => `clamp(5px, calc(${pct}% - 1.5px), calc(100% - 9px))`;
  const render = () => {
    const a = pctOf(lo),
      b = pctOf(hi);
    fill.style.left = a + "%";
    fill.style.width = Math.max(0, b - a) + "%";
    hLo.style.left = handleLeft(a);
    hHi.style.left = handleLeft(b);
    numText.data = `${readNum(lo, min, step)} – ${readNum(hi, min, step)}`;
    // Each end's bounds are the other end's value, the range it can actually reach.
    for (const [h, v, a, b] of [
      [hLo, lo, min, hi],
      [hHi, hi, lo, max],
    ] as const) {
      h.setAttribute("aria-valuenow", String(v));
      h.setAttribute("aria-valuemin", String(a));
      h.setAttribute("aria-valuemax", String(b));
      h.setAttribute("aria-valuetext", readNum(v, min, step) + joined);
    }
    // Value-dodge (overlapsText), per handle: one sliding under the label or the readout yields so the text stays
    // legible.
    const m = boxes(),
      trackW = m[0];
    if (trackW) {
      // The label's room is what the dual readout leaves, measured: 12px label inset + 8px gap + the readout's right
      // inset.
      labelEl.style.maxWidth = Math.max(0, trackW - (m[4] - m[3]) - 12 - 8 - 10) + "px";
      const dodges = (pct: number) => overlapsText(m, (pct / 100) * trackW - 1.5, 3);
      hLo.classList.toggle("is-dodge", dodges(pctOf(lo)));
      hHi.classList.toggle("is-dodge", dodges(pctOf(hi)));
    }
  };
  const boxes = textBoxes(wrap, labelEl, valueEl, render); // measured as the boxes change, not per move
  render();

  const emit = () => onChange([lo, hi]);
  // a press, a drag or a key lands on the grid
  const setLo = (v: number) => {
    lo = clamp(Math.min(q(v), hi), min, max);
    render();
  };
  const setHi = (v: number) => {
    hi = clamp(Math.max(q(v), lo), min, max);
    render();
  };

  let rect: DOMRect | null = null,
    active: "lo" | "hi" | "band" | null = null,
    // the press: its value, the ends then, and how far the grabbed end sat from it
    v0 = 0,
    loAt = 0,
    hiAt = 0,
    off = 0,
    still = false; // a press that waits for the pointer to move, and hasn't yet
  // The rect is in the pointer's own px, so an ancestor transform cancels by itself, as on the single slider.
  const valFromX = (x: number) => {
    const p = clamp((x - rect!.left) / rect!.width, 0, 1);
    return clamp(min + p * (max - min), min, max);
  };
  // A press within 8px of an end takes that end from where it is, so it doesn't jump to the pointer; a press inside the
  // band takes both ends, its width kept; a press outside sets the nearer end there, as a slider's press does.
  const press = (x: number) => {
    const v = (v0 = valFromX(x)),
      near = (8 / (rect!.width || 1)) * (max - min),
      dLo = Math.abs(v - lo),
      dHi = Math.abs(v - hi),
      nearer = dLo < dHi || (dLo === dHi && v <= lo) ? "lo" : "hi",
      onEnd = Math.min(dLo, dHi) <= near;
    loAt = lo;
    hiAt = hi;
    active = !onEnd && v > lo && v < hi ? "band" : nearer;
    off = onEnd ? (nearer === "lo" ? lo : hi) - v : 0;
    still = onEnd || active === "band"; // only a press beside the band lands at once
  };
  const grab = (x: number) => {
    const v = valFromX(x);
    if (active === "band") {
      // One end lands on the grid and the other is the band's width on from it. Each rounded on its own, a tie
      // could fall either way and the band came back a step narrower.
      const w = q(hiAt) - q(loAt);
      lo = q(clamp(loAt + v - v0, min, max - w));
      hi = clamp(q(lo + w), lo, max);
      render();
    } else active === "lo" ? setLo(v + off) : setHi(v + off);
    emit();
  };
  dragGesture(track, {
    onDown: (e) => {
      e.preventDefault();
      rect = wrap.getBoundingClientRect();
      track.style.transition = ""; // a re-press mid spring-home stretches 1:1
      track.classList.add("is-active");
      press(e.clientX);
      // a press beside the band lands its end at once; one on an end or the band waits for the pointer to move
      if (!still) grab(e.clientX);
      // preventDefault killed click-to-focus; focus without a ring
      (active === "hi" ? hHi : hLo).focus({ focusVisible: false });
    },
    onMove: (e) => {
      // sideways travel moves it; a wobble up or down on an end or the band is no edit, and snaps nothing to the grid
      if (still && valFromX(e.clientX) === v0) return;
      still = false;
      grab(e.clientX);
      rubberBand(track, rect!, e.clientX);
    },
    onEnd: () => {
      rubberRelease(track);
      rect = null;
      active = null;
      track.classList.remove("is-active");
    },
    // where the press found them
    hold: () => () => {
      lo = loAt;
      hi = hiAt;
      render();
      emit();
    },
  });
  wireHoverClass(track, render); // re-run the dodge with the real track width on hover

  // Home/End snap a handle to its neighbor-or-limit, so the two can't cross.
  const page = (max - min) / 10 || step * 10; // PageUp/Down: a tenth of the range, as the slider jumps
  const onKey = (which: "lo" | "hi") => (e: KeyboardEvent) => {
    const nv = which === "lo" ? rangeStep(e, lo, step, min, hi, page) : rangeStep(e, hi, step, lo, max, page);
    if (nv == null) return;
    e.preventDefault();
    // an end at its off-grid default goes to the grid point that way
    const v = stepToward(which === "lo" ? lo : hi, nv, min, step);
    which === "lo" ? setLo(v) : setHi(v);
    emit();
  };
  hLo.addEventListener("keydown", onKey("lo"));
  hHi.addEventListener("keydown", onKey("hi"));

  return {
    el: wrap,
    set: (v: unknown) => {
      if (Array.isArray(v)) {
        const a = +v[0],
          b = +v[1];
        if (!Number.isFinite(a) || !Number.isFinite(b)) return;
        put(a, b);
        render();
      }
    },
    get: () => [lo, hi],
    range: [min, max],
    resetOn: valueEl,
  };
}

registerControl("interval", createInterval);
