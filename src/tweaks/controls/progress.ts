// ── Progress — a playhead from 0 to 1: a slider to scrub it, and one button that plays it over `duration` ms,
// pauses it, or at the end plays it again. `loop` wraps a play round. Lazy. ──
import { el, icon, getControl, registerControl, words } from "../shared.js";
import { iconBtn } from "../heavy.js";
import type { OnChange } from "../shared.js";
import type { Meta } from "../schema.js";
import type { Control } from "../types.js";

// On the kit's 16px grid (icons.ts). Pause is two outlined bars, so it can't be read as the number field's grip.
const ICON_PLAY = icon(
  '<path d="M13.12 6.33 7.1 2.37C5.77 1.5 4 2.45 4 4.04v7.92c0 1.59 1.77 2.54 3.1 1.67l6.02-3.96c1.21-.79 1.21-2.55 0-3.34z"/>',
);
const ICON_PAUSE = icon(
  '<path d="M3.33 4a1.33 1.33 0 0 1 2.67 0v8a1.33 1.33 0 0 1-2.67 0zM10 4a1.33 1.33 0 0 1 2.67 0v8a1.33 1.33 0 0 1-2.67 0z"/>',
);
// Shown at the end, where a press starts over: a turn back round a small solid play mark.
const ICON_REPLAY = icon(
  '<path d="M2.9 5.51A5.67 5.67 0 1 1 2.49 9.33M2.33 3.33V6H5"/><path fill="currentColor" stroke="none" d="M7.45 9.78c-.33.23-.78 0-.78-.41V6.63c0-.41.45-.64.78-.41l1.96 1.37c.29.2.29.62 0 .82z"/>',
);

function createProgress(meta: Meta, onChange: OnChange): Control {
  const tr = words();
  const ms = +meta.duration! > 0 && Number.isFinite(+meta.duration!) ? +meta.duration! : 1000;
  const loop = !!meta.loop;
  let raf = 0,
    prev = 0, // the last frame's time, 0 before a play's first
    at: number; // the playhead, as the panel last heard it
  // A play ends on `v`: where a hand put the playhead, or the step a pause found it on.
  const land = (v: number) => {
    halt();
    at = v;
    showState();
    onChange(at);
  };
  // The scrubber is a slider. A change it reports is a hand on it (a drag, a key, a typed value), which ends the play.
  const bar = getControl("slider")!({ ...meta, min: 0, max: 1, step: 0.01 }, (v) => land(v as number));
  const root = el("div", "twk-progress");
  at = bar.get() as number;

  // the gradient tool's button, at the row's height; showState() gives it its icon and name
  const playBtn = iconBtn("twk-progress-btn twk-gradient-tool", "", "", () => (raf ? pause() : play()));
  let shown = "";
  const showState = () => {
    const name = raf ? tr("pause", "Pause") : tr("play", "Play"),
      svg = raf ? ICON_PAUSE : at >= 1 ? ICON_REPLAY : ICON_PLAY;
    if (svg == shown) return; // a scrub calls this on every move: the button is redrawn when its state changes
    playBtn.innerHTML = shown = svg;
    playBtn.title = name;
    playBtn.setAttribute("aria-label", name);
  };
  const halt = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  // A play runs between steps; a stop lands on one, where the readout already is.
  const pause = () => {
    if (raf) land(bar.get() as number);
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    // Off the page, disabled or hidden by its condition, it waits where it is. A frame after a stall or a hidden tab
    // counts as one long frame, not a jump.
    if (!root.isConnected || root.closest(".is-disabled, .twk-cond-hidden")) return (halt(), showState());
    let v = at + (prev ? Math.min(now - prev, 100) : 0) / ms;
    prev = now;
    if (v >= 1 && loop) v %= 1;
    bar.set(Math.min(v, 1));
    if (v >= 1) {
      v = 1; // the end is the play's last frame: reaching it is no more an edit than passing through was
      halt();
    }
    onChange((at = v), true); // a frame, not an edit
    showState();
  };
  const play = () => {
    if (at >= 1) bar.set((at = 0)); // from the end, it starts over
    prev = 0;
    raf = requestAnimationFrame(frame);
    showState();
  };
  showState();
  // A press on the track or its readout, before it moves anything: captured, as the slider's own press moves the value
  // on the way down, and a panel stops a readout's press where it lands.
  bar.el.addEventListener("pointerdown", pause, true);
  root.append(bar.el, playBtn);

  return {
    el: root,
    // A write moves the playhead and leaves a play running from there.
    set: (v: unknown) => {
      // its own value written back stays put: a play's frame is off the scrubber's grid, which bar.set rounds onto
      if (v === at) return;
      if (bar.set(v) === false) return false;
      at = bar.get() as number;
      showState();
    },
    get: () => at,
    destroy: halt,
    live: () => !!raf,
    range: bar.range,
    resetOn: bar.resetOn,
  };
}

registerControl("progress", createProgress);
