/* Saved values meet a schema that has changed since: a control added, removed, moved or turned into another kind. Each
 * saved value lands only where a control of today's schema takes it; the rest open on their defaults, nothing stale
 * reaches params, and the next save writes today's shape. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait, quiet, warnings } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const record = (k) => JSON.parse(localStorage.getItem(k));
const build = async (schema, key) => {
  const p = tweaks("Card", schema, { persist: key });
  document.body.append(p.el);
  await p.ready;
  return p;
};
const SCHEMA = () => ({
  radius: [18, 0, 60, 1],
  added: [5, 0, 10, 1],
  blend: ["normal", "multiply"],
  size: [10, 0, 100, 1],
  tint: "#7c5cff",
  on: true,
  pos: { type: "point", value: { x: 0, y: 0 } },
  card: { depth: [1, 0, 10, 1], extra: true },
});
// what a build before those changes saved
const SAVED = () => ({
  v: 1,
  values: {
    radius: 22, // unchanged since, and tuned: it comes back
    gone: 5, // its control was removed
    blend: 7, // a slider then, a list now
    size: "big", // a text input then, a slider now
    tint: 12, // a number then, a color now
    on: "yes", // a list then, a checkbox now
    pos: 4, // a slider then, a point now
    depth: 9, // sat at the top then, in the card folder now
    card: { depth: 3 },
  },
  defaults: { radius: 18, gone: 1, blend: 1, size: "small", tint: 1, on: "no", pos: 1, depth: 1, "card.depth": 1 },
});

test("a saved value lands only where today's control takes it; the rest open on their defaults", async () => {
  put("tw:rc-a", SAVED());
  let p;
  await quiet(async () => (p = await build(SCHEMA(), "rc-a")));
  try {
    assert.deepEqual(p.params, {
      radius: 22,
      added: 5,
      blend: "normal",
      size: 10,
      tint: "#7c5cff",
      on: true,
      pos: { x: 0, y: 0 },
      card: { depth: 3, extra: true },
    });
    assert.ok(!("gone" in p.params) && !("depth" in p.params), "a key no control has stays off params");
    assert.deepEqual(p.changes(), { radius: 22, "card.depth": 3 }, "only what was tuned reads as a change");
  } finally {
    p.destroy();
    localStorage.removeItem("tw:rc-a");
  }
});

test("the next save writes today's shape: the removed key and the wrong kinds are gone from the record", async () => {
  put("tw:rc-b", SAVED());
  let p;
  await quiet(async () => (p = await build(SCHEMA(), "rc-b")));
  try {
    p.set("added", 7);
    for (let i = 0; i < 60 && !("added" in record("tw:rc-b").values); i++) await wait(20);
    const rec = record("tw:rc-b");
    assert.deepEqual(rec.values, {
      radius: 22,
      added: 7,
      blend: "normal",
      size: 10,
      tint: "#7c5cff",
      on: true,
      pos: { x: 0, y: 0 },
      card: { depth: 3, extra: true },
    });
    assert.deepEqual(Object.keys(rec.defaults).sort(), [
      "added",
      "blend",
      "card.depth",
      "card.extra",
      "on",
      "pos",
      "radius",
      "size",
      "tint",
    ]);
  } finally {
    p.destroy();
    localStorage.removeItem("tw:rc-b");
  }
});

test("a reload against the same schema changes nothing: what was reconciled is stable", async () => {
  put("tw:rc-c", SAVED());
  let p;
  await quiet(async () => (p = await build(SCHEMA(), "rc-c")));
  p.set("added", 7);
  for (let i = 0; i < 60 && !("added" in record("tw:rc-c").values); i++) await wait(20);
  const first = structuredClone(p.params),
    saved = record("tw:rc-c");
  p.destroy();
  const q = await build(SCHEMA(), "rc-c");
  try {
    assert.deepEqual(q.params, first);
    assert.deepEqual(record("tw:rc-c"), saved, "and a build alone writes nothing");
  } finally {
    q.destroy();
    localStorage.removeItem("tw:rc-c");
  }
});

// 0.7's gradient control saved an object, { stops: [{ color, pos }], interpolation, easing }, and drew it left to
// right. The color control that took its place holds a CSS string and handed the object to its picker, which refused
// it as no color: a tuned gradient, and every preset's, fell back to the schema's.
test("a gradient 0.7 saved as an object of stops comes back as the gradient it was: from the store, a preset and set()", async () => {
  const old = (stops, more) => ({
    stops: stops.map((color, i) => ({ color, pos: i / (stops.length - 1) })),
    interpolation: "oklch",
    easing: "linear",
    ...more,
  });
  put("tw:rc-g", {
    v: 1,
    values: { sky: old(["#00ff00", "#0000ff"]), tint: "#123456" },
    defaults: { sky: old(["#ff0000", "#0000ff"]), tint: "#7c5cff" },
  });
  put("tw:rc-g:presets", {
    v: 1,
    presets: {
      Night: { sky: old(["#000000", "#222244"], { interpolation: "srgb", easing: "ease" }), tint: "#000000" },
    },
  });
  let p;
  const said = await warnings(
    async () => (p = await build({ sky: "linear-gradient(90deg, #ff0000, #0000ff)", tint: "#7c5cff" }, "rc-g")),
  );
  try {
    assert.deepEqual(said, [], "read, with nothing to say");
    assert.deepEqual(p.params, { sky: "linear-gradient(in oklch 90deg, #00ff00 0%, #0000ff 100%)", tint: "#123456" });
    p.loadPreset("Night");
    for (let i = 0; i < 60 && p.params.tint !== "#000000"; i++) await wait(20);
    // its blend space and its easing with it, the easing written out as CSS has none of its own
    assert.match(p.params.sky, /^linear-gradient\(in srgb 90deg, #000000 0%, color-mix\(in srgb, .* #222244 100%\)$/);
    p.set("sky", old(["#ffffff", "#808080", "#000000"]));
    assert.equal(p.params.sky, "linear-gradient(in oklch 90deg, #ffffff 0%, #808080 50%, #000000 100%)");
    // and the next save holds it as today's string
    for (let i = 0; i < 60 && typeof record("tw:rc-g").values.sky !== "string"; i++) await wait(20);
    assert.equal(record("tw:rc-g").values.sky, p.params.sky);
  } finally {
    p.destroy();
    localStorage.removeItem("tw:rc-g");
    localStorage.removeItem("tw:rc-g:presets");
  }
});

// Stops come out of a store a person may have edited by hand: a color is trimmed as a CSS string's is (a no-break space
// beside it made CSS the browser rejects), and one that isn't a string is no stop.
test("a 0.7 gradient's stop colors are trimmed, and a stop whose color isn't a string is dropped", async () => {
  const p = await build({ sky: "linear-gradient(90deg, #ff0000, #0000ff)" }, "rc-t");
  try {
    p.set("sky", {
      stops: [
        { color: "\u00a0#ff0000\u00a0", pos: 0 },
        { color: ["#00ff00"], pos: 0.5 },
        { color: "#0000ff", pos: 1 },
      ],
    });
    assert.equal(p.params.sky, "linear-gradient(in oklch 90deg, #ff0000 0%, #0000ff 100%)");
  } finally {
    p.destroy();
    localStorage.removeItem("tw:rc-t");
  }
});
