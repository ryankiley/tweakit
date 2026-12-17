// ── Point — 2D/3D/4D vector. Lazy.
import { el, clamp, icon, defaultRange, popover, registerControl, words } from "../shared.js";
import {
  numField,
  iconBtn,
  svgEl,
  grabSurface,
  boxFrac,
  arrowStep,
  sayWhenKeysStop,
  triggerRow,
  decimalStep,
} from "../heavy.js";
import type { OnChange, Built } from "../shared.js";
import type { Meta, PointComponent } from "../schema.js";
import type { Control } from "../types.js";

// A chain's two hooks on the kit's 16px grid (icons.ts), each a half circle open to the other: joined by the bar
// through both, or parted, with a pair of marks off each of the two corners they leave bare. Two shapes, since under
// the pointer both states are one color; both are in the one icon, and the button's pressed state shows one (the
// stylesheet draws the bar in and lets the marks out).
const ICON_LINK = icon(
  '<path d="M6.67 3.67l.5-.5a4 4 0 0 1 5.66 5.66l-.5.5M3.67 6.67l-.5.5a4 4 0 0 0 5.66 5.66l.5-.5"/><path class="twk-link-bar" d="M6.67 9.33l2.66-2.66"/><path class="twk-link-marks" d="M2.67 4.33l-1.34-.33m3-1.33L4 1.33m9.33 10.34 1.34.33m-3 1.33.33 1.34"/>',
);
// A factor `t` held where `r × t` stays between lo and hi.
const within = (t: number, r: number, lo: number, hi: number) =>
  clamp(t, Math.min(lo / r, hi / r), Math.max(lo / r, hi / r));

// A trigger row opens the 2D pad over the component fields in a popover. The fields hold the values; readout, thumb
// and emitted map read off them. `pad: false` opts out.
function createPoint(meta: Meta, onChange: OnChange): Control {
  const tr = words();
  const comps = meta.components; // [{ key, label, value, step, min, max }]

  // ── Trigger row — label + value + a mini pad preview. ──
  // ??: an explicit "" label renders none
  const {
    root,
    trigger,
    chip: preview,
    valueEl,
  } = triggerRow("twk-point", meta.label ?? tr("point", "Point"), "twk-point-preview");
  const previewDot = el("div", "twk-point-preview-dot");
  preview.append(previewDot);

  // ── Popover — the 2D pad over the component fields. ──
  const pop = el("div", "twk-color-pop twk-point-pop");
  const body = el("div", "twk-point-body");
  pop.append(body);

  const hasPad = meta.pad !== false && comps.length >= 2;
  // An absent bound is the unit range widened to hold the value, mirrored about the origin (5 spans ±15); an absent
  // step is the decade at or below range/200, so the pad is continuous, and finer when the default or min sits between
  // its steps (337 over ±1011 stepped by 10 to 340), as the slider's step fits its default.
  const rangeOf = (c: PointComponent) => {
    const half = defaultRange(Math.abs(Number.isFinite(+c.value) ? +c.value : 0))[1];
    let lo = c.min ?? -half,
      hi = c.max ?? half;
    // A lone bound at or past the other end spans from itself instead, as the slider's does (min 5 over 0 spans 5–35,
    // not 5–1, swapped).
    if ((c.min == null) !== (c.max == null) && !(hi > lo)) {
      const w = 2 * defaultRange(Math.abs(+(c.min ?? c.max)!))[1];
      if (c.min == null) lo = hi - w;
      else hi = lo + w;
    }
    // a degenerate range (hi ≤ lo, NaN) keeps a step of 1
    const fine = 10 ** Math.floor(Math.log10((hi - lo) / 200)),
      nudge = c.step ?? (fine > 0 && Number.isFinite(fine) ? fine : 1);
    // the pad's arrows keep the decade: 3.14159's 0.00001 would crawl
    return { lo, hi, nudge, step: c.step ?? Math.min(nudge, decimalStep(c.value), decimalStep(c.min)) };
  };
  const ranges = comps.map(rangeOf);
  const rx = ranges[0],
    ry = ranges[1];
  const minX = rx?.lo ?? -1,
    maxX = rx?.hi ?? 1,
    minY = ry?.lo ?? -1,
    maxY = ry?.hi ?? 1;
  const frac = (v: number, lo: number, hi: number) => (hi > lo ? clamp((v - lo) / (hi - lo), 0, 1) : 0.5);

  let padHost: HTMLDivElement | null = null,
    padThumb: HTMLDivElement | null = null,
    padLine: Built<SVGLineElement> | null = null;
  if (hasPad) {
    padHost = el("div", "twk-pad");
    padThumb = el("div", "twk-pad-thumb");
    // A tether from the origin to the thumb, so the point reads as a vector; the pad is square so the angle is true.
    const padSvg = svgEl("svg", "twk-pad-line");
    padSvg.setAttribute("viewBox", "0 0 100 100");
    padSvg.setAttribute("preserveAspectRatio", "none");
    padLine = svgEl("line");
    padSvg.append(padLine);
    // The origin is fixed for the control's life: set x1/y1 once.
    const oy0 = frac(0, minY, maxY);
    padLine.setAttribute("x1", frac(0, minX, maxX) * 100);
    padLine.setAttribute("y1", (meta.invertY ? oy0 : 1 - oy0) * 100);
    padHost.append(
      el("div", "twk-pad-axis twk-pad-axis-x"),
      el("div", "twk-pad-axis twk-pad-axis-y"),
      padSvg,
      padThumb,
    );
    body.append(padHost);
  }

  const fields = el("div", "twk-fields");
  body.append(fields);
  const sync = () => {
    positionPad();
    paintValue();
  };
  const emit = () => onChange(read());
  const changed = () => {
    sync();
    emit();
  };
  // What a cancelled drag puts back: every component the drag moves, as the press found it. That is all of them for
  // the pad, and for field `k` while linked, where the rest would follow it back by the proportion and not to where
  // they were (0, 10 came back 0, 0). Unlinked, a field's scrub moves it alone, and a write to another meanwhile stands.
  const holdAll = (k?: number) => {
    const was = flds.map((f) => f.get()),
      all = k == null || linked;
    return () => {
      flds.forEach((f, i) => (all || i == k) && f.set(was[i]));
      changed();
    };
  };
  const flds: Array<ReturnType<typeof numField>> = comps.map((c, k) => {
    const fld = numField(
      {
        label: c.label ?? c.key,
        value: c.value ?? 0,
        step: ranges[k].step,
        min: c.min,
        max: c.max,
        exact: true,
        hold: () => holdAll(k),
      },
      () => {
        follow(k);
        changed();
      },
    );
    fields.append(fld.el);
    return fld;
  });

  // ── Linked — the components keep their proportion, as a scale's x and y do: `linked` puts a link beside the
  // fields, closed or open as it says. The proportion is the one they held when the link closed, or last held with
  // none of them 0 (1:1 before that), and it holds while linked, so 2:1 taken down to 0, 0 comes back 2:1.
  let linked = false,
    ratio = comps.map(() => 1);
  const keepRatio = () => {
    const v = flds.map((f) => f.get());
    if (v.every(Boolean)) ratio = v;
  };
  // The rest follow component k by the one factor, held where the first of them meets a bound of its own.
  const follow = (k: number) => {
    if (!linked) return;
    const t = comps.reduce(
      (f, c, j) => within(f, ratio[j], c.min ?? -Infinity, c.max ?? Infinity),
      flds[k].get() / ratio[k],
    );
    flds.forEach((f, j) => f.set(ratio[j] * t));
  };
  if (meta.linked != null && comps.length > 1) {
    const reflect = (on: boolean) => {
      if ((linked = on)) keepRatio();
      link.setAttribute("aria-pressed", String(on));
    };
    const link = iconBtn("twk-sides-link twk-point-link", ICON_LINK, tr("linkAxes", "Keep proportions"), () =>
        reflect(!linked),
      ),
      foot = el("div", "twk-point-foot");
    reflect(!!meta.linked);
    fields.replaceWith(foot);
    foot.append(fields, link);
  }
  // the emitted map, straight off the fields
  const read = () => Object.fromEntries(comps.map((c, k) => [c.key, flds[k].get()]));

  // Readout: each field's own text, at its step's precision, so a value reads "−1.00, −0.46" (steady columns), not
  // "−1, −0.46"; a default off the grid reads as written.
  const paintValue = () => {
    valueEl.textContent = flds.map((f) => f.text()).join(", ");
  };
  let positionPad = () => {
    previewDot.style.left = "50%";
    previewDot.style.top = "50%";
  };

  if (hasPad) {
    // The mini preview is clipped, so inset the 5px dot: its center travels from +2.5px at 0 to −2.5px at 1.
    const DOT = 5;
    const inset = (f: number) => `calc(${(f * 100).toFixed(2)}% + ${((0.5 - f) * DOT).toFixed(2)}px)`;
    positionPad = () => {
      const fx = frac(flds[0].get(), minX, maxX),
        fyv = frac(flds[1].get(), minY, maxY);
      const tyFrac = meta.invertY ? fyv : 1 - fyv;
      const tx = fx * 100,
        ty = tyFrac * 100;
      padThumb.style.left = tx + "%";
      padThumb.style.top = ty + "%";
      previewDot.style.left = inset(fx);
      previewDot.style.top = inset(tyFrac); // mini pad: dot stays in bounds
      padLine.setAttribute("x2", tx);
      padLine.setAttribute("y2", ty);
      // the pad's live readout for assistive tech
      padHost.setAttribute(
        "aria-description",
        `${comps[0].label ?? comps[0].key} ${flds[0].text()}, ${comps[1].label ?? comps[1].key} ${flds[1].text()}`,
      );
    };
    const padSet = (e: PointerEvent) => {
      const [fx, fy] = boxFrac(e, padHost);
      const yFrac = meta.invertY ? fy : 1 - fy,
        w = maxX - minX,
        h = maxY - minY,
        x = minX + fx * w,
        y = minY + yFrac * h;
      if (linked) {
        // the nearest point of the line the proportion draws through the origin, measured as the pad shows it, and
        // kept on the pad
        const dx = ratio[0] / w,
          dy = ratio[1] / h,
          t = ((x / w) * dx + (y / h) * dy) / (dx * dx + dy * dy);
        flds[0].set(flds[0].grid(ratio[0] * within(within(t, ratio[0], minX, maxX), ratio[1], minY, maxY)));
        follow(0);
      } else {
        flds[0].set(flds[0].grid(x));
        flds[1].set(flds[1].grid(y));
      }
      changed();
    };
    grabSurface(padHost, padSet, holdAll);
    // Keyboard: a focusable group (no ARIA role fits a 2D point; the readout rides on aria-description). Arrows move a
    // pad step (⇧ = ten), ↑ always up on screen; Home restores the default. Escape is the popover's — a blur here would
    // close it first.
    padHost.tabIndex = 0;
    padHost.setAttribute("role", "group");
    padHost.setAttribute(
      "aria-label",
      tr("pointPad", "{label} pad: {x} and {y}", {
        label: meta.label ?? tr("point", "Point"),
        x: comps[0].label ?? comps[0].key,
        y: comps[1].label ?? comps[1].key,
      }),
    );
    const say = sayWhenKeysStop(padHost);
    padHost.addEventListener("keydown", (e) => {
      if (e.key === "Home") {
        e.preventDefault();
        comps.forEach((c, k) => flds[k].set(c.value ?? 0));
        keepRatio();
        changed();
        say();
        return;
      }
      const [dx, dy] = arrowStep(e);
      if (!dx && !dy) return;
      e.preventDefault();
      const k = e.shiftKey ? 10 : 1;
      // as the fields' own arrows step: a default off the grid goes to the next grid point that way
      if (dx) flds[0].stepBy(dx * rx.nudge * k);
      if (dy) flds[1].stepBy((meta.invertY ? -dy : dy) * ry.nudge * k);
      follow(dx ? 0 : 1);
      changed();
      say();
    });
  }

  root.append(pop);
  popover(root, trigger, pop, { fallbackH: 240, onOpen: sync });
  sync();

  return {
    el: root,
    set: (v: Record<string, number | string>) => {
      if (v)
        comps.forEach((c, k) => {
          if (v[c.key] != null) flds[k].set(v[c.key]);
        });
      keepRatio(); // a write is taken as given, and is the proportion from here
      sync();
    },
    get: read,
    range: Object.fromEntries(comps.map((c, k) => [c.key, flds[k].range])),
  };
}

registerControl("point", createPoint);
