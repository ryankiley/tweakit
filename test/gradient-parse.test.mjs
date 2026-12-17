/* A CSS gradient read into the color control: the schema's value, set(), and the pane's own field and paste. And the
 * kinds a gradient can be: linear, radial, conic, each with what it turns on. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle } from "./_helpers.mjs";
import { bundle } from "./_bundle.mjs";

const { tweaks } = await loadSingle();
const { parseGradient: read } = await bundle("src/tweaks/gradient-css.ts");

const stops = (v) => v.stops.map((s) => `${s.color} ${+(s.pos * 100).toFixed(2)}`);
// the value a schema string builds
const held = (css) => {
  const p = tweaks("G", { g: css });
  const v = p.params.g;
  p.destroy();
  return v;
};

test("a linear gradient reads its angle, in any unit or as a side, and its stops", () => {
  const v = read("linear-gradient(135deg, #f97316 0%, #7c3aed 100%)");
  assert.equal(v.kind, "linear");
  assert.equal(v.angle, 135);
  assert.deepEqual(stops(v), ["#f97316 0", "#7c3aed 100"]);
  assert.equal(v.interpolation, "srgb", "hex stops blend in sRGB, as CSS blends them with no space named");
  assert.equal(
    held("linear-gradient(135deg, #f97316 0%, #7c3aed 100%)"),
    "linear-gradient(in srgb 135deg, #f97316 0%, #7c3aed 100%)",
    "the value names the space and each stop's place",
  );
  assert.equal(read("linear-gradient(red, blue)").angle, 180, "CSS's own direction is top to bottom");
  assert.equal(read("linear-gradient(to right, red, blue)").angle, 90);
  assert.equal(read("linear-gradient(to top left, red, blue)").angle, 315);
  assert.equal(read("linear-gradient(0.25turn, red, blue)").angle, 90);
  assert.equal(read("linear-gradient(-90deg, red, blue)").angle, 270);
  assert.equal(read("linear-gradient(200grad, red, blue)").angle, 180);
});

test("what wraps the gradient is skipped: a property, a semicolon, a second layer", () => {
  const v = read("background: linear-gradient(90deg, rgba(0, 0, 0, 0.5) 10%, hsl(200 50% 50%) 90%), url(a.png);");
  assert.deepEqual(stops(v), ["rgba(0, 0, 0, 0.5) 10", "hsl(200 50% 50%) 90"]);
  assert.equal(v.angle, 90);
});

test("stops with no place are spread as CSS spreads them; two places make two stops; a hint is skipped", () => {
  assert.deepEqual(stops(read("linear-gradient(red, lime, blue)")), ["red 0", "lime 50", "blue 100"]);
  assert.deepEqual(stops(read("linear-gradient(red 20%, lime, gold, blue 80%)")), [
    "red 20",
    "lime 40",
    "gold 60",
    "blue 80",
  ]);
  assert.deepEqual(stops(read("linear-gradient(red 0% 50%, blue 50% 100%)")), [
    "red 0",
    "red 50",
    "blue 50",
    "blue 100",
  ]);
  assert.deepEqual(stops(read("linear-gradient(red, 30%, blue)")), ["red 0", "blue 100"]);
  assert.deepEqual(
    stops(read("linear-gradient(red 60%, blue 40%)")),
    ["red 60", "blue 60"],
    "a place can't fall behind",
  );
  assert.deepEqual(stops(read("linear-gradient(red 20px, blue)")), ["red 0", "blue 100"], "a length reads as no place");
  assert.deepEqual(stops(read("linear-gradient(red)")), ["red 0", "red 100"], "one stop is a solid fill");
});

test("the blend space is the one named, else sRGB for legacy colors and Oklab for the rest", () => {
  assert.equal(read("linear-gradient(in oklch, red, blue)").interpolation, "oklch");
  assert.equal(read("linear-gradient(in hsl longer hue to right, red, blue)").interpolation, "hsl");
  assert.equal(read("linear-gradient(to right in display-p3, red, blue)").angle, 90);
  assert.equal(read("linear-gradient(oklch(0.7 0.2 30), blue)").interpolation, "oklab");
  assert.equal(read("linear-gradient(in xyz, red, blue)").interpolation, "srgb", "a space the editor has none of");
  assert.match(held("linear-gradient(in display-p3, red, blue)"), /^linear-gradient\(in display-p3 180deg, /);
});

// The way round the hue wheel is part of what a gradient draws: `longer hue` between two near hues is a rainbow, and
// the shorter way a plain blend. It was read and dropped, so the value changed what it drew before any edit.
test("a hue method is kept with a space that has a hue, and stays through the pane's edits", async () => {
  const v = read("linear-gradient(in hsl longer hue to right, red, blue)");
  assert.equal(v.hue, "longer");
  assert.equal(v.angle, 90, "what follows the method is still read");
  assert.equal(read("conic-gradient(from 45deg in oklch DECREASING HUE, red, blue)").hue, "decreasing");
  assert.equal(read("linear-gradient(in oklch shorter hue, red, blue)").hue, undefined, "shorter is CSS's own");
  assert.equal(read("linear-gradient(in oklch sideways hue, red, blue)").hue, undefined, "a word CSS has none of");
  assert.equal(
    held("linear-gradient(in hsl longer hue, red, blue)"),
    "linear-gradient(in hsl longer hue 180deg, red 0%, blue 100%)",
  );
  assert.equal(
    held("radial-gradient(circle at 30% 70% in lch increasing hue, red, blue)"),
    "radial-gradient(in lch increasing hue circle at 30% 70%, red 0%, blue 100%)",
  );
  assert.equal(
    held("linear-gradient(in srgb longer hue, red, blue)"),
    "linear-gradient(in srgb 180deg, red 0%, blue 100%)",
    "sRGB has no hue: CSS drops a gradient that names a method there",
  );
  const p = tweaks("Hue", { g: "linear-gradient(in oklch longer hue 90deg, #ff0000, #0000ff)" });
  document.body.append(p.el);
  await p.ready;
  try {
    p.el.querySelector(".twk-gradient-add").click();
    assert.match(p.params.g, /^linear-gradient\(in oklch longer hue 90deg, /, "an added stop leaves it");
    p.el.querySelector(".twk-gradient-flip").click();
    [...p.el.querySelectorAll(".twk-seg-btn")].find((b) => b.textContent === "Angular").click();
    assert.match(p.params.g, /^conic-gradient\(in oklch longer hue from 90deg /, "and a flip, and another kind");
    p.set("g", "linear-gradient(in oklch, #ff0000, #0000ff)");
    assert.match(p.params.g, /^linear-gradient\(in oklch 180deg, /, "a gradient written with none has none");
  } finally {
    p.destroy();
  }
});

test("a radial gradient reads its center, shape and size, and has no angle", () => {
  const css = "radial-gradient(circle closest-side at 30% 70%, #fff, #000)";
  const v = read(css);
  assert.equal(v.kind, "radial");
  assert.deepEqual(v.center, { x: 30, y: 70 });
  assert.equal(v.shape, "circle");
  assert.equal(v.size, "closest-side");
  assert.equal(v.angle, undefined);
  assert.equal(held(css), "radial-gradient(in srgb circle closest-side at 30% 70%, #fff 0%, #000 100%)");
  assert.deepEqual(read("radial-gradient(at top left, red, blue)").center, { x: 0, y: 0 });
  assert.deepEqual(read("radial-gradient(at bottom, red, blue)").center, { x: 50, y: 100 });
  assert.deepEqual(read("radial-gradient(at right 25%, red, blue)").center, { x: 100, y: 25 });
  assert.deepEqual(read("radial-gradient(red, blue)").center, { x: 50, y: 50 });
  assert.equal(read("radial-gradient(40px 20% at center, red, blue)").size, "40px 20%");
  assert.equal(read("radial-gradient(3em at center, red, blue)").size, undefined, "a size CSS would take, or none");
  assert.equal(read("radial-gradient(ellipse at center, red, blue)").shape, undefined, "an ellipse is CSS's own");
});

test("a conic gradient reads where it starts and its center, and places stops by angle", () => {
  const css = "conic-gradient(from 45deg at 30% 70%, red, gold 90deg, blue 0.5turn, red)";
  const v = read(css);
  assert.equal(v.kind, "conic");
  assert.equal(v.angle, 45);
  assert.deepEqual(v.center, { x: 30, y: 70 });
  assert.deepEqual(stops(v), ["red 0", "gold 25", "blue 50", "red 100"]);
  assert.equal(read("conic-gradient(red, blue)").angle, 0);
  assert.equal(held(css), "conic-gradient(in srgb from 45deg at 30% 70%, red 0%, gold 25%, blue 50%, red 100%)");
});

test("what isn't a gradient this reads is refused: the schema warns and opens on a color, set() changes nothing", () => {
  const warned = [];
  const warn = console.warn;
  console.warn = (...a) => warned.push(a.join(" "));
  try {
    for (const bad of [
      "repeating-linear-gradient(red, blue)",
      "linear-gradient(var(--a), blue)",
      "linear-gradient(red",
    ]) {
      assert.equal(read(bad), null, bad);
      const p = tweaks("Bad", { g: { type: "color", value: bad } });
      assert.doesNotMatch(p.params.g, /gradient/, bad);
      p.destroy();
    }
    assert.equal(warned.length, 3);
    assert.match(warned[0], /isn’t a CSS gradient/);
    warned.length = 0;
    const p = tweaks("Set", { g: "linear-gradient(90deg, red, blue)" });
    const before = p.params.g;
    p.set("g", "linear-gradient(var(--a), blue)");
    assert.equal(p.params.g, before);
    assert.match(warned[0], /set\("g", .* ignored/, "a gradient it can't read is refused, and said so");
    p.set("g", "not a color either");
    assert.equal(p.params.g, before);
    p.set("g", "radial-gradient(at 20% 80%, lime, navy)");
    assert.equal(p.params.g, "radial-gradient(in srgb at 20% 80%, lime 0%, navy 100%)");
    p.reset();
    assert.equal(p.params.g, before, "reset brings back the kind, the angle and the stops");
    p.destroy();
  } finally {
    console.warn = warn;
  }
});

test("a value goes back in as it came out, and a gradient read from text replaces the whole gradient", () => {
  const p = tweaks("Round", { g: "conic-gradient(from 45deg at 30% 70%, red, blue)" });
  const v = p.params.g;
  const q = tweaks("Round2", { g: v });
  assert.equal(q.params.g, v);
  q.set("g", "linear-gradient(#000, #fff)");
  assert.equal(q.params.g, "linear-gradient(in srgb 180deg, #000 0%, #fff 100%)");
  q.set("g", v);
  assert.equal(q.params.g, v);
  p.destroy();
  q.destroy();
});

test("the pane: a switch, and an angle field and a center as the kind has them; the row reads the kind", async () => {
  const p = tweaks("Pane", { g: "linear-gradient(90deg, red, blue)" });
  document.body.append(p.el);
  await p.ready;
  let emitted = 0;
  p.on(() => emitted++);
  p.el.querySelector(".twk-color .twk-trigger").click();
  const pop = document.querySelector(".twk-gradient-pop");
  const [angle, x, y] = pop.querySelectorAll(".twk-gradient-geom > *");
  assert.deepEqual([angle.hidden, x.hidden, y.hidden], [false, true, true], "a linear gradient has an angle alone");
  const kinds = [...pop.querySelectorAll(".twk-seg-btn")];
  assert.deepEqual(
    kinds.map((b) => b.textContent),
    ["Solid", "Linear", "Radial", "Angular"],
  );
  kinds[2].click();
  assert.match(p.params.g, /^radial-gradient\(in srgb at 50% 50%, /);
  assert.equal(emitted, 1);
  assert.deepEqual([angle.hidden, x.hidden, y.hidden], [true, false, false], "a radial one a center alone");
  kinds[3].click();
  assert.deepEqual([angle.hidden, x.hidden, y.hidden], [false, false, false]);
  assert.match(p.params.g, /^conic-gradient\(in srgb from 90deg /, "the angle set for one kind is kept for the next");
  assert.equal(p.el.querySelector(".twk-trigger .twk-trigger-value").textContent, "Angular", "the row reads its kind");
  p.destroy();
});

// Under 0.7 a gradient was a control of its own and its value an object: { stops: [{ color, pos }], interpolation,
// easing }, drawn left to right. A session saved then, or a preset, still holds that object under the key a color row
// now has. It reads as the linear gradient it was; it was once refused, and the row kept its default.
test("the object a gradient's value once was reads as the linear gradient it drew", () => {
  const old = {
    stops: [
      { color: "#ff0000", pos: 0 },
      { color: "oklch(0.7 0.1 200)", pos: 0.4 },
      { color: "#0000ff", pos: 1 },
    ],
    interpolation: "oklch",
    easing: "linear",
  };
  const css = "linear-gradient(in oklch 90deg, #ff0000 0%, oklch(0.7 0.1 200) 40%, #0000ff 100%)";
  assert.deepEqual(read(old), {
    kind: "linear",
    stops: old.stops,
    interpolation: "oklch",
    easing: "linear",
    center: { x: 50, y: 50 },
  });
  assert.equal(read({ ...old, easing: "ease-in" }).easing, "ease-in");
  assert.equal(
    read({ ...old, easing: "cubic-bezier(0.1, 0.2, 0.3, 0.4)" }).easing,
    "linear",
    "a curve of its own: none now",
  );
  assert.equal(read({ ...old, interpolation: "display-p3" }).interpolation, "display-p3");
  assert.equal(read({ ...old, interpolation: "hsl longer hue" }).hue, "longer", "the method it named beside the space");
  assert.equal(read({ stops: old.stops }).interpolation, "oklch", "with no space named, the one it blended in then");
  assert.deepEqual(
    stops(read({ stops: [old.stops[2], { color: "#00ff00", pos: 7 }, old.stops[0]] })),
    ["#ff0000 0", "#0000ff 100", "#00ff00 100"],
    "in order along the bar, each on it",
  );

  // through every way a saved value comes back: set(), a snapshot (a saved session, a preset), the schema itself
  const p = tweaks("Old", { g: "#7C5CFF" });
  p.set("g", old);
  assert.equal(p.params.g, css);
  p.set("g", "#7C5CFF");
  p.fromJSON({ values: { g: JSON.parse(JSON.stringify(old)) } });
  assert.equal(p.params.g, css);
  p.destroy();
  const q = tweaks("Old", { g: { type: "color", value: old } });
  assert.equal(q.params.g, css);
  assert.deepEqual(q.changes(), {});
  q.destroy();

  // and what only looks like one is still refused
  const warn = console.warn;
  console.warn = () => {};
  try {
    for (const bad of [
      { stops: [] },
      { stops: [old.stops[0]] },
      { stops: "linear-gradient(red, blue)" },
      { stops: [null, 5, "red", ["#ff0000", 0]] },
      {
        stops: [
          { color: "url(x)", pos: 0 },
          { color: "var(--a)", pos: 1 },
        ],
      },
      {
        stops: [
          { color: "#ff0000", pos: "0" },
          { color: "#0000ff", pos: NaN },
        ],
      },
      { stops: { length: 2, 0: old.stops[0], 1: old.stops[2] } },
    ]) {
      assert.equal(read(bad), null, JSON.stringify(bad));
      const r = tweaks("Old", { g: css });
      r.set("g", bad);
      assert.equal(r.params.g, css, "the row keeps its own");
      r.destroy();
    }
  } finally {
    console.warn = warn;
  }
});

// A browser's canvas takes a color-mix() of names for a color, so a gradient with such a stop is read, and answers
// with what it resolved to: color(srgb 0.5 0 0.5) for red and blue in Chromium, not the #rrggbb or rgba() it gives a
// plain color. That echo went unread and the stop was black to the picker: its first edit, a stop added beside it and
// Solid all began from black. There is no canvas here, so one that answers as Chromium does stands in for it, under a
// color module of its own.
test("a color-mix() stop is the color a canvas resolves it to, not black", async () => {
  const MIX = "color-mix(in srgb, red, blue)";
  const ctx = {
    held: "#000000",
    set fillStyle(v) {
      if (v === MIX) this.held = "color(srgb 0.5 0 0.5)";
      else if (/^#[0-9a-f]{3}$/i.test(v)) this.held = "#" + [...v.slice(1)].map((d) => d + d).join("");
      // anything else is no color to it, and leaves what it held
    },
    get fillStyle() {
      return this.held;
    },
  };
  const proto = window.HTMLCanvasElement.prototype,
    getContext = proto.getContext;
  proto.getContext = () => ctx;
  try {
    const { isColor, parseColor } = await bundle("src/tweaks/controls/color.ts");
    assert.equal(isColor(MIX), true, "a color, by the canvas's word");
    assert.equal(isColor("color-mix(in srgb, redd, blue)"), false);
    const [L, C, H, A] = parseColor(MIX);
    assert.deepEqual([L, C, H, A], parseColor("color(srgb 0.5 0 0.5)"), "read as the canvas wrote it");
    assert.ok(L > 0.4 && C > 0.15 && Math.abs(H - 328) < 2 && A === 1, `purple, not black: ${[L, C, H, A]}`);
    assert.deepEqual(parseColor("color(bogus 1 0 0)"), [0.7, 0.1, 280, 1], "a color() written in is read as written");
  } finally {
    proto.getContext = getContext;
  }
});
