/* The core controls — always-registered constructors (slider, toggle, radio grid, select,
 * buttons, text, folder) plus createControl. Statically imported by the entry, so basic panels build synchronously. */
import {
  el,
  btn,
  txt,
  clamp,
  gridEnds,
  roundToStep,
  onGrid,
  readNum,
  asWritten,
  stepToward,
  normalizeRange,
  rangeStep,
  overlapsText,
  textBoxes,
  optValue,
  optLabel,
  titleCase,
  json,
  popover,
  radioButton,
  setRadioActive,
  activeIndex,
  navIndex,
  createSegmented,
  addPill,
  blade,
  foldBody,
  quietFocus,
  activeIn,
  words,
  wireHoverClass,
  registerControl,
  getControl,
  rubberBand,
  rubberRelease,
  EASE_SPRING,
  EASE_GLIDE,
  REDUCE_MOTION,
  numeric,
} from "../shared.js";
import { ICON_CHEVRON, chevronIcon } from "../icons.js";
import type { OnChange } from "../shared.js";
import type { Meta } from "../schema.js";
import type { Control, Option } from "../types.js";

// ── Slider control ──
const CLICK_THRESHOLD = 3,
  TAP_SLOP = 8; // px
function createSlider(meta: Meta, onChange: OnChange): Control {
  const label = meta.label;
  let { min, max, step } = normalizeRange(meta.min, meta.max, meta.step, [+(meta.value as number)], label);
  // A hard slider's range is its reachable grid: the ends move in to the first/last grid point,
  // so notches, hashmarks, keyboard ends, aria bounds and the emitted value agree. A soft slider keeps its authored
  // range.
  if (!meta.soft) [min, max] = gridEnds(min, max, step);
  const snap = (max - min) / step <= 6; // past ~6 stops, snapping at every step felt notchy
  const seed = Number.isFinite(+meta.value) ? asWritten(+meta.value, min, step) : min; // a non-finite seed → min
  // A soft slider keeps an out-of-range default, as set() does; pull is the detent's tension offset read by render().
  let value = meta.soft && !snap ? seed : clamp(seed, min, max),
    pull = 0,
    // The default reads back as written, between steps too, and so does a write of that same value (a reset, a
    // restore); any other write, a press, a drag or a notch lands on the grid (shared.ts onGrid). `exact`: the value is
    // the default, as written.
    exact = true;
  const def = value; // the default as it reads back

  const wrap = el("div", "twk-slider-wrap");
  const track = el("div", "twk-slider");
  const hashes = el("div", "twk-slider-hashmarks");
  const fill = el("div", "twk-slider-fill");
  const handle = el("div", "twk-slider-handle");
  const home = el("div", "twk-slider-default"); // where reset goes, shown while the value is elsewhere
  const labelEl = txt("span", "twk-slider-label", label);
  const valueEl = el("span", "twk-slider-value");
  // The readout is a text node plus a muted unit suffix; the param stays the bare number.
  const unit = typeof meta.unit === "string" ? meta.unit.trim() : "",
    numText = document.createTextNode("");
  const joined = !unit ? "" : /^[%°×]$/.test(unit) ? unit : " " + unit; // "50%", "90°", "1.5×", but "24 px", "300 ms"
  const unitEl = unit && txt("span", "twk-slider-unit", joined);
  valueEl.append(numText);
  if (unitEl) valueEl.append(unitEl);
  // A format that throws or returns a non-string falls back to the digits, so it can't blank the slider.
  const format = meta.format,
    parse = meta.parse;
  const show = (v: number) => {
    if (format) {
      try {
        const s = format(v);
        if (typeof s === "string" && s) return s;
      } catch {}
    }
    return readNum(v, min, step);
  };
  track.append(hashes, home, fill, handle, labelEl, valueEl);
  wrap.append(track);

  track.tabIndex = 0;
  track.setAttribute("role", "slider");
  track.setAttribute("aria-label", label);
  track.setAttribute("aria-valuemin", String(min));
  track.setAttribute("aria-valuemax", String(max));

  const q = (v: number) => roundToStep(v, min, step); // min/max sit on the grid, so a clamped value rounds inside
  const out = () => (exact ? value : q(value)); // what it reads back as
  const marks = snap
    ? Array.from(
        { length: Math.max(0, Math.round((max - min) / step) - 1) },
        (_, i) => (((i + 1) * step) / (max - min)) * 100,
      )
    : [];
  const homeAt = clamp((def - min) / (max - min || 1), 0, 1);
  home.style.left = homeAt * 100 + "%";
  for (const pct of marks) {
    const m = el("div", "twk-slider-hashmark");
    m.style.left = pct + "%";
    hashes.append(m);
  }

  // value stays continuous; only the readout + emitted value round to step.
  const render = () => {
    // clamp the visual; a soft readout shows its real number
    const pct = clamp(((value - min) / (max - min || 1)) * 100, 0, 100);
    const off = pull ? ` + ${pull.toFixed(1)}px` : "";
    const edge = `${pct}%${off}`;
    fill.style.width = pull ? `calc(${edge})` : pct + "%";
    handle.style.left = `max(5px, calc(${edge} - 9px))`; // the inset hairline rides just inside the fill edge
    const qv = out(),
      qvText = show(qv);
    numText.data = qvText;
    track.classList.toggle("is-moved", qv !== def);
    track.setAttribute("aria-valuenow", String(qv));
    track.setAttribute("aria-valuetext", qvText + joined);
    // Value-dodge: the handle dims only while its real pixel span overlaps the label or value text.
    const m = boxes(),
      trackW = m[0],
      valueW = m[4] - m[3];
    if (trackW) {
      // The label's room is what the readout leaves: 12px inset + 8px gap + the readout's 10px inset.
      if (valueW) labelEl.style.maxWidth = Math.max(0, trackW - valueW - 30) + "px";
      const hx = Math.max(5, (pct / 100) * trackW + pull - 9);
      track.classList.toggle("is-dodge", overlapsText(m, hx, 3));
      track.classList.toggle("is-over", Math.abs(hx + 1.5 - homeAt * trackW) < 4); // the handle is on the default's tick
    }
  };
  // measured as the boxes change (fonts settling, a resize), not on every move
  const boxes = textBoxes(wrap, labelEl, valueEl, render);
  render();

  // The press: none between presses, a click until it travels past the threshold, then a scrub. On the track it moves
  // the value at once. On the readout (`edit`) it moves nothing until it scrubs, and one that never does is a click,
  // which opens the editor. `fine` anchors the scrub while Alt is held. `rect` is measured at each press and outlives
  // it: a snap slider settles on it.
  let rect: DOMRect | null = null,
    press: {
      id: number;
      x: number;
      y: number;
      v: number;
      exact: boolean; // v was the default, as written
      at: Element; // what took the pointer capture
      edit?: boolean;
      far?: boolean; // it left where it began, so it's no click
      scrub?: boolean;
      fine?: { x: number; v: number } | null;
    } | null = null,
    noEdit = false, // the readout's last press scrubbed or was taken back, so its click opens nothing
    snapTimer: number;
  const GLIDE_FILL = `width 0.34s ${EASE_GLIDE}`;
  const GLIDE_HANDLE = `left 0.34s ${EASE_GLIDE}, opacity 0.15s, transform 0.2s ${EASE_SPRING}`;
  // The press glide of a continuous slider: on at the press, off on the first move and once the press has landed.
  const glide = (on: boolean) => {
    fill.style.transition = on ? GLIDE_FILL : "";
    handle.style.transition = on ? GLIDE_HANDLE : "";
  };
  // Discrete detent: the value commits at 30% of the gap and the handle springs to the notch,
  // leaning toward the cursor. Driven by springFrame below, only while dragging or settling.
  const FINE_GAIN = 0.2;
  // The rect is in the pointer's own px, so an ancestor transform cancels by itself.
  const valFromX = (clientX: number) => {
    if (!rect) return value;
    const pct = clamp((clientX - rect.left) / rect.width, 0, 1);
    return clamp(min + pct * (max - min), min, max);
  };
  // refused: anything but a finite number or numeric string (null, true, "" and [] aren't 0 or 1); soft may exceed the
  // range
  const set = (v: number | string, fire = true, written = false) => {
    if (!numeric(v)) return false;
    v = +v;
    const keep = written && asWritten(v, min, step) === seed;
    // a write while a notch is still settling: the spring would put the old notch back on its next frame
    if (written && !press && sRAF) {
      springStop();
      pull = 0;
      track.classList.remove("is-active");
    }
    exact = keep;
    value = keep
      ? meta.soft && !snap
        ? seed
        : clamp(seed, min, max)
      : snap
        ? clamp(q(v), min, max)
        : meta.soft
          ? v
          : clamp(v, min, max);
    render();
    if (fire) onChange(out());
  };

  // ── Spring-commit detent (snap sliders) ──
  // Physics in step-index space (notches at integers).
  const STEPS = Math.max(1, Math.round((max - min) / step));
  const C_COMMIT = 0.2,
    C_LEAN = 0.3,
    C_K = 520,
    C_D = 27; // C_COMMIT = 0.5 − 0.30 (commit fraction)
  const toIdx = (v: number) => (v - min) / step;
  let sx = 0,
    sv = 0,
    sRAF = 0,
    sPrevEi: number | null = null,
    cursorVal = value,
    sPrevT = 0;
  const springStop = () => {
    if (sRAF) cancelAnimationFrame(sRAF);
    sRAF = 0;
    sPrevT = 0;
  };
  const springFrame = (now: number) => {
    // panel torn down mid-drag — bail
    if (!track.isConnected) {
      springStop();
      return;
    }
    const dt = sPrevT ? Math.min((now - sPrevT) / 1000, 0.05) : 1 / 60;
    sPrevT = now;
    const trackW = wrap.offsetWidth || (rect && rect.width) || 1;
    const ui = toIdx(clamp(cursorVal, min, max));
    const ei = clamp(Math.round(ui + C_COMMIT), 0, STEPS); // eager commit: 30% past the notch
    const tx = press ? ei + C_LEAN * clamp(ui - ei, -0.5, 0.5) : ei; // lean toward the cursor, then settle on the notch
    // Reduced motion: the handle sits on its target every frame. The CSS kill-switch can't reach
    // this, since the detent drives left/width from rAF, not a transition. Read live.
    if (REDUCE_MOTION.matches) {
      sx = tx;
      sv = 0;
    } else {
      let t = dt;
      const h = 1 / 240;
      while (t > 1e-4) {
        const s = Math.min(h, t);
        t -= s;
        const a = C_K * (tx - sx) - C_D * sv;
        sv += a * s;
        sx += sv * s;
        if (sx < 0) {
          sx = 0;
          sv = 0;
        }
        if (sx > STEPS) {
          sx = STEPS;
          sv = 0;
        }
      }
    }
    pull = (((sx - ei) * step) / (max - min || 1)) * trackW; // spring offset from the committed notch, in px
    value = clamp(min + ei * step, min, max);
    exact = false;
    render();
    // emit once per commit, not per frame
    if (ei !== sPrevEi) {
      sPrevEi = ei;
      onChange(out());
    }
    if (!press && Math.abs(sv) < 0.004 && Math.abs(sx - ei) < 0.004) {
      sx = ei;
      sv = 0;
      pull = 0;
      render();
      springStop();
      track.classList.remove("is-active");
    } else sRAF = requestAnimationFrame(springFrame);
  };
  const springStart = (clientX: number) => {
    sx = toIdx(value);
    sv = 0;
    sPrevEi = exact && !onGrid(value, min, step) ? null : Math.round(toIdx(value)); // a default between notches: the first notch is a change
    cursorVal = valFromX(clientX);
    if (!sRAF) sRAF = requestAnimationFrame(springFrame);
  };

  // The press takes hold of the value: snap springs to the pressed notch; continuous glides there, the glide cleared on
  // the first move so dragging stays 1:1.
  const engage = (clientX: number) => {
    clearTimeout(snapTimer);
    track.style.transition = "";
    track.classList.add("is-active");
    glide(!snap);
    if (snap) springStart(clientX);
    else set(valFromX(clientX));
  };
  const down = (e: PointerEvent, edit?: boolean) => {
    if (valueEl.classList.contains("is-editing")) return;
    if (e.button !== 0 || press) return; // primary button only; no second-pointer hijack
    // Not on the readout: WebKit drops a tap's click once its pointerdown is cancelled, and that click is the editor's.
    if (!edit) e.preventDefault();
    // preventDefault suppressed click-to-focus; restore it without the keyboard ring (programmatic focus otherwise
    // reads as keyboard).
    track.focus({ focusVisible: false });
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, v: value, exact, at: e.target as Element, edit };
    noEdit = false;
    try {
      (e.target as Element).setPointerCapture(e.pointerId);
    } catch {}
    rect = wrap.getBoundingClientRect();
    if (!edit) engage(e.clientX);
  };
  // The readout's own listener, so nothing wired on it after (the panel's reset) can keep the press from the slider;
  // from there it reaches the track with the press already taken.
  valueEl.addEventListener("pointerdown", (e) => down(e, true));
  track.addEventListener("pointerdown", (e) => down(e));
  track.addEventListener("pointermove", (e) => {
    if (!press || e.pointerId !== press.id) return;
    // Released outside the window: a captured pointerup never reaches us, so bail on the next move.
    if (e.buttons === 0) {
      up();
      return;
    }
    // A finger's tap on the readout wanders further than a mouse's click before it's a drag, and only sideways travel
    // takes hold of the value there: a swipe up or down is the page's scroll, about to be taken away.
    const slop = press.edit && e.pointerType !== "mouse" ? TAP_SLOP : CLICK_THRESHOLD,
      dx = e.clientX - press.x;
    if (Math.hypot(dx, e.clientY - press.y) > slop) press.far = true;
    if (!press.scrub && press.far && (!press.edit || Math.abs(dx) > slop)) {
      if (press.edit) engage(e.clientX);
      press.scrub = true;
      glide(false);
    }
    if (press.scrub) {
      rubberBand(track, rect, e.clientX);
      if (snap) {
        cursorVal = valFromX(e.clientX); // read by the spring loop
      } else {
        // Alt = fine scrub: a low-gain relative drag, re-anchored when Alt engages.
        let raw: number;
        if (e.altKey) {
          const fine = (press.fine ||= { x: e.clientX, v: value });
          raw = clamp(fine.v + ((e.clientX - fine.x) / rect.width) * (max - min) * FINE_GAIN, min, max);
        } else {
          press.fine = null;
          raw = valFromX(e.clientX);
        }
        set(raw);
      }
    }
  });
  // `cancel`: the browser took the press as a scroll (touch-action: pan-y), or Escape took it back, so the value it began
  // from comes back.
  const up = (e?: PointerEvent, cancel?: boolean) => {
    if (!press || (e && e.pointerId !== press.id)) return;
    if (press.edit) {
      noEdit = !!press.far || !!cancel;
      // it never took hold of the value, so there's nothing to put back or settle
      if (!press.scrub) {
        press = null;
        return;
      }
    }
    // A default between a snap slider's notches comes back as written, at once: the spring would settle it on one.
    const between = !!cancel && snap && press.exact && !onGrid(press.v, min, step);
    if (between) {
      springStop();
      pull = 0;
    }
    if (cancel) set((cursorVal = press.v), true, press.exact);
    press = null;
    if (snap && !between) {
      // Let the spring settle; springFrame drops is-active once it lands.
      if (!sRAF) sRAF = requestAnimationFrame(springFrame);
    } else {
      // Drop the press glide once it's home.
      snapTimer = setTimeout(() => glide(false), 360);
      track.classList.remove("is-active");
    }
    rubberRelease(track);
  };
  track.addEventListener("pointerup", up);
  track.addEventListener("pointercancel", (e) => up(e, true));
  track.addEventListener("lostpointercapture", up); // capture loss ends the drag like a release
  wireHoverClass(track, render); // re-measure the dodge on first hover
  // A key's step, the track's and the typed field's alike; false when the key isn't one.
  const stepBy = (e: KeyboardEvent) => {
    const nv = rangeStep(e, value, step, min, max, (max - min) / 10 || step * 10);
    if (nv == null) return false;
    e.preventDefault();
    // instant step: cancel an in-flight settle + its styling
    if (snap) {
      springStop();
      pull = 0;
      track.classList.remove("is-active");
    }
    // The default off the grid goes to the next grid point that way; any other value moves a whole step. A soft
    // slider's value past the track, typed or authored, steps from where it is: the track's end would throw it away.
    // A key it can't follow further out writes nothing: written again, a value off the grid would land on it.
    const far = meta.soft && !snap,
      to = clamp(
        exact ? stepToward(value, nv, min, step) : nv,
        far ? Math.min(min, value) : min,
        far ? Math.max(max, value) : max,
      );
    if (!far || to !== value) set(to);
    return true;
  };
  track.addEventListener("keydown", (e) => {
    if (e.target !== track) return; // keys typed into the inline editor are its own
    // Keys don't steer a pointer drag, but Escape takes it back to where it began, and is no pane's to close.
    if (press) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        const { id, at } = press;
        up(undefined, true);
        try {
          at.releasePointerCapture(id);
        } catch {}
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      return openEditor();
    }
    stepBy(e);
  });

  // The inline editor, reached from a click on the readout or Enter on the focused track. Enter commits and Escape
  // cancels, both returning focus to the track; a blur commits and leaves focus where the user sent it.
  const openEditor = () => {
    if (valueEl.classList.contains("is-editing")) return;
    const input = el("input", "twk-slider-input");
    input.type = "text";
    input.inputMode = parse ? "text" : "decimal";
    quietFocus(input); /* click-to-type stays ringless; Enter from the track rings it */
    input.setAttribute("aria-label", label);
    // with a parse, the field edits the formatted text
    const text = () => (input.value = parse ? show(out()) : readNum(out(), min, step));
    text();
    // read back: a text field drops line breaks; `from`, what Escape puts back once a key has stepped it
    let opened = input.value;
    const from = value;
    // The readout's own width, so the field is the hover's pill and the second click of a double-click lands on it;
    // wider only for text that needs it. A figure is 1ch (tabular), parsed text may be wider, so typing it gets a spare.
    // Layout px: under a scaled or zoomed ancestor the rect is in screen px, and the field would open that much off.
    const r = valueEl.getBoundingClientRect().width,
      o = valueEl.offsetWidth,
      w = !o || Math.abs(r - o) < 1 ? r : o;
    // The unit stays where it reads, a suffix after the text that isn't part of it: the pill holds just what it shows,
    // and what's typed is the number alone. The readout lends the field its unit span while it's open, and its width
    // moves from the text's box to the field's right padding (--twk-unit-w), so the pill keeps its size and the figures
    // stay put.
    const u = unitEl && r ? (unitEl.getBoundingClientRect().width * w) / r : 0,
      t = w - u;
    input.style.setProperty("--twk-unit-w", u + "px");
    const fit = (spare = 0) => (input.style.width = `max(${t}px, ${input.value.length + spare}ch)`);
    // It opens as the pill exactly unless its text is the longer: counted in ch, a "." would widen "1.0" past it. A pill
    // that measures nothing (no layout) leaves the count to size it.
    if (w && opened.length <= numText.data.length) input.style.width = `${t}px`;
    else fit();
    input.addEventListener("input", () => fit(parse ? 1 : 0));
    valueEl.classList.add("is-editing");
    valueEl.replaceWith(input);
    if (unitEl) input.after(unitEl);
    input.focus();
    input.select();
    const restore = () => {
      input.replaceWith(valueEl);
      if (unitEl) valueEl.append(unitEl);
      valueEl.classList.remove("is-editing");
    };
    // Typed text is read by `parse`, or else strictly as a whole number (not parseFloat, which reads
    // "1,000" as 1). Only a finite number commits, and never text left as it opened: a format coarser
    // than the step would move the value just by opening the editor.
    const take = () => {
      const t = input.value;
      let p = NaN;
      if (t !== opened)
        try {
          p = parse ? parse(t) : Number(t.replace(unit, "").trim() || NaN);
        } catch {}
      if (Number.isFinite(p)) set(meta.soft ? p : clamp(p, min, max), true, true);
    };
    const commit = () => {
      take();
      restore();
    };
    input.addEventListener("pointerdown", (e) => e.stopPropagation());
    // The second click of a double-click on the readout lands here and leaves the whole number selected, not the
    // word under it ("0" of "-0.040"). After a click of the field's own, a double-click selects as text does.
    let own = false;
    input.addEventListener("mousedown", (e) => {
      if (e.detail > 1 && !own) e.preventDefault();
      else own = true;
    });
    input.addEventListener("blur", commit);
    // Focus moves to the track BEFORE the input leaves the DOM (blur-commit unhooked so it doesn't commit
    // twice): removing a focused node first lands focus on <body>, and a focus() in the same task was dropped.
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        input.removeEventListener("blur", commit);
        track.focus();
        commit();
      }
      // an Escape here mustn't also close a hosting popover, or a host <dialog> (its default)
      else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        input.removeEventListener("blur", commit);
        track.focus();
        if (value !== from) set(from, true, true);
        restore();
      }
      // ↑ and ↓ step it as they do the track, from what's typed if it reads, and the field stays open on the new value;
      // ← → Home and End stay the caret's.
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        take();
        stepBy(e);
        opened = text();
        fit(parse ? 1 : 0);
        input.select();
      }
    });
  };
  valueEl.addEventListener("click", () => {
    if (noEdit) noEdit = false;
    else openEditor();
  });

  return {
    el: wrap,
    set: (v: number | string) => {
      // A write while the readout is held (the panel's hold-to-reset) ends that press: the finger's drift after it is
      // no drag, and its release no click.
      if (press?.edit && !press.scrub) {
        press = null;
        noEdit = true;
      }
      return set(v, false, true); // false: refused, not a number
    },
    get: out,
    range: [min, max],
    resetOn: valueEl,
  };
}

function createToggle(meta: Meta, onChange: OnChange): Control {
  const row = el("div", "twk-row");
  // The segmented control IS the state; this maps boolean ↔ "on"/"off" at the rim.
  const tr = words(),
    seg = createSegmented(
      [
        { value: "off", label: tr("off", "Off") },
        { value: "on", label: tr("on", "On") },
      ],
      meta.value ? "on" : "off",
      (v) => onChange(v === "on"),
      meta.label,
      "on",
    );
  row.append(txt("span", "twk-row-label", meta.label), seg.el);
  return { el: row, set: (v: unknown) => seg.set(v ? "on" : "off"), get: () => seg.get() === "on" };
}

// ── Radio grid — a segmented control wrapped into a 2- or 3-column grid for a small set of short presets. With no
// label it takes the whole row in equal cells, and four fit on one line. ──
function createRadiogrid(meta: Meta, onChange: OnChange): Control {
  const options: Option[] = meta.options || [];
  const n = options.length,
    max = meta.label ? 3 : 4;
  const cols = Math.min(max, Math.max(2, meta.cols || (n <= max ? n : n === 4 ? 2 : 3)));
  // several rows keep equal columns
  const row = el("div", n > cols ? "twk-radiogrid is-grid" : "twk-radiogrid");
  const grid = el("div", "twk-radiogrid-grid");
  grid.style.setProperty("--twk-rg-cols", cols);
  grid.setAttribute("role", "radiogroup");
  grid.setAttribute("aria-label", meta.label || titleCase(meta.key));
  let value = meta.value ?? optValue(options[0]);
  // A pill slides to the pick, along a row or down the grid; until it's measured the picked cell keeps its own fill.
  const measure = addPill(grid, "twk-radiogrid-pill");
  // lazy `set` — it's declared below
  const btns = options.map((o) => {
    const b = radioButton("twk-radiogrid-btn", o, (v) => set(v));
    grid.append(b);
    return b;
  });
  const reflect = () => {
    setRadioActive(btns, value);
    measure(true);
  };
  // null clears the selection; an unknown value is refused, bar the default written off the options, so reset()
  // restores it
  const set = (v: unknown, fire = true) => {
    if (v != null && v !== meta.value && !btns.some((b) => b._twVal === v)) return false;
    value = v;
    reflect();
    if (fire) onChange(v);
  };
  grid.addEventListener("keydown", (e) => {
    const i = activeIndex(btns, value);
    if (i < 0) return;
    const j = navIndex(e.key, i, btns.length, cols);
    if (j < 0) return;
    // _twVal, not dataset.value (which stringifies)
    e.preventDefault();
    if (j !== i) {
      set(btns[j]._twVal);
      btns[j].focus();
    }
  });
  reflect();
  row.append(txt("span", "twk-radiogrid-label", meta.label), grid);
  return { el: row, set: (v: unknown) => set(v, false), get: () => value };
}

// ── Select ──
// An option's color: one token, no nesting, so a `)` can't close it early and splice a url() into the background
// shorthand.
const COLOR_TOKEN = /^(?:#[0-9a-f]{3,8}|[a-z]+|(?:oklch|oklab|rgba?|hsla?|hwb|lab|lch|color|var)\([^()]*\))$/i;
const CHEVRON = chevronIcon("twk-select-chevron");
function createSelect(meta: Meta, onChange: OnChange): Control {
  let value = meta.value;
  const opts = meta.options.map((o) => ({
    value: optValue(o),
    label: optLabel(o),
    color:
      o && typeof o === "object" && typeof o.color === "string" && COLOR_TOKEN.test(o.color.trim())
        ? o.color.trim()
        : "",
  }));
  const root = el("div", "twk-select");
  const trigger = btn("twk-select-trigger");
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  const right = el("span", "twk-select-right");
  // Option swatches sit over a checker so alpha reads.
  const swatchCss = (c: string) => `linear-gradient(${c}, ${c}), var(--twk-checker)`;
  const swatch = (c: string) => {
    const s = el("span", "twk-option-swatch");
    s.style.background = swatchCss(c);
    return s;
  };
  const valSwatch = el("span", "twk-option-swatch"),
    valEl = el("span", "twk-select-value");
  right.append(valSwatch, valEl);
  right.insertAdjacentHTML("beforeend", CHEVRON);
  trigger.append(txt("span", "twk-select-label", meta.label), right);
  const dropdown = el("div", "twk-select-dropdown");
  dropdown.setAttribute("role", "listbox");
  const optButtons = opts.map((o) => {
    const b = btn("twk-select-option");
    b.setAttribute("role", "option");
    if (o.color) b.append(swatch(o.color));
    b.append(txt("span", "twk-option-label", o.label));
    b.dataset.value = String(o.value);
    b.addEventListener("click", () => {
      set(o.value);
      pop.close();
    });
    dropdown.append(b);
    return b;
  });
  root.append(trigger, dropdown);
  // dataset stringifies, so compare as strings
  const reflect = () => {
    const cur = opts.find((o) => o.value === value);
    valEl.textContent = cur?.label ?? value;
    valSwatch.style.display = cur?.color ? "" : "none";
    if (cur?.color) valSwatch.style.background = swatchCss(cur.color);
    optButtons.forEach((b) => {
      const sel = b.dataset.value === String(value);
      b.dataset.selected = String(sel);
      b.setAttribute("aria-selected", String(sel));
    });
  };
  // null clears the selection; an unknown value is refused, bar the default written off the options, so reset()
  // restores it
  const set = (v: unknown, fire = true) => {
    if (v != null && v !== meta.value && !opts.some((o) => o.value === v)) return false;
    value = v;
    reflect();
    if (fire) onChange(v);
  };
  // The shared popover shell: portaled to <body>, closes on outside-press / Esc / scroll-away,
  // and opening it closes any other popover.
  let typed = "",
    typedAt = 0; // the type-ahead buffer; a fresh open starts it over, as a native popup does
  const pop = popover(root, trigger, dropdown, {
    fallbackH: 200,
    movable: false, // a menu: it closes on a pick, so it never stays in the way
    onOpen: () => {
      typed = "";
      (optButtons.find((b) => b.dataset.value === String(value)) || optButtons[0])?.focus();
    },
  });
  // Enter/Space on a focused option selects it natively via click; Tab away closes by the shell's focusout rule.
  trigger.addEventListener("keydown", (e) => {
    if (!pop.isOpen() && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      pop.open();
    }
  });
  dropdown.addEventListener("keydown", (e) => {
    const i = optButtons.indexOf(activeIn(dropdown) as HTMLButtonElement);
    let j = i;
    // monotonic, so a wall-clock step can't pin the beat open
    const inBeat = !!typed && performance.now() - typedAt < 600;
    if (e.key === "ArrowDown") j = i < 0 ? 0 : Math.min(optButtons.length - 1, i + 1);
    else if (e.key === "ArrowUp") j = i < 0 ? optButtons.length - 1 : Math.max(0, i - 1);
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = optButtons.length - 1;
    else if (
      e.key.length === 1 &&
      (e.key !== " " || inBeat) &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.isComposing
    ) {
      // Type-ahead, as a native select: keys within a beat form a prefix that moves focus to the first label starting
      // with it, the same key over and over cycles its matches, and no match leaves focus where it is. A space joins a
      // prefix under way and is never also the option's activation; on its own it stays the option's.
      const k = e.key.toLowerCase();
      typed = (inBeat ? typed : "") + k;
      typedAt = performance.now();
      // compared per key, since "İ" lowercases to two code units
      const one = typed === k.repeat(typed.length / k.length),
        needle = one ? k : typed;
      const hit = (lo: number) =>
        opts.findIndex((o, n) => n >= lo && String(o.label).toLowerCase().trimStart().startsWith(needle));
      // a lone key moves past the focused option, a growing prefix re-tests it; the second pass wraps
      j = hit(one ? i + 1 : i);
      if (j < 0) j = hit(0);
      if (j < 0 && e.key !== " ") return; // a prefix's space is swallowed even unmatched, so it never also picks
    } else return;
    e.preventDefault();
    optButtons[j]?.focus();
  });
  reflect();
  return { el: root, set: (v: unknown) => set(v, false), get: () => value };
}

function createButton(meta: Meta) {
  const b = txt("button", "twk-button", meta.label);
  // a verbose form can carry a non-function action; as the group does, ignore it
  b.addEventListener("click", () => typeof meta.action === "function" && meta.action());
  return blade(b);
}

// ── Button group — a row of compact actions under one label. `buttons` is { label: fn } or [{label, action}]. ──
function createButtonGroup(meta: Meta) {
  const row = el("div", "twk-row twk-buttongroup");
  if (meta.label) row.append(txt("span", "twk-row-label", meta.label));
  const group = el("div", "twk-buttongroup-btns");
  // an entry with no label is still a button, not an empty pill; one that isn't an object (a null) is skipped, not the
  // whole group
  const list: [string, () => void][] = Array.isArray(meta.buttons)
    ? meta.buttons
        .filter((b) => b && typeof b === "object")
        .map((b) => [b.label ?? words()("button", "Button"), b.action])
    : Object.entries(meta.buttons || {});
  for (const [lab, fn] of list) {
    const b = txt("button", "twk-buttongroup-btn", lab);
    b.addEventListener("click", () => typeof fn === "function" && fn());
    group.append(b);
  }
  row.append(group);
  return blade(row);
}

// ── Separator — a thin divider to break a long panel into sections. ──
const createSeparator = () => blade(el("div", "twk-separator"));

// ── String — a labeled text input ──
function createString(meta: Meta, onChange: OnChange): Control {
  // A non-string default holds its string form so get() and reset() agree with the input.
  const str = (v: unknown) => (v == null ? "" : typeof v === "object" ? json(v) : String(v));
  let value = str(meta.value);
  const multi = meta.rows > 0;
  const row = el("div", multi ? "twk-row twk-row-multiline" : "twk-row");
  const input = el(multi ? "textarea" : "input", multi ? "twk-text twk-textarea" : "twk-text");
  if (multi) (input as HTMLTextAreaElement).rows = meta.rows;
  else (input as HTMLInputElement).type = "text";
  input.value = value;
  quietFocus(input); // click-to-type stays ringless; Tab rings
  if (meta.placeholder) input.placeholder = meta.placeholder;
  input.addEventListener("input", () => {
    value = input.value;
    onChange(value);
  });
  // Long text clips softly: the edge with more past it fades (a mask, so the fade is the panel's own backdrop).
  const clip = () => {
    const more = input.scrollHeight - input.clientHeight > 1;
    input.classList.toggle("is-clip-top", more && input.scrollTop > 1);
    input.classList.toggle("is-clip-bottom", more && input.scrollTop + input.clientHeight < input.scrollHeight - 1);
  };
  if (multi) {
    input.addEventListener("scroll", clip);
    input.addEventListener("input", clip);
    if (typeof ResizeObserver === "function") new ResizeObserver(clip).observe(input);
    // The drawn grip (the row's ::after) is the handle, not the browser's own resizer under it, which Safari gives no
    // cursor: a press in the row's corner drags the field's height.
    const onGrip = (e: Event, at: { clientX: number; clientY: number }) => {
      const r = row.getBoundingClientRect();
      return e.target == row && at.clientX >= r.right - 20 && at.clientY >= r.bottom - 20;
    };
    // A finger there drags the grip too: a pseudo-element takes no touch-action, so the page's pan is refused here.
    row.addEventListener("touchstart", (e) => onGrip(e, e.touches[0]) && e.preventDefault(), { passive: false });
    row.addEventListener("pointerdown", (e) => {
      if (e.button || !onGrip(e, e)) return; // the primary button only, as the kit's other drags
      e.preventDefault(); // no text selection as it drags
      row.setPointerCapture?.(e.pointerId);
      const from = input.offsetHeight - e.clientY;
      const move = (m: PointerEvent) => (input.style.height = `${Math.max(0, from + m.clientY)}px`); // CSS holds the floor
      const done = () => row.removeEventListener("pointermove", move);
      row.addEventListener("pointermove", move);
      for (const end of ["pointerup", "pointercancel"]) row.addEventListener(end, done, { once: true });
    });
  }
  row.append(txt("span", "twk-row-label", meta.label), input);
  // null → "", not the literal "undefined"
  return {
    el: row,
    set: (v: unknown) => {
      value = str(v);
      input.value = value;
      if (multi) clip();
    },
    get: () => value,
  };
}

// ── Folder — a collapsible titled group; `body` is the inner container the caller fills. ──
function createFolder(meta: { label: string }) {
  const root = el("div", "twk-folder");
  const header = btn("twk-folder-header");
  header.setAttribute("aria-expanded", "true");
  header.append(txt("span", "twk-folder-title", meta.label));
  header.insertAdjacentHTML("beforeend", ICON_CHEVRON); // chevron trails the title
  const body = el("div", "twk-folder-body");
  const inner = el("div", "twk-controls");
  body.append(inner);
  root.append(header, body);
  // the shared fold: class + aria-expanded + inert on the body
  const collapse = (c: boolean) => foldBody(root, header, body, c);
  header.addEventListener("click", () => collapse(!root.classList.contains("is-collapsed")));
  return { el: root, body: inner, setCollapsed: collapse };
}
/** Builds a control from the registry; a constructor that throws degrades to null so one bad control can't abort the
 * panel. */
function createControl(meta: Meta, onChange: OnChange): Control | null {
  const make = getControl(meta.type);
  if (!make) return null;
  try {
    return make(meta, onChange);
  } catch (e) {
    console.error("[tweaks] control failed to build:", meta && meta.type, e);
    return null;
  }
}
// Core controls register synchronously; lazy ones register when imported.
registerControl("slider", createSlider);
registerControl("checkbox", createToggle);
registerControl("radiogrid", createRadiogrid);
registerControl("list", createSelect);
registerControl("button", createButton);
registerControl("buttongroup", createButtonGroup);
registerControl("separator", createSeparator);
registerControl("text", createString);
registerControl("folder", createFolder);

export { createFolder, createControl };
