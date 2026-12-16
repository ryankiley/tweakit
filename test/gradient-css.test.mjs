/* A gradient as CSS: the easing curves and the stop list gradientCss() writes, and the same text read back. Pure
 * string + number work, bundled straight from src/ (no dist). The reference
 * numbers are Larsen's published ease-in-out samples (larsenwork.com/easing-gradients),
 * which the parametric read of cubic-bezier(.42, 0, .58, 1) must reproduce. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs"; // a stop's color is checked as the picker checks it, which looks for a canvas
import { bundle } from "./_bundle.mjs";
import { close } from "./_helpers.mjs";

const { parseEasing, easingSamples } = await bundle("src/tweaks/easing.ts");
const { gradientCss, parseGradient } = await bundle("src/tweaks/gradient-css.ts");
// the editor's own, beside the parser it reads
const { easingAt } = await bundle("src/tweaks/controls/gradient.ts");

const LARSEN = [
  [0, 0],
  [0.081, 0.013],
  [0.155, 0.049],
  [0.225, 0.104],
  [0.29, 0.175],
  [0.353, 0.259],
  [0.412, 0.352],
  [0.471, 0.45],
  [0.529, 0.55],
  [0.588, 0.648],
  [0.647, 0.741],
  [0.71, 0.825],
  [0.775, 0.896],
  [0.845, 0.951],
  [0.919, 0.987],
  [1, 1],
];
// a gradient as the editor holds it: red to blue, left to right, blending in OKLCH
const G = (over) => ({
  kind: "linear",
  stops: [
    { color: "red", pos: 0 },
    { color: "blue", pos: 1 },
  ],
  interpolation: "oklch",
  easing: "linear",
  angle: 90,
  center: { x: 50, y: 50 },
  ...over,
});
// the stop list alone, split on its top-level commas
const stops = (css) => css.slice(css.indexOf(", ") + 2, -1).split(/, (?![^(]*\))/);

test("ease-in-out sampled parametrically reproduces Larsen's 16 published stops", () => {
  const s = easingSamples(parseEasing("ease-in-out"));
  assert.equal(s.length, 16);
  s.forEach(([x, y], i) =>
    assert.ok(close(x, LARSEN[i][0]) && close(y, LARSEN[i][1]), `sample ${i}: ${x},${y} vs ${LARSEN[i]}`),
  );
});

test("parseEasing: keywords, cubic-bezier() with x clamped, and garbage → linear (null)", () => {
  assert.deepEqual(parseEasing("ease-in-out"), [0.42, 0, 0.58, 1]);
  assert.deepEqual(parseEasing(" Ease-In "), [0.42, 0, 1, 1]); // case + whitespace tolerant, like CSS
  assert.deepEqual(parseEasing("cubic-bezier(1.5, -0.3, -2, 1.4)"), [1, -0.3, 0, 1.4]); // x into [0,1], y may overshoot
  for (const bad of [
    "linear",
    "",
    "constructor",
    "__proto__",
    "cubic-bezier(1,2,3)",
    "cubic-bezier(a,b,c,d)",
    "cubic-bezier(1,,2,3)",
    "cubic-bezier(1,2,3,Infinity)",
    "cubic-bezier(0,0,1,1) url(x)",
    42,
    null,
    undefined,
    ["ease"],
  ]) {
    assert.equal(parseEasing(bad), null, `${String(bad)} should be linear`);
  }
});

test("easingAt reads progress off the sampled ramp — identity for linear, the curve's y at a sample's x", () => {
  assert.equal(easingAt(undefined, 0.37), 0.37);
  const b = parseEasing("ease-in-out");
  assert.equal(easingAt(b, 0), 0);
  assert.equal(easingAt(b, 1), 1);
  assert.ok(close(easingAt(b, 0.5), 0.5));
  assert.ok(close(easingAt(b, 0.225), 0.104)); // Larsen's 4th sample, hit exactly
  assert.ok(easingAt(b, 0.1) < 0.1 && easingAt(b, 0.9) > 0.9, "ease-in-out lags early and leads late");
  assert.equal(easingAt(b, 2), 1);
  assert.equal(easingAt(b, -1), 0); // outside the segment clamps to its ends
});

test("a straight blend is one function: the space named, each stop at its place", () => {
  assert.equal(gradientCss(G()), "linear-gradient(in oklch 90deg, red 0%, blue 100%)");
  assert.equal(
    gradientCss(G({ angle: 135, interpolation: "srgb" })),
    "linear-gradient(in srgb 135deg, red 0%, blue 100%)",
  );
  const { angle, ...none } = G();
  assert.equal(gradientCss(none), "linear-gradient(in oklch 90deg, red 0%, blue 100%)", "with no angle, left to right");
  assert.equal(
    gradientCss({ ...none, kind: "conic", center: { x: 30, y: 70 } }),
    "conic-gradient(in oklch from 0deg at 30% 70%, red 0%, blue 100%)",
    "and a conic one from the top",
  );
  assert.equal(
    gradientCss(G({ kind: "radial", shape: "circle", size: "closest-side" })),
    "radial-gradient(in oklch circle closest-side at 50% 50%, red 0%, blue 100%)",
  );
  assert.equal(gradientCss(G({ kind: "radial" })), "radial-gradient(in oklch at 50% 50%, red 0%, blue 100%)");
  assert.equal(
    gradientCss(G({ kind: "conic", angle: 45 }), "to right"),
    "linear-gradient(in oklch to right, red 0%, blue 100%)",
    "a direction asks for a linear gradient that way, whatever the kind: the editor's bar",
  );
});

test("an eased two-stop ramp expands to 16 stops: the ends verbatim, 14 color-mix samples in its blend space", () => {
  const css = gradientCss(G({ interpolation: "srgb", easing: "ease-in-out" }));
  const list = stops(css);
  assert.equal(list.length, 16);
  assert.equal(list[0], "red 0%");
  assert.equal(list[15], "blue 100%");
  assert.equal(list[1], "color-mix(in srgb, red, blue 1.27%) 8.07%"); // Larsen's .081 → .013, at two decimals
  assert.equal(list[8], "color-mix(in srgb, red, blue 54.99%) 52.9%"); // his .529 → .55
  const pos = list.map((s) => parseFloat(s.slice(s.lastIndexOf(" ") + 1)));
  pos.forEach((p, i) => i && assert.ok(p > pos[i - 1], "positions strictly increase"));
  assert.equal((css.match(/color-mix\(/g) || []).length, 14);
});

const THREE = [
  { color: "red", pos: 0 },
  { color: "lime", pos: 0.25 },
  { color: "blue", pos: 1 },
];
const HARD = [
  { color: "red", pos: 0 },
  { color: "lime", pos: 0.5 },
  { color: "blue", pos: 0.5 },
  { color: "white", pos: 1 },
];

test("easing is per segment, positions scale into each span, and a zero-width segment gets no samples", () => {
  const three = gradientCss(G({ stops: THREE, easing: "ease" }));
  assert.equal((three.match(/color-mix\(/g) || []).length, 28);
  assert.ok(three.includes("lime 25%") && !three.includes("lime 25%, lime"), "the shared stop is emitted once");
  const positions = [...three.matchAll(/\) ([\d.]+)%/g)].map((m) => +m[1]);
  assert.ok(
    positions.slice(0, 14).every((p) => p > 0 && p < 25) && positions.slice(14).every((p) => p > 25 && p < 100),
    "samples stay inside their segment",
  );
  const hard = gradientCss(G({ stops: HARD, easing: "ease" }));
  assert.equal((hard.match(/color-mix\(/g) || []).length, 28, "no samples inside the hard edge");
  assert.ok(hard.includes("lime 50%, blue 50%"));
});

// The value is the CSS, so the easing has to survive being text: the samples read back as the easing they were
// written from, and the stops as the ones the person placed.
test("an easing written out reads back as the easing, with the stops that were placed", () => {
  for (const easing of ["linear", "ease", "ease-in", "ease-out", "ease-in-out"]) {
    for (const g of [
      G({ easing }),
      G({ easing, stops: THREE, interpolation: "srgb", angle: 200 }),
      G({ easing, stops: HARD }),
      G({ easing, kind: "conic", angle: 45, center: { x: 30, y: 70 } }),
      // a span of a fifth of a percent, where two decimals of a percent are coarse
      G({
        easing,
        stops: [
          { color: "red", pos: 0.4 },
          { color: "lime", pos: 0.402 },
          { color: "blue", pos: 0.9 },
        ],
      }),
    ])
      assert.deepEqual(parseGradient(gradientCss(g)), g, `${easing}: ${gradientCss(g).slice(0, 60)}`);
  }
  const { angle, ...radial } = G({ easing: "ease-out", kind: "radial", shape: "circle", size: "40px 20%" });
  assert.deepEqual(parseGradient(gradientCss(radial)), radial, "a radial gradient has no angle to read");
});

test("mixes that aren't an easing's samples aren't read as one", () => {
  const eased = gradientCss(G({ easing: "ease" }));
  // With no canvas to resolve a color-mix(), a stop that is one can't be held: the gradient isn't read.
  assert.equal(parseGradient("linear-gradient(red, color-mix(in oklch, red, blue 30%) 40%, blue)"), null, "one mix");
  assert.equal(parseGradient(eased.replace("blue 100%", "lime 100%")), null, "mixes toward another color");
  assert.equal(parseGradient(eased.replace(/, color-mix[^)]*\) [\d.]+%/, "")), null, "13 of the 14");
  assert.equal(parseGradient(eased.replace("red 0%, ", "")), null, "a mix with no stop before it");
  const moved = eased.replace(/(color-mix[^)]*\)) ([\d.]+)%/, (_, mix, at) => `${mix} ${+at + 3}%`);
  assert.equal(parseGradient(moved), null, "a sample off the curve");
});
