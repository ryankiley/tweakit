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
    assert.match(warned[0], /isn't a CSS gradient/);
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

test("the pane: a switch, an angle field and a center; the row's text takes the CSS", async () => {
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
