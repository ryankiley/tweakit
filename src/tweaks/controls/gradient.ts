// ── Color — the color control: a row whose pane picks one color, or builds a gradient of several. Lazy; it builds on
// the color module (its picker body, parseColor and oklchStr), and its value is CSS either way, ready for `background`.
import {
  el,
  clamp,
  popover,
  quietFocus,
  activeIn,
  registerControl,
  createSegmented,
  icon,
  words,
  rangeStep,
  notice,
} from "../shared.js";
import { dragGesture, triggerRow, numField, iconBtn, KEYWORDS, easingSamples, escapeReverts } from "../heavy.js";
import { createPickerBody, parseColor, isColor, oklchStr, selectAllOnFocus, CHECKER } from "./color.js";
import { modeInterpolation, interpolationMode, modeSpaceId, convert } from "../../wide-gamut.js";
import type { Vec3 } from "../../wide-gamut.js";
import { parseGradient, gradientCss, facing, turn } from "../gradient-css.js";
import type { Bez } from "../heavy.js";
import type { Gradient, Stop, Easing } from "../gradient-css.js";
import type { Oklcha } from "./color.js";
import type { OnChange } from "../shared.js";
import type { Meta } from "../schema.js";
import type { Control, ColorMode } from "../types.js";

/** The blend progress at a position, linear between samples exactly as the browser draws the
 *  stops, so a stop inserted at x takes the color the ramp really shows. No curve is the identity. */
function easingAt(b: Bez | undefined, x: number): number {
  x = clamp(x, 0, 1); // outside the segment is its end; never extrapolate
  if (!b) return x;
  const s = easingSamples(b);
  for (let k = 1; k < s.length; k++) {
    if (x <= s[k][0]) {
      const [x0, y0] = s[k - 1],
        [x1, y1] = s[k];
      return x1 > x0 ? y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) : y1;
    }
  }
  return 1;
}

/** A stop handle on the rail, carrying the stop it moves. */
interface StopHandle extends HTMLDivElement {
  _stop?: Stop;
}

// The bar's tools and the flip, on the kit's 16px grid (icons.ts).
const ICON_PLUS = icon('<path d="M8 3.67v8.66M3.67 8h8.66"/>'),
  ICON_MINUS = icon('<path d="M3.67 8h8.66"/>'),
  // Two arrows passing, the upper one leftward, each with a round tip.
  ICON_FLIP = icon(
    '<path d="M5 7.33 3.04 5.37a1 1 0 0 1 0-1.41L5 2M3.33 4.67h10M11 14l1.96-1.96a1 1 0 0 0 0-1.41L11 8.67M2.67 11.33h10"/>',
  );

// The easing menu: value, strings key, word.
const EASINGS: Array<[Easing, string, string]> = [
  ["linear", "easeLinear", "Linear"],
  ["ease", "ease", "Ease"],
  ["ease-in", "easeIn", "Ease in"],
  ["ease-out", "easeOut", "Ease out"],
  ["ease-in-out", "easeInOut", "Ease in-out"],
];
type Kind = Gradient["kind"];
const byPos = (a: Stop, b: Stop) => a.pos - b.pos;

// ── The control: a row of two parts. Its label and swatch are the button that opens the pane; its value is a text
// field, to type or paste a color into (or a gradient, where one may show). The pane holds a switch, Solid or a kind
// of gradient, over the picker. As a gradient it gains the stop bar and the kind's geometry, and the picker edits the
// selected stop; the space its mode names is the one the ramp blends in. ──
function createColor(meta: Meta, onChange: OnChange): Control {
  const tr = words();
  const kinds: Record<Kind, string> = {
    linear: tr("linear", "Linear"),
    radial: tr("radial", "Radial"),
    conic: tr("conic", "Angular"), // as design tools name it; the CSS is conic-gradient()
  };
  const lone = meta.gradient === false; // one color and never a gradient: no switch, and a gradient isn't taken
  const from = lone ? null : parseGradient(meta.value);
  if (!from && /gradient\(/i.test(meta.value)) notice("gradientText", meta.label);
  // The gradient, kept while one color shows, so switching back finds it as it was; `on` is which of them shows.
  // Its stops are kept in order along the bar, as their handles are, so the tab order runs left to right.
  let g: Gradient = from || {
    kind: "linear",
    stops: [],
    interpolation: "",
    easing: "linear",
    center: { x: 50, y: 50 },
  };
  let on = !!from;
  let selStop = g.stops[0];
  let made = "", // the color the gradient was last made from, or left as: another since, and it's made afresh
    seen = ""; // the one color as last painted: a mode switch rewrites its text, which is no other color

  // ??: an explicit "" label renders none
  const label = meta.label ?? tr("color", "Color");
  const { root, trigger, right } = triggerRow("twk-color", label);
  const swatch = el("span", "twk-trigger-chip twk-color-swatch"),
    kindEl = el("span", "twk-trigger-value"); // a gradient's kind, in place of the text field
  right.append(swatch, kindEl);
  // One color's value as text, a field beside the trigger. At rest it reads as a row's readout does; with focus it
  // holds the value itself, the CSS, selected whole: to copy out, or to replace by typing or pasting another, a
  // gradient too. Text that isn't a color or a gradient this reads is dropped on the way out. A hex color's readout
  // is already its value, and stays as it reads, so a click into it moves nothing. A gradient has no field, its CSS
  // being far longer than the row: the row is one target then, the trigger, and reads the gradient's kind.
  const held = () => (body.mode() !== "hex" ? get() : body.valueText());
  const text = el("input", "twk-trigger-value twk-color-text");
  text.type = "text";
  text.spellcheck = false;
  text.setAttribute("aria-label", `${label} (CSS)`);
  quietFocus(text);
  const fit = () => text.style.setProperty("--ch", "" + text.value.length); // its width, where field-sizing isn't
  text.addEventListener("focus", () => {
    text.value = held();
    fit();
  });
  selectAllOnFocus(text);
  text.addEventListener("input", fit);
  text.addEventListener("change", () => {
    const typed = text.value.trim(),
      v = /^[0-9a-f]{3,8}$/i.test(typed) ? "#" + typed : typed; // hex digits alone are a hex color
    if (typed !== held() && (isColor(v) || (!lone && parseGradient(v)))) {
      set(v);
      onChange(get());
    }
  });
  text.addEventListener("blur", () => paint());
  text.addEventListener("keydown", (e) => {
    if (e.key === "Enter") text.blur();
  });
  escapeReverts(text, held);
  root.append(text);

  const pop = el("div", "twk-color-pop twk-color-pop--typed"); // typed: its hex is typed in the row (tweaks.css)
  const barRow = el("div", "twk-gradient-bar-row");
  const bar = el("div", "twk-gradient-bar");
  const grad = el("div", "twk-gradient-grad");
  const rail = el("div", "twk-gradient-rail");
  bar.append(grad, rail);
  // Beside the bar: add a stop after the selected one, or remove it. (A stop also leaves by a drag off the bar, a
  // double-click or Delete; the button is the one a person can find.) Neither moves: the minus is dimmed at two
  // stops, the fewest a gradient has.
  const addBtn = iconBtn(
    "twk-gradient-tool twk-gradient-add",
    ICON_PLUS,
    tr("addStopAria", "Add a color stop after the selected one"),
    // Midway toward the next stop, or toward the previous from the last, so where it lands is predictable.
    () =>
      insertStopAt(() => {
        const ss = sorted(),
          i = ss.indexOf(selStop);
        return i < ss.length - 1 ? (ss[i].pos + ss[i + 1].pos) / 2 : (ss[i - 1].pos + ss[i].pos) / 2;
      }),
  );
  addBtn.title = tr("addStop", "Add a stop after the selected one"); // the tip is shorter than the name
  const delBtn = iconBtn(
    "twk-gradient-tool twk-gradient-del",
    ICON_MINUS,
    tr("removeStop", "Remove the selected stop"),
    () => removeStop(selStop),
  );
  barRow.append(bar, delBtn, addBtn);

  const sorted = () => [...g.stops].sort(byPos);
  // The row's swatch is the value itself, and as a gradient its words are the kind; the bar is the stops left to right,
  // whatever the kind. body.mode() is the one source of the blend space, so the bar, the swatch and the value can't
  // drift. (Stops keep their own notation; CSS lets `in srgb` carry oklch() stops.)
  let css = ""; // the gradient as last painted: the value while it shows
  const paint = () => {
    if (on) {
      const now = { ...g, stops: sorted(), interpolation: modeInterpolation(body.mode()) };
      css = gradientCss(now);
      grad.style.background = gradientCss(now, "to right");
      swatch.style.background = `${css}, ${CHECKER}`;
      kindEl.textContent = kinds[g.kind];
      return;
    }
    seen = body.get();
    swatch.style.background = body.swatchCss();
    if (activeIn(text) !== text) {
      text.value = body.valueText();
      fit();
    }
  };
  const get = () => (on ? css : body.get());
  const change = () => {
    paint();
    onChange(get());
  };

  // the rail holds only stop handles
  const handleFor = (s: Stop) => [...(rail.children as HTMLCollectionOf<StopHandle>)].find((h) => h._stop === s);
  // A mode switch changes a gradient's output, the space it blends in, so it repaints and re-emits; one color only
  // reads in another notation until it's next edited.
  const body = createPickerBody(
    {
      value: from ? selStop.color : meta.value,
      mode: meta.mode as ColorMode,
      onMode: () => {
        if (on) return change();
        if (made === seen) made = body.get(); // the same color in another notation: the kept gradient is still its own
        paint();
      },
      target: () => on && selStop,
    },
    (c) => {
      if (on) {
        selStop.color = c;
        handleFor(selStop)?.style.setProperty("--stop", c);
      }
      change();
    },
  );
  // the space the gradient names, whatever mode the schema asks of the picker: the CSS as written is the value
  const blendIn = (space: string) => {
    if (modeInterpolation(body.mode()) !== space) body.setMode(interpolationMode(space));
  };
  if (from) blendIn(from.interpolation);
  // Easing sits beside the mode: both are "how the ramp blends".
  const easeSel = el("select", "twk-color-mode twk-gradient-ease");
  easeSel.setAttribute("aria-label", tr("stopEasing", "Easing between stops"));
  easeSel.title = tr("stopEasingHint", "How the ramp blends between stops");
  for (const [v, k, label] of EASINGS) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = tr(k, label);
    easeSel.append(o);
  }
  easeSel.addEventListener("change", () => {
    g.easing = easeSel.value as Easing;
    change();
  });
  body.el.querySelector(".twk-color-mode")!.after(easeSel); // after the mode select, before the gamut tag

  // ── Which shows: one color, or a kind of gradient, with the fields that kind turns on. ──
  const fillSeg = createSegmented(
    [
      { value: "solid", label: tr("solid", "Solid") },
      ...Object.entries(kinds).map(([value, label]) => ({ value, label })),
    ],
    on ? g.kind : "solid",
    (k) => {
      show(k === "solid" ? null : (k as Kind));
      change();
    },
    tr("fill", "Fill"),
  );
  // One turn's degrees: 370 typed is 10, and a step below 0 is 359.
  const angleFld = numField({ label: tr("angle", "Angle"), value: facing(g), step: 1, unit: "°" }, (v) => {
    if (v !== turn(v)) angleFld.set(turn(v));
    g.angle = angleFld.get();
    change();
  });
  const centerFld = (axis: "x" | "y") =>
    numField({ label: axis.toUpperCase(), value: g.center[axis], step: 1, unit: "%" }, (v) => {
      g.center[axis] = v;
      change();
    });
  const xFld = centerFld("x"),
    yFld = centerFld("y");
  const geom = el("div", "twk-fields twk-gradient-geom");
  geom.append(angleFld.el, xFld.el, yFld.el);
  // Flip: the stops end for end, each as far from the other end as it was from its own, so the ramp reads as its
  // mirror whatever the kind. An easing that leans one way leans the other, and so does a hue that turns one way.
  // ("ease" has no mirror among CSS's keywords, so it stays.) The selected stop stays selected.
  const flipBtn = iconBtn("twk-sides-link twk-gradient-flip", ICON_FLIP, tr("flipStops", "Flip the gradient"), () => {
    for (const s of g.stops) s.pos = 1 - s.pos;
    g.stops.reverse(); // stops that share a place swap sides too
    g.easing =
      ({ "ease-in": "ease-out", "ease-out": "ease-in" } as Partial<Record<Easing, Easing>>)[g.easing] || g.easing;
    easeSel.value = g.easing;
    g.hue = ({ increasing: "decreasing", decreasing: "increasing" } as Record<string, string>)[g.hue!] || g.hue;
    renderHandles();
    change();
  });
  const foot = el("div", "twk-gradient-foot"); // the fields, with the flip beside them: the pane's last row
  foot.append(geom, flipBtn);
  // What shows of the pane, and a kind's own fields at its own values: a conic's angle is its own until one is set.
  const reflect = () => {
    fillSeg.set(on ? g.kind : "solid");
    pop.classList.toggle("twk-gradient-pop", on);
    barRow.hidden = foot.hidden = easeSel.hidden = kindEl.hidden = !on;
    text.hidden = on;
    angleFld.el.hidden = g.kind === "radial";
    xFld.el.hidden = yFld.el.hidden = g.kind === "linear";
    angleFld.set(facing(g));
    xFld.set(g.center.x);
    yFld.set(g.center.y);
    easeSel.value = g.easing;
  };
  // A gradient is made from the color the first time it's asked for, and again when the color has changed since: the
  // color at one end, fading to clear at the other (a clear one, to itself in full). Left for one color, it leaves the
  // selected stop's, which is what the picker already holds.
  const show = (kind: Kind | null) => {
    if (!kind && !on) return; // Solid pressed while one color shows: nothing is left, and nothing was made
    const c = body.get();
    // a gradient kept, and the color as it was left: it returns with the picker back on its selected stop, which a
    // write of one color since (a reset, an undo) took it off
    if (kind && !on && c === made && g.stops.length) body.set(selStop.color, true);
    else if (kind && !on) {
      const clear = body.at(parseColor(c)[3] ? 0 : 1);
      g.stops = [
        { color: c, pos: 0 },
        { color: c === c.toLowerCase() ? clear.toLowerCase() : clear, pos: 1 }, // hex in the case it was written in
      ];
      g.hue = undefined; // a fade to itself goes the shorter way, which is no way round: a longer one is a full turn
      selStop = g.stops[0];
      renderHandles();
    }
    made = c;
    on = !!kind;
    g.kind = kind || g.kind;
    reflect();
  };
  if (!lone) pop.append(fillSeg.el);
  // Only the bar goes above the picker, so changing the fill moves it one row. The picker and the fields under it are
  // one item of the pane: the fields fold away to nothing there, with no gap of the pane's left to take back.
  const under = el("div");
  under.append(body.el, foot);
  pop.append(barRow, under);
  root.append(pop);

  // Each stop is a slider over the span between its neighbours, the range its keys keep to. Its name carries its
  // position and selection, the state the ring shows sighted users.
  const span = (s: Stop, ss = sorted()): [number, number] => {
    const i = ss.indexOf(s);
    return [i > 0 ? ss[i - 1].pos : 0, i < ss.length - 1 ? ss[i + 1].pos : 1];
  };
  const reflectSel = () => {
    const pct = (p: number) => String(Math.round(p * 100)),
      ss = sorted();
    for (const h of rail.children as HTMLCollectionOf<StopHandle>) {
      const s = h._stop,
        sel = s === selStop,
        [lo, hi] = span(s, ss);
      h.dataset.sel = String(sel);
      h.setAttribute(
        "aria-label",
        tr(sel ? "stopAtSelected" : "stopAt", sel ? "Color stop at {pos}%, selected" : "Color stop at {pos}%", {
          pos: Math.round(s.pos * 100),
        }),
      );
      h.setAttribute("aria-valuenow", pct(s.pos));
      h.setAttribute("aria-valuetext", pct(s.pos) + "%");
      h.setAttribute("aria-valuemin", pct(lo));
      h.setAttribute("aria-valuemax", pct(hi));
    }
    delBtn.disabled = ss.length < 3; // a gradient keeps two
  };
  // A drag or a key moving a stop: its spot on the rail, every stop's name and span, the ramp and the value follow.
  const moveStop = (h: StopHandle, pos: number) => {
    h._stop.pos = clamp(pos, 0, 1);
    h.style.left = h._stop.pos * 100 + "%";
    reflectSel();
    change();
  };
  // A drag may carry a stop past a neighbour; on release the order, and the handles with it, catch up. The dragged
  // handle stays where it is in the DOM, so it keeps focus; the others go round it.
  const reorder = (h: StopHandle) => {
    g.stops.sort(byPos);
    const k = g.stops.indexOf(h._stop);
    g.stops.forEach((st, j) => {
      const n = handleFor(st);
      if (n && n !== h) j < k ? rail.insertBefore(n, h) : rail.append(n);
    });
    reflectSel();
  };
  // A focused handle taken out of the rail would drop focus to <body>, which closes the pane in Chromium: the pane
  // holds it while the handles are rebuilt (a Delete, a set() from code), then the selected stop takes it.
  const renderHandles = () => {
    const had = rail.contains(activeIn(rail));
    if (had) pop.focus({ preventScroll: true });
    rail.replaceChildren();
    for (const s of g.stops) {
      const h = el("div", "twk-gradient-stop") as StopHandle; // a button can't be a slider
      h._stop = s;
      h.tabIndex = 0;
      h.setAttribute("role", "slider");
      h.style.left = s.pos * 100 + "%";
      h.style.setProperty("--stop", s.color);
      // Focus is selection: tabbing onto a stop points the picker at it.
      h.addEventListener("focus", () => select(s, false));
      let offBar = false;
      dragGesture(h, {
        // preventDefault suppresses click-to-focus, so focus explicitly (ringless); that also blurs
        // a dirty channel field while the old stop is still selected, so its commit lands there.
        onDown: (e) => {
          e.preventDefault();
          e.stopPropagation();
          h.focus({ focusVisible: false });
          select(s, false);
          offBar = false;
        },
        // A drag outlives what it moves when Solid is picked mid-drag, or the handles are rebuilt under it (a Delete, a
        // set() from code): from then on it moves nothing, and its release drops nothing.
        onMove: (e) => {
          if (!on || h.parentNode !== rail) return;
          // One rail rect for X and the off-bar Y test.
          const r = rail.getBoundingClientRect();
          moveStop(h, (e.clientX - r.left) / (r.width || 1));
          // Dragging ~24px clear of the bar removes the stop (floored at two).
          offBar = g.stops.length > 2 && (e.clientY < r.top - 24 || e.clientY > r.bottom + 24);
          h.dataset.removing = String(offBar);
        },
        // A drag that ends once its pane has closed (a click on its row, destroy(); fading out or gone) was let go of, not
        // dropped off the bar.
        onEnd: () => {
          const live = h.parentNode === rail; // a pane faded out keeps its rail: its handles still catch up
          if (offBar && on && live && !pop.inert && h.isConnected) removeStop(s);
          else {
            h.dataset.removing = "false";
            if (live) reorder(h);
          }
        },
        // Escape puts the stop back where it was, and back on the bar: it isn't dropped off it.
        hold: () => {
          const was = s.pos;
          return () => {
            offBar = false;
            moveStop(h, was);
          };
        },
      });
      h.addEventListener("dblclick", (e) => {
        e.preventDefault();
        removeStop(s);
      });
      // The slider keys, within the stop's span: arrows nudge by 1% (⇧ 10%), Page Up/Down by 10%, Home/End meet the
      // neighbours; Delete stays on the popover.
      h.addEventListener("keydown", (e) => {
        const [lo, hi] = span(s),
          nv = rangeStep(e, s.pos, 0.01, lo, hi, 0.1);
        if (nv == null) return;
        e.preventDefault();
        moveStop(h, clamp(+nv.toFixed(4), lo, hi));
      });
      rail.append(h);
    }
    reflectSel();
    if (had) handleFor(selStop)?.focus({ preventScroll: true });
  };
  // A drag only flips the selected flag, so the dragged handle stays live. body.set runs before
  // selStop switches: re-pointing blurs a dirty channel field, whose commit must land on the old stop.
  const select = (s: Stop, rerender: boolean) => {
    if (s !== selStop) {
      body.set(s.color, true);
      selStop = s;
    }
    rerender ? renderHandles() : reflectSel();
  };

  // A new stop's color: the bracketing stops mixed at the EASED progress as CSS mixes a gradient's, in the space the bar
  // blends through, alpha premultiplied and hue the gradient's way round, so it lands invisibly on the ramp the bar draws
  // (red to blue in RGB passes purple, not OKLCH's violet; red to transparent fades red, not toward black).
  const colorAt = (pos: number) => {
    const ss = sorted();
    let lo = ss[0],
      hi = ss[ss.length - 1];
    for (let k = 0; k < ss.length - 1; k++)
      if (pos >= ss[k].pos && pos <= ss[k + 1].pos) {
        lo = ss[k];
        hi = ss[k + 1];
        break;
      }
    // a pos outside the outermost stops never extrapolates
    const t = easingAt(KEYWORDS[g.easing], hi.pos > lo.pos ? clamp((pos - lo.pos) / (hi.pos - lo.pos), 0, 1) : 0);
    const sp = modeSpaceId(body.mode()),
      h: number = sp === "hsl" || sp === "hwb" ? 0 : sp === "oklch" || sp === "lch" ? 2 : -1; // the hue's index, if a polar space
    // CSS missing hue: a ~zero-chroma stop carries none, so the other's holds (white→red stays red).
    const at = (c: string) => {
      const o: Oklcha = parseColor(c);
      return { v: convert([o[0], o[1], o[2]], "oklch", sp), a: o[3], ach: o[1] < 1e-4 };
    };
    const a = at(lo.color),
      b = at(hi.color),
      al = a.a + (b.a - a.a) * t;
    if (h >= 0) {
      if (a.ach) a.v[h] = b.v[h];
      if (b.ach) b.v[h] = a.v[h];
      // CSS's hue fixup: the turn from a to b, in [0, 360), taken the way the gradient says
      const d = ((((b.v[h] - a.v[h]) % 360) + 360) % 360) as number,
        short = d >= 180 ? d - 360 : d; // [-180, 180), as before
      b.v[h] =
        a.v[h] +
        (g.hue == "increasing"
          ? d
          : g.hue == "decreasing"
            ? d && d - 360
            : g.hue == "longer"
              ? short > 0
                ? short - 360
                : short + 360
              : short);
    }
    // premultiplied, bar the hue; two clear stops mix straight
    const mix = a.v.map((x, i) =>
      i === h || !al ? x + (b.v[i] - x) * t : (x * a.a + (b.v[i] * b.a - x * a.a) * t) / al,
    ) as Vec3;
    const [L, C, H] = convert(mix, sp, "oklch");
    // normalize to [0,360) so the picker reads it cleanly
    return oklchStr(L, C, turn(H) || 0, al);
  };
  // only while a gradient shows, as insertStopAt: one color has no stops to take from
  const removeStop = (s: Stop) => {
    if (!on || g.stops.length <= 2) return;
    const i = g.stops.indexOf(s);
    if (i < 0) return; // a stale reference (rebuilt via set) must not splice(-1)
    g.stops.splice(i, 1);
    const next = selStop === s ? g.stops[Math.max(0, i - 1)] : selStop;
    select(next, true);
    change();
    handleFor(selStop)?.focus(); // keep focus on a handle so Delete can chain
  };
  // Insert a stop at `pos`, colored by sampling the gradient there, and select it. Shared by the + button and a
  // double-click on the bar. Both are hidden while one color shows, when there may be no stops to go between: a click
  // from code does nothing.
  const insertStopAt = (pos: () => number) => {
    if (!on) return;
    const at = clamp(pos(), 0, 1),
      s = { color: colorAt(at), pos: at };
    // Between the two stops colorAt() mixed, the first pair that holds `at`: at a hard edge, where stops share a
    // place, that is the near side, and after them all the far side would take the near side's color.
    g.stops.sort(byPos);
    const k = g.stops.findIndex((t, j) => at >= t.pos && at <= (g.stops[j + 1]?.pos ?? -1));
    g.stops.splice(k < 0 ? (at < g.stops[0].pos ? 0 : g.stops.length) : k + 1, 0, s);
    select(s, true);
    change();
  };
  // Double-click, not single, so it never fights grabbing a stop; a double-click on a stop falls through to its own
  // handler.
  bar.addEventListener("dblclick", (e) => {
    if ((e.target as Element).closest(".twk-gradient-stop")) return;
    e.preventDefault();
    const r = rail.getBoundingClientRect();
    insertStopAt(() => (e.clientX - r.left) / (r.width || 1));
  });

  // Delete / Backspace removes the selected stop, ignored while typing in a field and with Alt held (the panel's reset
  // chord).
  pop.tabIndex = -1;
  pop.addEventListener("keydown", (e) => {
    if (
      (e.key === "Delete" || e.key === "Backspace") &&
      !e.altKey &&
      !/^(input|textarea|select)$/i.test((e.target as Element).tagName) &&
      on &&
      g.stops.length > 2
    ) {
      e.preventDefault();
      removeStop(selStop);
    }
  });

  // Focus lands on what is being edited, past the switch: one color's plane, or a gradient's selected stop (not its
  // first: focus is selection, so that would re-point the picker on every open).
  popover(root, trigger, pop, {
    // the pane's height where it can't be measured: a gradient's is taller by its bar and its fields
    get fallbackH() {
      return on ? 370 : 282;
    },
    // It opens on a side with room for a gradient, so switching to one doesn't move it: one color's pane as it stands
    // (taller with channel fields than in hex), and the 88px of the bar and the fields under the picker.
    get tall() {
      return lone || on ? 0 : (pop.offsetHeight || 282) + 88;
    },
    anchor: root, // the row: its button is the whole of a gradient's row and only part of one color's
    onOpen: body.reflow,
    onReflow: body.reflow,
    initialFocus: () => (on ? handleFor(selStop) : body.el.querySelector<HTMLElement>(".twk-wg-area")),
  });

  // A gradient read from text replaces the one held. With as many stops as it had (a host mirroring values back) the
  // stop objects are updated in place, paired in position order, so a live drag keeps its handle and the picker its
  // stop; otherwise the selection goes to the stop nearest where it was.
  const take = (p: Gradient) => {
    const was = on ? sorted() : [],
      selPos = selStop?.pos || 0;
    blendIn(p.interpolation);
    if (p.stops.length === was.length) {
      was.forEach((s, i) => Object.assign(s, p.stops[i]));
      g = { ...p, stops: g.stops };
      for (const h of rail.children as HTMLCollectionOf<StopHandle>) {
        h.style.left = h._stop.pos * 100 + "%";
        h.style.setProperty("--stop", h._stop.color);
      }
      reflectSel();
    } else {
      g = p;
      selStop = g.stops.reduce((b, s) => (Math.abs(s.pos - selPos) < Math.abs(b.pos - selPos) ? s : b));
      renderHandles();
    }
    on = true;
    body.set(selStop.color, true);
  };
  // A gradient, or one color. Text shaped like a gradient that isn't one this reads is refused: false. Anything else
  // is the picker's to take or refuse, in its own words.
  const set = (v: unknown) => {
    if (v == null || v === get()) return;
    const p = lone ? null : parseGradient(v);
    if (p) take(p);
    else if (!lone && /gradient\(/i.test(v as string)) return false;
    else {
      on &&= !isColor(v as string);
      if (body.set(v as string, on) === false) return false; // refused: a paste counts it out
    }
    reflect();
    paint();
  };
  // randomize()'s draw: one color in the row's own notation and at its own alpha; a gradient is left as it is.
  const draw = () =>
    on
      ? undefined
      : body.like(
          `oklch(${(0.45 + Math.random() * 0.45).toFixed(2)} ${(0.05 + Math.random() * 0.2).toFixed(2)} ${Math.round(Math.random() * 360)})`,
        );

  renderHandles();
  reflect();
  paint();
  return { el: root, set, get, draw };
}

registerControl("color", createColor);

// For test/gradient-css.test.mjs, which checks it beside the easing parser.
export { easingAt };
