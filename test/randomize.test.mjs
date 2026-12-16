/* panel.randomize(path?): a random value for every control with a range or a choice to draw from, in one change. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, loadSplit, warnings, wait } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
const schema = () => ({
  size: [10, 0, 100, 1],
  count: { type: "number", value: 3, min: 1, max: 9, step: 1 },
  free: { type: "number", value: 5 },
  span: [[20, 80], 0, 100, 1],
  on: true,
  blend: ["normal", "multiply", "screen"],
  mode: { type: "segmented", options: ["a", "b", "c"], value: "a" },
  tint: "#7c5cff",
  ink: "rgba(10, 20, 30, 0.5)",
  name: "Hello",
  off: { type: "slider", value: 5, min: 0, max: 10, disabled: true },
  card: {
    pos: {
      type: "point",
      components: [
        { key: "x", value: 0, min: -1, max: 1, step: 0.01 },
        { key: "y", value: 0, min: -1, max: 1, step: 0.01 },
      ],
    },
    radius: [8, 0, 40, 1],
  },
});
// Math.random in a fixed order, so a draw can be told from its default
const seeded = (seq) => {
  const real = Math.random;
  let i = 0;
  Math.random = () => seq[i++ % seq.length];
  return () => (Math.random = real);
};

test("every control with a range or a choice takes a value inside it, in one change", async () => {
  const p = tweaks("R", schema());
  document.body.append(p.el);
  await p.ready;
  const calls = [];
  p.on((_, key) => calls.push(key));
  const restore = seeded([0.9, 0.3, 0.6, 0.75, 0.45, 0.15]);
  try {
    p.randomize();
  } finally {
    restore();
  }
  const v = p.params;
  assert.deepEqual(calls, [undefined], "one change, with no single key named");
  assert.ok(v.size !== 10 && v.size >= 0 && v.size <= 100 && Number.isInteger(v.size), `size ${v.size} on its grid`);
  assert.ok(v.count >= 1 && v.count <= 9 && Number.isInteger(v.count));
  assert.ok(v.span[0] <= v.span[1] && v.span[0] >= 0 && v.span[1] <= 100);
  assert.ok(["normal", "multiply", "screen"].includes(v.blend));
  assert.ok(["a", "b", "c"].includes(v.mode));
  assert.match(v.tint, /^#[0-9A-F]{6}$/, "a hex color stays hex, upper-case as an edit writes it");
  assert.notEqual(v.tint, "#7c5cff");
  // Its own notation, down to the commas and the alpha: any other came back as an opaque oklch().
  assert.match(v.ink, /^rgba\([\d.]+, [\d.]+, [\d.]+, 0\.5\)$/, "another notation stays its own, at its alpha");
  assert.notEqual(v.ink, "rgba(10, 20, 30, 0.5)");
  assert.ok(Math.abs(v.card.pos.x) <= 1 && Math.abs(v.card.pos.y) <= 1 && (v.card.pos.x || v.card.pos.y));
  assert.notEqual(v.card.radius, 8);
  // nothing to draw from, or not to be touched
  assert.equal(v.free, 5, "a number with no bounds keeps its value");
  assert.equal(v.name, "Hello");
  assert.equal(v.off, 5, "a disabled control keeps its value");
  p.destroy();
});

// The panel drew a color itself: a hex for a hex and an opaque oklch() for anything else, so rgb(), hsl() and color()
// rows changed notation, a translucent color turned solid (an 8-digit hex too), and an upper-case hex came back lower.
// The control draws its own now, as an edit of it would write it: a hex in upper case, whichever it was written in.
test("a color is drawn in the notation it's written in, at its alpha, as an edit would write it", async () => {
  const written = {
    hex: "#7c5cff",
    upper: "#7C5CFF",
    hex8: "#7c5cff80",
    upper8: "#7C5CFF80",
    rgb: "rgb(10 20 30)",
    rgba: "rgba(10, 20, 30, 0.5)",
    hsl: "hsl(200 50% 40%)",
    hsla: "hsla(200, 50%, 40%, 0.3)",
    lab: "oklab(0.5 0.1 0.1 / 0.5)",
    ok: "oklch(70% 0.1 200 / 0.25)",
    p3: "color(display-p3 1 0 0 / 0.5)",
    // a mode the schema names is the notation an edit writes, so it is the one drawn
    seeded: { type: "color", value: "rgba(10, 20, 30, 0.5)", mode: "hsl" },
    lone: { type: "color", value: "hsl(10 20% 30% / 0.5)", gradient: false },
  };
  const n = "[\\d.]+",
    drawn = {
      hex: /^#[0-9A-F]{6}$/,
      upper: /^#[0-9A-F]{6}$/,
      hex8: /^#[0-9A-F]{6}80$/,
      upper8: /^#[0-9A-F]{6}80$/,
      rgb: `^rgb\\(${n} ${n} ${n}\\)$`,
      rgba: `^rgba\\(${n}, ${n}, ${n}, 0\\.5\\)$`,
      hsl: `^hsl\\(${n} ${n}% ${n}%\\)$`,
      hsla: `^hsla\\(${n}, ${n}%, ${n}%, 0\\.3\\)$`,
      lab: `^oklab\\(${n}% -?${n} -?${n} / 0\\.5\\)$`,
      ok: `^oklch\\(${n}% ${n} ${n} / 0\\.25\\)$`,
      p3: `^color\\(display-p3 ${n} ${n} ${n} / 0\\.5\\)$`,
      seeded: `^hsl\\(${n} ${n}% ${n}% / 0\\.5\\)$`,
      lone: `^hsl\\(${n} ${n}% ${n}% / 0\\.5\\)$`,
    };
  const p = tweaks("R5", written);
  document.body.append(p.el);
  await p.ready;
  const before = structuredClone(p.params);
  const restore = seeded([0.9, 0.3, 0.6, 0.75, 0.45, 0.15]);
  try {
    p.randomize();
  } finally {
    restore();
  }
  for (const k of Object.keys(written)) {
    assert.match(p.params[k], new RegExp(drawn[k]), `${k}: ${before[k]} drew ${p.params[k]}`);
    assert.notEqual(p.params[k], before[k], `${k}: and it is another color`);
  }
  assert.match(p.params.hex + p.params.upper, /[A-F].*[A-F]/, "the draws have letters to tell the case by");
  p.destroy();
});

test("a color showing a gradient and a shadow's color have nothing to draw from, and keep their values", async () => {
  const p = tweaks("R6", {
    sky: "linear-gradient(90deg, #ff0000, #0000ff)",
    solid: "linear-gradient(90deg, #ff0000, #0000ff)",
    lift: { type: "shadow", color: "rgba(255, 0, 0, 0.5)" },
  });
  document.body.append(p.el);
  await p.ready;
  // the second row, switched to one color: its red stop, which is then a color like any other
  p.set("solid", "rgba(255, 0, 0, 0.5)");
  const before = structuredClone(p.params);
  const restore = seeded([0.9, 0.3, 0.6]);
  try {
    p.randomize();
  } finally {
    restore();
  }
  assert.equal(p.params.sky, before.sky, "a gradient is left as it is");
  assert.deepEqual(p.params.lift, before.lift, "and so is a shadow, color and all");
  assert.match(p.params.solid, /^rgba\([\d.]+, [\d.]+, [\d.]+, 0\.5\)$/, "one color where a gradient was is drawn");
  assert.notEqual(p.params.solid, before.solid);
  p.destroy();
});

test("a path randomizes that folder or control alone, and a path with nothing at it says so", async () => {
  const p = tweaks("R2", schema());
  document.body.append(p.el);
  await p.ready;
  const before = structuredClone(p.params);
  const restore = seeded([0.9, 0.3, 0.6]);
  try {
    p.randomize("card");
    assert.notDeepEqual(p.params.card, before.card);
    assert.deepEqual({ ...p.params, card: 0 }, { ...before, card: 0 }, "nothing outside the folder moved");
    const calls = [];
    p.on((_, key) => calls.push(key));
    p.randomize("size");
    assert.deepEqual(calls, ["size"], "one control is named");
    const said = await warnings(() => p.randomize("nope"));
    assert.equal(said.length, 1);
    assert.match(said[0], /randomize\("nope"\).*no control, folder or tab page/);
  } finally {
    restore();
  }
  p.destroy();
});

test("with undo on, a randomize is one step back", async () => {
  const p = tweaks("R3", schema(), { undo: true });
  document.body.append(p.el);
  await p.ready;
  const before = structuredClone(p.params);
  const restore = seeded([0.9, 0.3, 0.6]);
  try {
    p.randomize();
  } finally {
    restore();
  }
  assert.notDeepEqual(p.params, before);
  p.undo();
  assert.deepEqual(p.params, before);
  p.destroy();
});

test("on the code-split build the draw arrives with the lazy chunk", async () => {
  const split = await loadSplit();
  const p = split.tweaks("R4", { size: [10, 0, 100, 1] });
  document.body.append(p.el);
  await p.ready;
  const restore = seeded([0.9]);
  try {
    p.randomize();
    for (let i = 0; i < 40 && p.params.size === 10; i++) await wait(10);
    assert.equal(p.params.size, 90);
  } finally {
    restore();
  }
  p.destroy();
});

// The draw is the control's, built in one lazy chunk, and the panel's randomize is in another: it has to cross.
test("on the code-split build a color is drawn by its control too, in its notation and at its alpha", async () => {
  const split = await loadSplit();
  const p = split.tweaks("R7", { glass: "hsla(200, 50%, 40%, 0.3)", ink: "#7C5CFF80" });
  document.body.append(p.el);
  await p.ready;
  const restore = seeded([0.9, 0.3, 0.6, 0.75, 0.45, 0.15]);
  try {
    p.randomize();
    for (let i = 0; i < 40 && p.params.ink === "#7C5CFF80"; i++) await wait(10);
    assert.match(p.params.glass, /^hsla\([\d.]+, [\d.]+%, [\d.]+%, 0\.3\)$/);
    assert.match(p.params.ink, /^#[0-9A-F]{6}80$/);
    assert.notEqual(p.params.ink, "#7C5CFF80");
  } finally {
    restore();
  }
  p.destroy();
});
