/* A stop inserted on the gradient bar takes the color the bar draws there: the bracketing stops mixed as CSS mixes a
 * gradient's, in the space the gradient blends through, alpha premultiplied, hue the shorter way round. So red to blue
 * in RGB passes purple (not OKLCH's violet), and red to transparent fades red (not toward black). */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle } from "./_helpers.mjs";
import { bundle } from "./_bundle.mjs";

const { tweaks } = await loadSingle();
const { parseGradient } = await bundle("src/tweaks/gradient-css.ts");

// sRGB (0–1, gamma-encoded) to OKLCH, by the published OKLab matrices.
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toOklch = (r, g, b) => {
  [r, g, b] = [r, g, b].map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
};
const read = (c) => {
  const m = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/.exec(c);
  assert.ok(m, `an oklch() stop: ${c}`);
  return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
};
// Insert midway between the two stops, by double-clicking the bar's middle.
const insertMid = (space, from, to) => {
  const p = tweaks("GI", { g: `linear-gradient(in ${space} 90deg, ${from}, ${to})` });
  document.body.append(p.el);
  const bar = p.el.querySelector(".twk-gradient-bar");
  bar.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, bottom: 28, right: 100, height: 28 });
  p.el.querySelector(".twk-gradient-rail").getBoundingClientRect = bar.getBoundingClientRect;
  bar.dispatchEvent(new window.MouseEvent("dblclick", { bubbles: true, clientX: 50, clientY: 14 }));
  const stops = parseGradient(p.params.g).stops;
  p.destroy();
  assert.equal(stops.length, 3);
  return read(stops[1].color);
};
const near = (got, want, eps, what) =>
  got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < eps[i], `${what}: [${got}] vs [${want}]`));

const RB = ["#ff0000", "#0000ff"];

test("red to blue blending in sRGB: the new stop is the sRGB midpoint, purple", () => {
  const got = insertMid("srgb", ...RB);
  near(got.slice(0, 3), toOklch(0.5, 0, 0.5), [2e-3, 2e-3, 0.2], "rgb(50% 0 50%)");
});

test("red to blue blending in OKLCH still mixes there, the shorter way round the hue", () => {
  const [r, b] = [toOklch(1, 0, 0), toOklch(0, 0, 1)];
  const got = insertMid("oklch", ...RB);
  let dh = b[2] - r[2];
  if (dh > 180) dh -= 360;
  near(
    got.slice(0, 3),
    [(r[0] + b[0]) / 2, (r[1] + b[1]) / 2, (r[2] + dh / 2 + 360) % 360],
    [2e-3, 2e-3, 0.2],
    "midpoint",
  );
});

test("red to transparent: premultiplied, the new stop is red at half alpha, not a darker red", () => {
  const red = toOklch(1, 0, 0);
  const got = insertMid("oklch", "#ff0000", "#00000000");
  near(got, [red[0], red[1], red[2], 0.5], [2e-3, 2e-3, 0.2, 1e-3], "half-clear red");
});

test("white to red in HSL keeps red's hue, as a gray stop has none of its own", () => {
  const got = insertMid("hsl", "#ffffff", "#ff0000");
  // hsl(0 50% 75%) is rgb(87.5% 62.5% 62.5%)
  near(got.slice(0, 3), toOklch(0.875, 0.625, 0.625), [2e-3, 2e-3, 0.3], "pink");
});

// Where the new stop goes among stops that share its place. It takes the color of the first pair that holds the place,
// so it belongs between those two: put after every stop there, as it once was, it carried the near side's color to the
// far side of a hard edge, and what had been a flat color became a blend.
const insertAt = (css, x) => {
  const p = tweaks("GI", { g: css });
  document.body.append(p.el);
  const bar = p.el.querySelector(".twk-gradient-bar");
  bar.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, bottom: 28, right: 100, height: 28 });
  p.el.querySelector(".twk-gradient-rail").getBoundingClientRect = bar.getBoundingClientRect;
  bar.dispatchEvent(new window.MouseEvent("dblclick", { bubbles: true, clientX: x, clientY: 14 }));
  const stops = parseGradient(p.params.g).stops;
  // the handles, in the order the bar holds them, and the one the insert selected
  const handles = [...p.el.querySelectorAll(".twk-gradient-stop")].map((h) => h.style.getPropertyValue("--stop"));
  const selected = [...p.el.querySelectorAll(".twk-gradient-stop")].findIndex((h) => h.dataset.sel === "true");
  p.destroy();
  return { stops, handles, selected };
};
const RED = toOklch(1, 0, 0);

test("a stop added on a hard edge lands on its near side, where its color is the ramp's own", () => {
  // red up to the middle, blue from it
  const { stops, handles, selected } = insertAt("linear-gradient(in srgb 90deg, #ff0000 0% 50%, #0000ff 50% 100%)", 50);
  assert.deepEqual(
    stops.map((s) => s.pos),
    [0, 0.5, 0.5, 0.5, 1],
  );
  near(read(stops[1].color).slice(0, 3), RED, [2e-3, 2e-3, 0.2], "the new stop is the near side's red");
  assert.deepEqual(
    stops.filter((_, i) => i !== 1).map((s) => s.color),
    ["#ff0000", "#ff0000", "#0000ff", "#0000ff"],
    "between the two reds it was mixed from, so the blue half is still one blue",
  );
  assert.deepEqual(
    handles,
    stops.map((s) => s.color),
    "and its handle sits there too",
  );
  assert.equal(selected, 1, "the new stop is the selected one");
});

test("among three stops at one place the new one follows the first, and past an end it goes outside the last", () => {
  const { stops } = insertAt(
    "linear-gradient(in srgb 90deg, #ff0000 0%, #ff0000 50%, #00ff00 50%, #0000ff 50%, #0000ff 100%)",
    50,
  );
  assert.equal(stops.length, 6);
  near(read(stops[1].color).slice(0, 3), RED, [2e-3, 2e-3, 0.2], "red, before the red at the edge");
  assert.deepEqual(
    stops.slice(2).map((s) => s.color),
    ["#ff0000", "#00ff00", "#0000ff", "#0000ff"],
    "the edge's own order is as it was",
  );
  // no pair holds a place outside the outermost stops: the new stop is the outermost then, in that stop's color
  const css = "linear-gradient(in srgb 90deg, #ff0000 20%, #0000ff 80%)";
  const before = insertAt(css, 5).stops;
  assert.deepEqual(
    before.map((s) => s.pos),
    [0.05, 0.2, 0.8],
  );
  near(read(before[0].color).slice(0, 3), RED, [2e-3, 2e-3, 0.2], "red before the first");
  const after = insertAt(css, 95).stops;
  assert.deepEqual(
    after.map((s) => s.pos),
    [0.2, 0.8, 0.95],
  );
  near(read(after[2].color).slice(0, 3), toOklch(0, 0, 1), [2e-3, 2e-3, 0.2], "blue after the last");
});
