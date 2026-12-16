/* A gradient's easing in the color control: the menu beside the mode, the value it writes, what set() and reset do
 * with it, and the guarantee that the bar draws the stops the value holds. Runs against the built single-file bundle
 * under jsdom. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle } from "./_helpers.mjs";
import { bundle } from "./_bundle.mjs";

const { tweaks } = await loadSingle();
const { parseGradient: read } = await bundle("src/tweaks/gradient-css.ts");
const RAMP = "linear-gradient(90deg, #ff0000, #0000ff)";
// jsdom's CSS parser doesn't know color-mix(), so an eased ramp assigned to style.background
// reads back as "" there (a browser takes it). Capture the assignment itself instead: the
// bar's painter writes `grad.style.background = css`, so an own-property accessor on that
// style object sees exactly the string the editor drew with.
const barCss = (p) => {
  const style = p.el.querySelector(".twk-gradient-grad").style;
  if (!Object.getOwnPropertyDescriptor(style, "background")) {
    let last = style.background;
    Object.defineProperty(style, "background", {
      configurable: true,
      get: () => last,
      set: (v) => {
        last = v;
      },
    });
    // repaint through the accessor
    p.el.querySelector(".twk-gradient-ease").dispatchEvent(new Event("change", { bubbles: true }));
  }
  return String(style.background);
};
const easeSel = (p) => p.el.querySelector(".twk-gradient-ease");
const pick = (sel, v) => {
  sel.value = v;
  sel.dispatchEvent(new Event("change", { bubbles: true }));
};

// the value's stop list: what follows its direction
const list = (css) => css.slice(css.indexOf(", ") + 2);

test("a gradient blends straight by default, and its bar is the value's stops, left to right, verbatim", () => {
  const p = tweaks("G", { g: RAMP });
  assert.equal(read(p.params.g).easing, "linear");
  assert.equal(barCss(p), "linear-gradient(in srgb to right, #ff0000 0%, #0000ff 100%)");
  assert.equal(list(barCss(p)), list(p.params.g));
});

test("the easing menu sits beside the mode select, lists the CSS keywords, and a pick re-emits + repaints", () => {
  const p = tweaks("G", { g: RAMP });
  const sel = easeSel(p);
  assert.ok(sel && sel.tagName === "SELECT");
  assert.equal(
    sel.previousElementSibling.className,
    "twk-color-mode",
    "right after the mode select, in the picker's mode row",
  );
  assert.deepEqual(
    [...sel.options].map((o) => o.value),
    ["linear", "ease", "ease-in", "ease-out", "ease-in-out"],
  );
  let emitted = 0;
  p.on(() => emitted++);
  pick(sel, "ease-in-out");
  assert.equal(emitted, 1);
  assert.equal(read(p.params.g).easing, "ease-in-out", "the value reads back as the easing picked");
  assert.equal(read(p.params.g).stops.length, 2, "and as the two stops placed");
  assert.equal(list(barCss(p)), list(p.params.g), "the bar draws the eased ramp the host gets");
  assert.equal((p.params.g.match(/color-mix\(/g) || []).length, 14);
  assert.ok(p.params.g.includes("color-mix(in srgb, #ff0000, #0000ff"), "samples mix in the value's blend space");
});

test("a value carrying an easing opens on it, and stays the value it was", () => {
  const made = tweaks("Made", { g: RAMP });
  pick(easeSel(made), "ease-out");
  const eased = made.params.g;
  const p = tweaks("G", { a: eased, b: RAMP });
  assert.equal(p.params.a, eased);
  const [a, b] = p.el.querySelectorAll(".twk-gradient-ease");
  assert.equal(a.value, "ease-out");
  assert.equal(b.value, "linear");
  assert.equal(p.el.querySelectorAll(".twk-color")[0].querySelectorAll(".twk-gradient-stop").length, 2);
  assert.deepEqual(p.changes(), {}, "nothing has changed by being read");
});

test("set() takes the easing a gradient carries; reset returns to the opened form", () => {
  const p = tweaks("G", { g: RAMP });
  const opened = p.params.g;
  pick(easeSel(p), "ease-in");
  const eased = p.params.g;
  p.set("g", "linear-gradient(90deg, lime, blue)");
  assert.equal(easeSel(p).value, "linear", "a gradient read from text is the whole gradient: its easing too");
  p.set("g", eased);
  assert.equal(p.params.g, eased);
  assert.equal(easeSel(p).value, "ease-in");
  p.reset();
  assert.equal(p.params.g, opened, "reset restores the form the control opened on");
  assert.equal(easeSel(p).value, "linear");
});

test("a stop added to an eased ramp samples the eased color, so it lands on the ramp the bar draws", () => {
  // Black → white, ease-in-out: at 25% the eased ramp is well below the straight blend's 25% gray.
  const lin = tweaks("G", { g: "linear-gradient(90deg, #000000, #ffffff)" });
  const eas = tweaks("G", { g: "linear-gradient(90deg, #000000, #ffffff)" });
  pick(easeSel(eas), "ease-in-out");
  const L = (p) => +/oklch\(([\d.]+)/.exec(read(p.params.g).stops[1].color)[1];
  for (const p of [lin, eas]) {
    const first = p.el.querySelector(".twk-gradient-stop");
    first.focus(); // select the first stop
    const bar = p.el.querySelector(".twk-gradient-bar");
    bar.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, bottom: 28, right: 100, height: 28 });
    p.el.querySelector(".twk-gradient-rail").getBoundingClientRect = bar.getBoundingClientRect;
    bar.dispatchEvent(new window.MouseEvent("dblclick", { bubbles: true, clientX: 25, clientY: 14 }));
    assert.equal(read(p.params.g).stops.length, 3);
    assert.ok(Math.abs(read(p.params.g).stops[1].pos - 0.25) < 1e-6);
  }
  assert.ok(L(eas) < L(lin) - 0.08, `eased insert ${L(eas)} should be darker than linear ${L(lin)}`);
});
