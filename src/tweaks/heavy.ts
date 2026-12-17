/* Tweaks — what only the lazy controls use: the numeric field engine and its scrub, the
 * press-drag gesture, the SVG factory and the modal-trigger row, kept out of
 * the shared chunk. It also registers the Number control, which no shorthand infers. */
import {
  el,
  btn,
  txt,
  clamp,
  carrySkin,
  portalTo,
  placeBelow,
  words,
  quietFocus,
  stepPrecision,
  gridEnds,
  roundToStep,
  asWritten,
  readNum,
  stepToward,
  getControl,
  registerControl,
  announce,
  onReady,
  onLive,
  sayNow,
  numeric,
  optValue,
  zoomOf,
} from "./shared.js";
import type { Built, NumSpec, NumField, OnChange } from "./shared.js";
import type { Meta } from "./schema.js";
import type { Entry } from "./panel.js";
import type { Control } from "./types.js";

const svgNS = "http://www.w3.org/2000/svg";
// The SVG twin of shared.ts's el().
const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, cls?: string): Built<SVGElementTagNameMap[K]> => {
  const n = document.createElementNS(svgNS, tag);
  if (cls) n.setAttribute("class", cls);
  return n;
};
// A token reads back as its light-dark(light, dark) pair, which a canvas can't parse: keep the arm the node's
// color-scheme paints with ("light dark" follows the OS), innermost pairs included, as CSS would.
const pickScheme = (v: string, cs: CSSStyleDeclaration) => {
  if (!/light-dark\(/i.test(v)) return v;
  const s = cs.colorScheme || "",
    dark = /\bdark\b/.test(s) && (!/\blight\b/.test(s) || matchMedia("(prefers-color-scheme: dark)").matches);
  for (let i; (i = v.search(/light-dark\(/i)) !== -1;) {
    let depth = 0,
      comma = -1,
      j = i + 11;
    for (; j < v.length; j++) {
      const c = v[j];
      if (c === "(") depth++;
      else if (c === ")") {
        if (!depth) break;
        depth--;
      } else if (c === "," && !depth && comma < 0) comma = j;
    }
    if (comma < 0 || j >= v.length) return ""; // malformed: the caller's fallback color
    v = v.slice(0, i) + (dark ? v.slice(comma + 1, j) : v.slice(i + 11, comma)).trim() + v.slice(j + 1);
  }
  return v;
};
const cssVar = (node: Element, name: string) => {
  const r = getComputedStyle(node);
  return pickScheme(r.getPropertyValue(name).trim(), r);
};
// One getComputedStyle for both reads — this runs in the FPS draw loop.
const accentColor = (node: Element) => {
  const r = getComputedStyle(node);
  const v = (n: string) => pickScheme(r.getPropertyValue(n).trim(), r);
  return v("--twk-accent") || v("--twk-text-primary") || "#fff";
};
// Escape in an edited field restores `kept` and stops; otherwise it passes on and closes the pane. Without this,
// closing blurred the field and committed the half-typed value.
const escapeReverts = (input: HTMLInputElement, kept: () => string) =>
  input.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key !== "Escape" || input.value === kept()) return;
    e.preventDefault();
    e.stopPropagation();
    input.value = kept();
  });
// A button that is only an icon: `name` is its accessible name and its tooltip.
const iconBtn = (cls: string, svg: string, name: string, act: () => void) => {
  const b = btn(cls, svg);
  b.setAttribute("aria-label", name);
  b.title = name;
  b.addEventListener("click", act);
  return b;
};
// A slider inside an editor, soft: its track spans what people reach for, and a value typed or authored past it holds
// up to the editor's own limits. `fit` takes the slider's value in and hands back what was kept, shown when it differs.
const softSlider = (meta: Partial<Meta>, fit: (v: number) => number, then: () => void) => {
  const s: Control = getControl("slider")!({ ...meta, soft: true } as Meta, (v) => {
    const kept = fit(v as number);
    if (kept !== v) s.set(kept);
    then();
  });
  return s;
};
// Drag a pane by its edge (padding, or a gap between parts) to uncover what's beneath; it keeps that offset from its
// row while open (st.moved), and the next open resets it. Bound by popover() on a movable pane's first open.
const dragPane = (pop: HTMLElement, st: { open: boolean; moved: boolean }, place: () => void) =>
  pop.addEventListener("pointerdown", (e: PointerEvent) => {
    if (e.target !== pop || e.button !== 0 || !st.open) return;
    e.preventDefault(); // no text selection, and focus stays where it was
    const id = e.pointerId,
      sx = e.clientX,
      sy = e.clientY,
      ox = parseFloat(pop.style.left),
      oy = parseFloat(pop.style.top),
      z = zoomOf(pop), // the pointer moves in the screen's px, the pane in its own
      wasMoved = st.moved;
    let going = false;
    try {
      pop.setPointerCapture(id);
    } catch {}
    const move = (m: PointerEvent) => {
      if (m.pointerId !== id) return;
      if (!going) {
        if (Math.hypot(m.clientX - sx, m.clientY - sy) < 4) return;
        going = st.moved = true;
        pop.classList.add("is-moving");
      }
      pop.style.left = ox + (m.clientX - sx) / z + "px";
      pop.style.top = oy + (m.clientY - sy) / z + "px";
      place();
    };
    const end = (m: PointerEvent) => {
      if (m.pointerId === id) stop();
    };
    // Escape mid-move puts it back and keeps it open. Capture phase, so it beats the pane's own Escape.
    const key = (k: KeyboardEvent) => {
      if (k.key !== "Escape" || !going) return;
      k.preventDefault();
      k.stopPropagation();
      pop.style.left = ox + "px";
      pop.style.top = oy + "px";
      st.moved = wasMoved;
      place();
      stop();
      try {
        pop.releasePointerCapture(id);
      } catch {}
    };
    const stop = () => {
      pop.removeEventListener("pointermove", move);
      pop.removeEventListener("pointerup", end);
      pop.removeEventListener("pointercancel", end);
      pop.removeEventListener("lostpointercapture", end);
      document.removeEventListener("keydown", key, true);
      pop.classList.remove("is-moving");
    };
    // lost: the node left mid-press
    pop.addEventListener("pointermove", move);
    pop.addEventListener("pointerup", end);
    pop.addEventListener("pointercancel", end);
    pop.addEventListener("lostpointercapture", end);
    document.addEventListener("keydown", key, true);
  });
// Press-drag on a node: onDown on pointerdown (pointer captured), onMove per move, onEnd on
// up/cancel/lost capture or when the button releases off the node (buttons===0).
// A node taken out of the document mid-press (its pane closed by Escape, its panel destroyed) hears no more of it: the
// browser tells the document the capture was lost, and the release lands wherever the pointer is. So the press also
// listens there until it ends, or the gesture would never end: a scrub's guide stayed on the page, and the node,
// re-appended with its pane, took no further press.
// `hold` runs as the press lands, before onDown, and returns what puts the value back: Escape mid-drag calls that, then
// ends the press with no event, as Escape puts back a moved pane. Capture phase, so the pane doesn't close as well.
const AWAY = ["lostpointercapture", "pointerup", "pointercancel"];
function dragGesture(
  node: HTMLElement,
  {
    onDown,
    onMove,
    onEnd,
    hold,
    skip,
  }: {
    onDown: (e: PointerEvent) => void;
    onMove: (e: PointerEvent) => void;
    onEnd: () => void;
    hold: () => () => void;
    /** A press this returns true for is left to the node's own default, as a field being typed in keeps its caret. */
    skip?: (e: PointerEvent) => boolean;
  },
) {
  let activeId: number | null = null, // one captured pointer; a second finger can't fork the drag
    putBack = () => {};
  const stop = () => {
    activeId = null;
    for (const t of AWAY) document.removeEventListener(t, end, true);
    document.removeEventListener("keydown", key, true);
  };
  // A press the browser cancels (it took the touch for a scroll or a system gesture) puts the value back, as the
  // slider's does: the person didn't finish that drag.
  const end = (e: PointerEvent) => {
    if (activeId === null || e.pointerId !== activeId) return;
    stop();
    try {
      if (e.type === "pointercancel" && node.isConnected) putBack();
    } finally {
      onEnd();
    }
  };
  // only listening while a press is on
  const key = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    const id = activeId!,
      here = node.isConnected; // gone (destroyed mid-press): nothing to put back, and the Escape is someone else's
    stop();
    if (here) {
      e.preventDefault();
      e.stopPropagation();
    }
    try {
      if (here) putBack();
    } finally {
      onEnd(); // even when a listener the put-back fired throws: the drag's classes still go
      try {
        node.releasePointerCapture(id);
      } catch {}
    }
  };
  node.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || activeId !== null || skip?.(e)) return;
    activeId = e.pointerId;
    try {
      node.setPointerCapture(e.pointerId);
    } catch {}
    for (const t of AWAY) document.addEventListener(t, end, true);
    putBack = hold();
    document.addEventListener("keydown", key, true);
    onDown(e);
  });
  node.addEventListener("pointermove", (e) => {
    if (e.pointerId !== activeId) return;
    if (e.buttons === 0) return end(e);
    onMove(e);
  });
  node.addEventListener("pointerup", end);
  node.addEventListener("pointercancel", end);
  node.addEventListener("lostpointercapture", end); // capture lost mid-drag (popover unmounting) ends it too
}
// Press-drag flagging .is-grabbing on the surface for the gesture's run (the thumb-lift CSS keys off it).
const grabSurface = (surface: HTMLElement, set: (e: PointerEvent) => void, hold: () => () => void) =>
  dragGesture(surface, {
    onDown: (e) => {
      surface.classList.add("is-grabbing");
      set(e);
    },
    onMove: set,
    onEnd: () => surface.classList.remove("is-grabbing"),
    hold,
  });
// Pointer position inside a box as [x, y] fractions in 0–1.
const boxFrac = (e: MouseEvent, box: Element): [number, number] => {
  const r = box.getBoundingClientRect();
  return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)];
};
// An arrow key as a [dx, dy] step, ↑ positive as on screen; [0, 0] for any other key.
const arrowStep = (e: KeyboardEvent): [number, number] => [
  e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0,
  e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0,
];
// A 2D surface's readout rides on aria-description, which a screen reader speaks on focus and never again: the returned
// function says it once a run of keys stops.
const sayWhenKeysStop = (node: HTMLElement) => {
  let t = 0;
  return () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (node.isConnected) announce(node.getAttribute("aria-description") || "");
    }, 250);
  };
};
// Draw once laid out (and again when fonts land), then on resize and when a tab page reveals the control (twk-reflow;
// it built at 0×0 while hidden); `more` adds targets of the control's own. Released once the owner has left the DOM.
const redrawOn = (owner: Element, fn: () => void, more: Array<[EventTarget, string]> = []) => {
  onReady(fn);
  onLive(owner, [[window, "resize"], [window, "twk-reflow"], ...more], fn);
};
// The modal-trigger row (color, gradient, point…): a row button, label left, a preview cluster (`right`) the caller
// fills; with `chipCls`, the usual pair in it, the 18px chip of that class and the value readout after it.
const triggerRow = (cls: string, label: string, chipCls?: string) => {
  const root = el("div", cls);
  const trigger = btn("twk-trigger");
  trigger.setAttribute("aria-expanded", "false");
  const right = el("span", "twk-trigger-right");
  trigger.append(txt("span", "twk-trigger-label", label), right);
  root.append(trigger);
  let chip: HTMLSpanElement | undefined, valueEl: HTMLSpanElement | undefined;
  if (chipCls)
    right.append((chip = el("span", "twk-trigger-chip " + chipCls)), (valueEl = el("span", "twk-trigger-value")));
  return { root, trigger, right, chip, valueEl };
};

// The scrub's line: dotted, from where the press landed to the cursor, at the box's middle, with an arrowhead at the
// cursor pointing the drag's way. Portaled to <body> so it can run past the panel, in the panel's theme and scheme.
// Its two spans (line, arrow) are addressed by index.
interface LineEl extends HTMLDivElement {
  readonly children: HTMLCollectionOf<HTMLSpanElement>;
}
function makeScrubLine() {
  let g: LineEl | null = null,
    x0 = 0;
  return {
    show(anchor: Element, from: number) {
      g = el("div", "twk-grab-guide twk-portal") as LineEl;
      g.innerHTML = `<span class="twk-grab-line"></span><span class="twk-grab-arrow"></span>`;
      x0 = from;
      carrySkin(g, anchor); // the anchor panel's theme + scheme, like every portal
      portalTo(g, anchor);
    },
    // `box` is read on every move, for its middle: the panel can scroll under a drag.
    move(x: number, box: DOMRect) {
      if (!g) return;
      const y = box.top + box.height / 2;
      g.children[0].style.cssText = `left:${Math.min(x0, x)}px;top:${y}px;width:${Math.abs(x - x0)}px`;
      g.children[1].style.cssText = `left:${x}px;top:${y}px;transform:translate(-50%,-50%) scaleX(${x >= x0 ? 1 : -1})`;
    },
    hide() {
      if (g) {
        g.remove();
        g = null;
      }
    },
  };
}

// ── The labeled numeric field — ONE numeric engine: a sanitized step, min-anchored
// round-to-step, optional `soft`, a text input committing on change/Enter, and a scrub on the number's own box.
// Two chromes: the boxed field, and with `spec.row` the row that IS the Number control. ──
function numField(spec: NumSpec, onChange?: (v: number) => void): NumField {
  // A 0/negative/non-finite step breaks round-to-step (reachable via a point component's step).
  const step = Number.isFinite(+spec.step) && +spec.step > 0 ? +spec.step : 1;
  const bound = (b: unknown) => (b == null ? NaN : +b); // null → NaN → unbounded (a null max coerced to 0)
  let min = bound(spec.min),
    max = bound(spec.max);
  // an inverted pair would clamp every value to one end
  if (Number.isFinite(min) && Number.isFinite(max) && max < min) {
    notice("swap", [spec.label ?? "number", min, max]);
    [min, max] = [max, min];
  }
  const anchor = Number.isFinite(min) ? min : 0; // min-anchored, like the slider
  // on-grid ends, so fit(fit(x)) === fit(x)
  const [lo, hi] = gridEnds(
    Number.isFinite(min) ? min : -Infinity,
    Number.isFinite(max) ? max : Infinity,
    step,
    anchor,
  );
  // `exact` (a control whose value is this field's): the default stays as written, between steps too, as does a write
  // of that same value (a reset, a restore), until a key or the scrub moves it (shared.ts onGrid). Every other value
  // lands on the grid; `onto` puts even the default there, as a key, a scrub or a press on the point's pad does.
  const def = asWritten(+spec.value, anchor, step);
  const fit = (val: number, onto = !spec.exact) => {
    const w = asWritten(val, anchor, step),
      n = !onto && w === def ? w : roundToStep(val, anchor, step);
    return spec.soft ? n : clamp(n, lo, hi);
  };
  const shown = () => readNum(value, anchor, step);
  let value = fit(Number.isFinite(+spec.value) ? +spec.value : 0);
  const root = el("div", spec.row ? "twk-row" : "twk-field");
  const wrap = el("div", "twk-num-wrap");
  wrap.title = words()("dragToAdjust", "Drag to adjust");
  const inp = el("input", "twk-num");
  inp.type = "text";
  inp.inputMode = "decimal";
  inp.setAttribute("aria-label", spec.unit ? `${spec.label} (${spec.unit})` : spec.label);
  // A Number row's field is as wide as its text, so its box hugs the figures (CSS caps it; field-sizing does this
  // itself where a browser has it). Every path that writes the text calls it, and typing and Escape do too.
  const size = () => inp.style.setProperty("--ch", "" + (inp.value.length || 1));
  const show = () => {
    inp.value = shown();
    size();
  };
  show();
  inp.addEventListener("input", size);
  quietFocus(inp); // click-to-edit stays ringless; Tab rings
  wrap.append(inp);
  if (spec.unit) wrap.append(txt("span", "twk-num-unit", spec.unit));
  root.append(txt("span", spec.row ? "twk-row-label" : "twk-field-label", spec.label), wrap);
  // false: not a number (null, true, "" and [] aren't 0 or 1)
  const set = (val: number | string, fire = true) => {
    if (!numeric(val)) return false;
    value = fit(+val);
    show();
    if (fire && onChange) onChange(value);
  };
  // Typed text is read strictly as a whole number, as the slider's editor reads it (not parseFloat, which takes "1,000"
  // as 1 and "12abc" as 12); the field's unit may be typed along. NaN for anything else.
  const typed = () => Number(inp.value.replace(spec.unit || "", "").trim() || NaN);
  // Only a readable number that lands on a new value commits; otherwise the field shows the kept value again and fires
  // nothing.
  inp.addEventListener("change", () => {
    const n = typed();
    if (Number.isFinite(n) && fit(n) !== value) set(n);
    else show();
  });
  escapeReverts(inp, shown);
  inp.addEventListener("keydown", size); // after the revert's own listener, so an Escape's text is the one measured
  // ↑/↓ step off the half-typed value (a typed "4" then ↑ reads 5), the keyboard twin of the scrub.
  inp.addEventListener("keydown", (e) => {
    // Enter commits and keeps focus here: a blur would drop it to <body> (closing a pane it's in)
    if (e.key === "Enter") return inp.dispatchEvent(new Event("change"));
    const d = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = typed();
    const from = Number.isFinite(n) ? n : value,
      by = d * step * (e.shiftKey ? 10 : 1);
    set(stepToward(from, from + by, anchor, step));
  });
  // Drag-to-scrub on the number's own box, as DialKit has it: 1px ≈ one step (Shift ×10, Alt ×0.1), counted from the
  // press once it has moved 3px, and re-anchored on a modifier change so the value never jumps. A press that doesn't
  // move is a click, which opens the field for typing; while it's being typed in, a press is the text's own (caret,
  // selection). The box stays lit through the drag and a dotted line runs from the press to the cursor. Every end path
  // matters: however the drag ends, its class and its line go.
  // Typing, not focus, hands a press to the text: a pane that opens onto this field focuses it, as Tab does, and its
  // first press still scrubs. A click that didn't drag, or an edit, starts typing; leaving the field ends it.
  let typing = false;
  const typeIn = (on: boolean) => {
    typing = on;
    wrap.classList.toggle("is-typing", on);
  };
  inp.addEventListener("input", () => typeIn(true));
  inp.addEventListener("blur", () => typeIn(false));
  const editing = () => typing && inp.matches(":focus"); // not activeElement, which is a shadow root's host
  const keyK = (e: PointerEvent) => (e.shiftKey ? 10 : e.altKey ? 0.1 : 1);
  const line = makeScrubLine();
  let downX = 0,
    downV = 0,
    curK = 1,
    moved = false;
  // A press on the text would focus it and start a selection before it's known to be a drag; a click focuses it below.
  wrap.addEventListener("mousedown", (e) => {
    if (!editing()) e.preventDefault();
  });
  wrap.addEventListener("click", () => {
    if (moved || editing()) return;
    inp.focus();
    typeIn(true);
    inp.select();
  });
  dragGesture(wrap, {
    skip: editing,
    onDown: (e) => {
      e.preventDefault();
      downX = e.clientX;
      downV = value;
      curK = keyK(e);
      moved = false;
    },
    onMove: (e) => {
      if (!moved) {
        if (Math.abs(e.clientX - downX) < 3) return;
        moved = true;
        wrap.classList.add("is-dragging");
        line.show(wrap, downX); // where the press landed: a modifier's re-anchor below doesn't move it
      }
      const k = keyK(e);
      if (k !== curK) {
        curK = k;
        downX = e.clientX;
        downV = value;
      }
      set(fit(downV + (e.clientX - downX) * step * k, true));
      line.move(e.clientX, wrap.getBoundingClientRect());
    },
    onEnd: () => {
      wrap.classList.remove("is-dragging");
      line.hide();
    },
    // An owner keeping a finer value than this field shows (a color channel, a spring, a curve) puts back its own;
    // otherwise the field's value, and nothing when the scrub never moved it.
    hold:
      spec.hold ||
      (() => {
        const was = value;
        return () => {
          if (value !== was) set(was);
        };
      }),
  });
  return {
    el: root,
    set: (val: number | string) => set(val, false),
    get: () => value,
    grid: (v: number) => fit(v, true), // where the point's pad lands a press
    stepBy: (by: number) => set(stepToward(value, value + by, anchor, step), false), // the pad's keys, as the field's arrows
    text: shown,
    range: [lo, hi],
  };
}

// ── Number — numField in its row chrome. ──
// The coarsest power of ten a number sits on (0.5 → 0.1, 3.14159 → 0.00001, 1230 → 10), read at 12 significant digits
// so
// 0.1 + 0.2 counts as 0.3; Infinity for 0 or a non-number, which constrains nothing. A step no coarser keeps it
// exactly.
// Past eight significant digits a number was computed, not written (1/3, Math.PI): it steps at its fourth digit, as a
// slider rounds it, so an arrow moves it by 0.0001, not by 1e-12.
const decimalStep = (v: unknown) => {
  const n = Number(Math.abs(+(v as number)).toPrecision(12));
  if (!n || !Number.isFinite(n)) return Infinity;
  const d = stepPrecision(n),
    e = Math.floor(Math.log10(n));
  if (d) return Number(`1e${e + d + 1 > 8 ? e - 3 : -d}`);
  let k = 0;
  while (k < 15 && n % 10 ** (k + 1) === 0) k++;
  return 10 ** k;
};
// A number with no step takes 1, or finer when its default or min has decimals (0.5 steps by 0.5): decided here, in the
// lazy chunk, so the basic panel carries none of it.
registerControl("number", (meta: Meta, onChange?: OnChange) =>
  numField(
    { ...meta, step: meta.step ?? Math.min(1, decimalStep(meta.value), decimalStep(meta.min)), row: true, exact: true },
    onChange,
  ),
);

// ── Spring step response — shared by the spring and motion controls. The window runs to the
// settle, capped at 2.2 s. ──
// Motion's visualDuration + bounce, resolved as motion-dom's spring generator does (mass 1): a bounce maps to a damping
// ratio as SwiftUI's does, floored at 0.05 either way; the period is visualDuration × 1.2; and an overdamped (negative)
// bounce scales the frequency by a Newton solve so it arrives when the critically damped spring would. Copied value for
// value, so what's tuned here plays the same in Motion.
const CRIT = (2 * Math.PI) / 1.2;
// The visualDuration (s) the spring editor shows and resolves: down to 10 ms, up to the 10 s a spring's linear() runs.
const SPRING_DUR = [0.01, 10] as const;
const bounceRatio = (b: number) => (b < 0 ? 1 / Math.max(1 + b, 0.05) : Math.max(1 - b, 0.05));
const overdampedScale = (z: number) => {
  if (!(z > 1)) return 1;
  const r = Math.sqrt(z * z - 1),
    slow = z - r,
    fast = z + r,
    target = 2 * r * Math.exp(-CRIT) * (1 + CRIT);
  let x = CRIT;
  for (let i = 1; i < 12; i++)
    x -=
      (fast * Math.exp(-slow * x) - slow * Math.exp(-fast * x) - target) / (Math.exp(-fast * x) - Math.exp(-slow * x));
  return x / CRIT;
};
const springFromTime = (visualDuration: number, bounce: number) => {
  const z = bounceRatio(bounce),
    root = (CRIT / visualDuration) * overdampedScale(z),
    k = root * root;
  return { stiffness: k, damping: 2 * z * Math.sqrt(k), mass: 1 };
};
// Its inverse, for physics keys handed to a time-mode editor: the visualDuration + bounce Motion would resolve to them.
const timeFromSpring = (k: number, d: number, m: number) => {
  const z = d / (2 * Math.sqrt(k * m));
  return { visualDuration: (CRIT * overdampedScale(z)) / Math.sqrt(k / m), bounce: z > 1 ? 1 / z - 1 : 1 - z };
};
// How fast the slowest mode dies out: ζω₀, or an overdamped spring's slow root (ζω₀ is its fast one, so the preview
// window shrank to milliseconds and drew a near-flat line).
const decayRate = (w0: number, z: number) => (z > 1 ? w0 * (z - Math.sqrt(z * z - 1)) : z * w0);
const springSpan = (k: number, d: number, m: number) =>
  Math.min(2.2, 9 / Math.max(decayRate(Math.sqrt(k / m), d / (2 * Math.sqrt(k * m))), 0.5));
// Closed-form step response of a damped harmonic oscillator (under/critical/over): position at time t.
const springAt = (k: number, d: number, m: number) => {
  const w0 = Math.sqrt(k / m),
    z = d / (2 * Math.sqrt(k * m));
  if (z < 1 - 1e-4) {
    const wd = w0 * Math.sqrt(1 - z * z);
    return (t: number) => 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
  }
  if (z <= 1 + 1e-4) return (t: number) => 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const s = Math.sqrt(z * z - 1),
    a = w0 * (z + s),
    b = w0 * (z - s);
  return (t: number) => 1 - (a * Math.exp(-b * t) - b * Math.exp(-a * t)) / (a - b);
};
// N samples over the span, for drawing.
function springCurve(k: number, d: number, m: number, N: number) {
  const x = springAt(k, d, m),
    T = springSpan(k, d, m),
    out: number[] = [];
  for (let i = 0; i < N; i++) out.push(x((i / (N - 1)) * T));
  return out;
}
// The run as a CSS transition: how long, and a linear() easing. It lasts until within e⁻⁷ of rest, by the slowest mode
// (an overdamped spring's slow root, not ζω₀), capped at 10 s, where the last stop is 1 so it ends at rest. There are
// at least 24 stops a wobble plus one on every peak and trough, each at its own percentage, so the overshoots land
// where they are: stops spaced by duration alone give a bouncy spring three a wobble and miss its peaks by a third.
const springRun = (k: number, d: number, m: number) => {
  const w0 = Math.sqrt(k / m),
    z = d / (2 * Math.sqrt(k * m)),
    x = springAt(k, d, m);
  const span = Math.min(7 / Math.max(decayRate(w0, z), 1e-3), 10);
  const wd = z < 1 ? w0 * Math.sqrt(1 - z * z) : 0,
    n = Math.min(Math.max(48, Math.ceil(wd ? (24 * span * wd) / (2 * Math.PI) : span * 40)), 800);
  const ts = Array.from({ length: n }, (_, i) => (i / (n - 1)) * span);
  // every extremum of the underdamped response
  if (wd) for (let t = Math.PI / wd; t < span; t += Math.PI / wd) ts.push(t);
  ts.sort((a, b) => a - b);
  const stops = ts
    .filter((t, i) => i === 0 || t - ts[i - 1] > 1e-6)
    .map((t, i, a) => `${i === a.length - 1 ? 1 : +x(t).toFixed(3)} ${+((t / span) * 100).toFixed(2)}%`);
  return { duration: Math.round(span * 1000), easing: `linear(${stops.join(", ")})` };
};

// The name a typo is a single edit from (a letter added, dropped or changed), or that another library or an older
// tweakit calls it by. It and the notices below are lazy, as only a mistake needs them. The unknownType notice: a schema
// or markup `type` no control answers to. Its list leaves out the color module's picker body, registered as a control
// but not a type to write.
const SYNONYMS: Record<string, string> = Object.assign(Object.create(null), {
  bezier: "cubicbezier",
  "cubic-bezier": "cubicbezier",
  easing: "motion",
  gradient: "color",
  toggle: "checkbox",
  switch: "checkbox",
  bool: "checkbox",
  boolean: "checkbox",
  dropdown: "list",
  select: "list",
  string: "text",
  textarea: "text",
  range: "slider",
  fps: "fpsgraph",
});
const nearest = (s: string, names: string[]) => {
  const a = s.toLowerCase(); // case-blind, so "textmuted" finds "textMuted"
  if (names.includes(SYNONYMS[a])) return SYNONYMS[a];
  return names.find((n) => {
    const k = n.toLowerCase();
    let i = 0;
    while (i < a.length && a[i] === k[i]) i++;
    return [
      [1, 1],
      [0, 1],
      [1, 0],
    ].some(([x, y]) => a.slice(i + x) === k.slice(i + y));
  });
};
const THEN: Record<string, string> = {
  control: "is skipped, as an object with value, options or action is read as a control",
  folder: "builds a folder",
  markup: "is skipped",
};
// The hint tip (feedback.ts's markers call it through notice()): one shared bubble, portaled where its panel's portals
// go (<body>, or a shadow panel's portal root) so it clears the panel's overflow clip.
let hintTip: HTMLDivElement | null = null,
  hintTimer = 0,
  hintAnchor: Element | null = null;
// bound only while open; WCAG 1.4.13 (dismissable)
const onHintKey = (e: KeyboardEvent) => {
  if (e.key === "Escape") {
    e.preventDefault(); // nor a host <dialog>
    e.stopPropagation();
    hideHintNow();
  }
};
const hideHintNow = (owner?: Element) => {
  if (owner && hintAnchor && !owner.contains(hintAnchor)) return;
  clearTimeout(hintTimer);
  document.removeEventListener("keydown", onHintKey);
  if (hintTip) hintTip.classList.remove("is-open");
};
function showHint(anchor: Element, text: string) {
  if (!hintTip) {
    hintTip = el("div", "twk-tip twk-portal");
    hintTip.setAttribute("role", "tooltip");
  }
  // each show: the last hint may have been another root's, or a host replaced <body>'s content
  portalTo(hintTip, anchor);
  clearTimeout(hintTimer);
  hintTip.textContent = text;
  carrySkin(hintTip, anchor); // resolved at show time: setTheme may have run since build
  const wasOpen = hintTip.classList.contains("is-open");
  hintTip.style.visibility = "hidden";
  hintTip.classList.add("is-open");
  placeBelow(anchor, hintTip, { align: "center", prefer: "above", gap: 8 });
  hintTip.style.visibility = "";
  document.addEventListener("keydown", onHintKey);
  hintAnchor = anchor;
  // Unmount watchdog: a host removing the panel mid-hover would strand the open tip. One rAF per frame while open.
  if (!wasOpen)
    requestAnimationFrame(function watch() {
      if (!hintTip.classList.contains("is-open")) return;
      if (!hintAnchor.isConnected) return hideHintNow();
      requestAnimationFrame(watch);
    });
}
// a short grace, so crossing marker → tip doesn't flicker
function hideHint() {
  if (hintTip) {
    clearTimeout(hintTimer);
    hintTimer = setTimeout(hideHintNow, 80);
  }
}
const warned = new Set<string>(); // the refused writes and refused saves already said
// A message the first time its tag comes up, nothing after.
const once = (tag: string, msg: string) => (warned.has(tag) ? undefined : (warned.add(tag), msg));
// ── panel.randomize() — a value for each control with a range or a choice to draw from: a slider, number,
// interval or point in its range, a checkbox, a list, segmented or radio grid among its options, a color in the
// notation and at the alpha it's written in. What has neither is left alone (text, an image, a color showing a gradient, a shadow, a
// curve, a number with no bounds), as is a row that's disabled or hidden by its condition. `write` takes them all at once. ──
const between = ([lo, hi]: number[]) => lo + Math.random() * (hi - lo);
const bounded = (r: unknown): r is [number, number] => Array.isArray(r) && r.every(Number.isFinite);
const DRAW: Record<string, (e: Entry) => unknown> = {
  slider: (e) => (bounded(e.range) ? between(e.range) : undefined),
  interval: (e) => (bounded(e.range) ? [between(e.range), between(e.range)].sort((a, b) => a - b) : undefined),
  checkbox: () => Math.random() < 0.5,
  list: (e) => optValue((e.m.options || [])[Math.floor(Math.random() * (e.m.options || []).length)]), // none: undefined
  // the control's own draw: it holds the notation, and the alpha, the color is written in
  color: (e) => e.draw?.(),
  point: (e) => {
    const all = Object.entries(e.range as Record<string, number[]>);
    return all.every(([, r]) => bounded(r)) ? Object.fromEntries(all.map(([k, r]) => [k, between(r)])) : undefined;
  },
};
DRAW.number = DRAW.slider;
DRAW.segmented = DRAW.radiogrid = DRAW.list;
function random(entries: Entry[], write: (values: Record<string, unknown>) => void) {
  const out: Record<string, unknown> = {};
  for (const e of entries) {
    // _hid: the panel's own mark on a row its condition hides, there while the row is still folding shut
    let skip = !!e.el.closest(".is-disabled, .twk-cond-hidden");
    for (let n: (HTMLElement & { _hid?: boolean }) | null = e.el; n && !skip; n = n.parentElement) skip = !!n._hid;
    const v = skip ? undefined : DRAW[e.m.type]?.(e);
    if (v !== undefined) out[e.id] = v;
  }
  write(out);
}

// The words for the core's notices (shared.ts notice()): what went wrong and the way out, downloaded only when one
// fires. One that returns nothing has been said before.
const NOTICES: Record<string, (...a: any[]) => string | undefined> = {
  unknownType: (where: string, type: string, known: string[], then: "control" | "folder" | "markup") => {
    const names = [...new Set(known)].filter((t) => t !== "folder" && t !== "colorpicker").sort(),
      near = nearest(type, names);
    return `${where}: "${type}" isn’t a control type${near ? ` — did you mean "${near}"?` : "."} It ${THEN[then]}. Types: ${names.join(", ")}`;
  },
  gradientText: (label: string) =>
    `"${label}": its value isn’t a CSS gradient this control reads; it opens on the default`,
  clamp: (key, v, min, max, type) =>
    `set("${key}", ${JSON.stringify(v)}) clamped to ${min > -Infinity ? min : "−∞"}–${max < Infinity ? max : "∞"}; widen min/max${type === "slider" || type === "number" ? ", or set soft: true to allow it" : ""}`,
  sharedKey: (k) =>
    `persist: another live panel already saves under "${k}", so each overwrites the other’s values; give one its own persist key`,
  // once per key and type: a host writing the same bad value every frame would flood the console
  refused: (key, v, type) =>
    once(
      `r ${key} ${type}`,
      `set("${key}", ${typeof v === "number" ? v : JSON.stringify(v)}) ignored — not a value a ${type} takes; it keeps its own`,
    ),
  newer: (k) =>
    once(
      `n ${k}`,
      `persist: "${k}" holds data a newer tweakit saved; this version reads none of it and won’t save over it`,
    ),
  unsaved: (k) =>
    once(`s ${k}`, `persist: storage refused to save "${k}" (full, off or denied); its values aren’t saved`),
  pointValue: (key, comps) => `"${key}": a point value that isn’t a number starts at 0 (${comps})`,
  swap: (label, min, max) => `"${label}": min ${min} is above max ${max}, so they were swapped`,
  theme: (key) =>
    `theme: "${key}" isn’t a --twk-* token (${key.startsWith("--tw-") ? `renamed "--twk-${key.slice(5)}" in 0.7` : '"--twk-accent", say'}) — skipped`,
  ambiguousPath: (key, n) =>
    `set("${key}") is ambiguous — ${n} controls read as that path (a key holding "." beside a folder); rename one`,
  noPath: (key) => `set("${key}") — no control at that path`,
  presetKey: (nm, key) => `presets: "${nm}" names "${key}", which no control has — skipped`,
  noneAt: (fn, key) => `${fn}("${key}") — no control, folder or tab page at that path; nothing changed`,
  noFolder: (key, opt) =>
    opt
      ? `collapsed: "${key}" names no folder, so nothing starts folded there`
      : `collapse("${key}") — no folder at that path; nothing changed`,
  noValue: (key, type) => `set("${key}") ignored — a ${type} holds no value to set`,
  ambiguousKey: (key, n, eg) =>
    `set("${key}") is ambiguous — ${n} controls share that key; use a dotted path (e.g. "${eg}")`,
  springDur: (key, v, shown) =>
    `"${key}": a spring visualDuration of ${v} s is past the editor’s 0.01–10 s, so it uses ${shown} s`,
  springKept: (key, k, d, m) =>
    `"${key}": a spring of stiffness ${k}, damping ${d}, mass ${m} is past what the editor draws (0.01–10 s, bounce ±95%); the value keeps it as written, the editor shows the nearest`,
  noControl: (key, group) =>
    group
      ? `set("${key}") ignored — it’s a folder/tabs group; set its children instead`
      : `set("${key}") ignored — no control has that key`,
};
// What else comes through the notices' door, so the core carries none of it: the hint tip and panel.randomize().
const WORK: Record<string, (...a: any[]) => void> = { tip: showHint, tipOff: hideHint, tipNow: hideHintNow, random };
const notice = (kind: string, args: unknown[]) => {
  if (WORK[kind]) return WORK[kind](...args);
  const msg = NOTICES[kind]?.(...args);
  if (msg) console.warn(`[tweaks] ${msg}`);
};
sayNow(notice);

// The easing curves, through here so they share this chunk: the bezier, motion and color controls all read them, and a
// module only lazy controls reach would otherwise become a chunk of its own (test/chunks.test.mjs holds it to three).
export { KEYWORDS, parseEasing, easingSamples } from "./easing.js";
export type { Bez } from "./easing.js";
export {
  escapeReverts,
  iconBtn,
  softSlider,
  dragPane,
  notice,
  decimalStep,
  numField,
  dragGesture,
  svgEl,
  cssVar,
  accentColor,
  grabSurface,
  boxFrac,
  redrawOn,
  triggerRow,
  springCurve,
  springRun,
  springFromTime,
  timeFromSpring,
  arrowStep,
  sayWhenKeysStop,
  SPRING_DUR,
};
