/* Saved values meet a schema that has changed since: a control added, removed, moved or turned into another kind. Each
 * saved value lands only where a control of today's schema takes it; the rest open on their defaults, nothing stale
 * reaches params, and the next save writes today's shape. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait, quiet } from "./_helpers.mjs";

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
