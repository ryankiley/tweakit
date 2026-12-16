/* A write a control can't take is refused, and set() says so once a key: a slider or number takes a number or a numeric
 * string, never null, a boolean, "" or [], which `+x` would read as 0 or 1; a list or radio grid takes one of its
 * options. Stored data and fromJSON() are held to the same rule, quietly. setMany() finds each key without scanning
 * every control. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, warnings } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
const build = async (schema, opts) => {
  const p = tweaks("W", schema, opts);
  document.body.append(p.el);
  await p.ready;
  return p;
};
const refusals = (msgs, key) => msgs.filter((m) => m.includes(`set("${key}"`) && m.includes("ignored")).length;

test("a slider refuses what isn't a number, says so once, and takes a numeric string", async () => {
  const msgs = await warnings(async () => {
    const p = await build({ r: [10, 0, 100, 1], s: [5, 0, 10, 1] });
    try {
      for (const v of ["abc", NaN, null, true, "", [], [5], Infinity]) p.set("r", v);
      assert.equal(p.params.r, 10, "each refused");
      p.set("s", null);
      p.set("r", "12");
      assert.equal(p.params.r, 12, "a numeric string is a number");
    } finally {
      p.destroy();
    }
  });
  assert.equal(refusals(msgs, "r"), 1, msgs.join("\n"));
  assert.equal(refusals(msgs, "s"), 1, "another key has its own");
});

test("a number, a list and a radio grid refuse what they can't hold", async () => {
  const msgs = await warnings(async () => {
    const p = await build({
      n: { type: "number", value: 3 },
      blend: ["normal", "multiply"],
      pick: { type: "radiogrid", options: ["a", "b", "c"], value: "a" },
    });
    try {
      p.set("n", false);
      p.set("blend", "screen");
      p.set("pick", "z");
      assert.deepEqual([p.params.n, p.params.blend, p.params.pick], [3, "normal", "a"]);
      p.setMany({ blend: "multiply", pick: "c" });
      assert.deepEqual([p.params.blend, p.params.pick], ["multiply", "c"]);
    } finally {
      p.destroy();
    }
  });
  for (const k of ["n", "blend", "pick"]) assert.equal(refusals(msgs, k), 1, `${k}: ${msgs.join("\n")}`);
});

test("stored values and fromJSON() can't turn null or true into 0 or 1", async () => {
  localStorage.setItem("tw:wr-a", JSON.stringify({ v: 1, values: { r: null, s: true } }));
  const p = await build({ r: [10, 0, 100, 1], s: [5, 0, 10, 1] }, { persist: "wr-a" });
  try {
    assert.deepEqual([p.params.r, p.params.s], [10, 5]);
    p.fromJSON({ values: { r: "", s: [] } });
    assert.deepEqual([p.params.r, p.params.s], [10, 5]);
  } finally {
    p.destroy();
    localStorage.removeItem("tw:wr-a");
  }
});

test("reset still restores a list default written off its options", async () => {
  const p = await build({ blend: { type: "list", options: ["a", "b"], value: "custom" } });
  try {
    p.set("blend", "b");
    p.reset();
    assert.equal(p.params.blend, "custom");
  } finally {
    p.destroy();
  }
});

test("setMany() over many keys lands each, bare keys into folders too, with one notify", async () => {
  const schema = {
    card: { size: [4, 0, 10, 1] },
    other: { size: [1, 0, 10, 1] },
    deep: { inner: [0, 0, 10, 1] },
    gap: [2, 0, 10, 1],
  };
  for (let i = 0; i < 1000; i++) schema[`k${i}`] = [0, 0, 5000, 1];
  const p = await build(schema);
  const heard = [];
  p.on((_, k) => heard.push(k));
  try {
    const batch = { "card.size": 7, inner: 4, gap: 9 };
    for (let i = 0; i < 1000; i++) batch[`k${i}`] = i;
    p.setMany(batch);
    assert.equal(p.params.k999, 999);
    assert.deepEqual([p.params.card.size, p.params.deep.inner, p.params.gap], [7, 4, 9]);
    assert.deepEqual(heard, [undefined], "one notify, no changed key");
    const msgs = await warnings(() => p.set("size", 3));
    assert.ok(
      msgs.some((m) => m.includes("ambiguous")),
      "a bare key two folders share is still ambiguous",
    );
    assert.equal(p.params.card.size, 7);
  } finally {
    p.destroy();
  }
});
