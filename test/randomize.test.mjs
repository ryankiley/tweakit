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
  ink: "oklch(0.7 0.1 200)",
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
  assert.match(v.tint, /^#[0-9a-f]{6}$/, "a hex color stays hex");
  assert.notEqual(v.tint, "#7c5cff");
  assert.match(v.ink, /^oklch\(/, "another notation stays its own");
  assert.notEqual(v.ink, "oklch(0.7 0.1 200)");
  assert.ok(Math.abs(v.card.pos.x) <= 1 && Math.abs(v.card.pos.y) <= 1 && (v.card.pos.x || v.card.pos.y));
  assert.notEqual(v.card.radius, 8);
  // nothing to draw from, or not to be touched
  assert.equal(v.free, 5, "a number with no bounds keeps its value");
  assert.equal(v.name, "Hello");
  assert.equal(v.off, 5, "a disabled control keeps its value");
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
