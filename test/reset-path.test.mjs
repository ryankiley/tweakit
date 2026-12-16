/* reset(path): a folder's, a tab page's or one control's values back to their defaults, by dotted path, with one
 * notify; Alt+Backspace on a folder's header does the same for that folder. opts.onReset stands in only for the whole
 * panel's reset. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, key, wait, warnings } from "./_helpers.mjs";

const { tweaks } = await loadSingle();

const schema = () => ({
  top: [1, 0, 10, 1],
  card: { size: 10, shadow: { blur: 4, on: true } },
  tabs: { type: "tabs", pages: { Layout: { gap: 8 }, Type: { size: 14 } } },
});
const tune = (p) =>
  p.setMany({
    top: 2,
    "card.size": 20,
    "card.shadow.blur": 9,
    "card.shadow.on": false,
    "tabs.layout.gap": 3,
    "tabs.type.size": 18,
  });

test("reset(path) resets only what's under the path, in one notify", async () => {
  let ran = 0;
  const p = tweaks("R", schema(), { onReset: () => ran++ });
  await p.ready;
  try {
    tune(p);
    const heard = [];
    p.on((_, k) => heard.push(k));
    p.reset("card.shadow");
    assert.deepEqual(p.params.card, { size: 20, shadow: { blur: 4, on: true } });
    assert.deepEqual(heard, [undefined], "one notify, many changed");
    p.reset("card");
    assert.equal(p.params.card.size, 10);
    p.reset("tabs.layout");
    assert.equal(p.params.tabs.layout.gap, 8);
    assert.equal(p.params.tabs.type.size, 18, "the other page is untouched");
    heard.length = 0;
    p.reset("top");
    assert.equal(p.params.top, 1);
    assert.deepEqual(heard, ["top"], "one control: its key");
    assert.equal(ran, 0, "onReset is the whole panel's, not a path's");
  } finally {
    p.destroy();
  }
});

test("reset() of a path nothing is under warns and changes nothing", async () => {
  const p = tweaks("R2", schema());
  await p.ready;
  const warn = console.warn,
    said = [];
  console.warn = (m) => said.push(String(m));
  try {
    tune(p);
    p.reset("car");
    await wait(20);
    assert.equal(p.params.card.size, 20, "a prefix of a key is not its path");
    assert.match(said.join("\n"), /reset\("car"\) — no control, folder or tab page at that path/);
  } finally {
    console.warn = warn;
    p.destroy();
  }
});

test("reset(path) before ready waits for the controls", async () => {
  const p = tweaks("R3", { c: { tint: "#ff0000", n: 2 } });
  p.set("c.n", 5);
  p.reset("c");
  await p.ready;
  try {
    assert.equal(p.params.c.n, 2);
  } finally {
    p.destroy();
  }
});

test("Alt+Backspace on a folder's header resets the folder", async () => {
  const p = tweaks("R4", schema());
  document.body.append(p.el);
  await p.ready;
  try {
    tune(p);
    const header = [...p.el.querySelectorAll(".twk-folder-header")].find((h) => /Shadow/.test(h.textContent));
    key(header, { key: "Backspace", altKey: true });
    assert.deepEqual(p.params.card.shadow, { blur: 4, on: true });
    assert.equal(p.params.card.size, 20, "the parent folder's own rows stay");
    assert.equal(p.el.querySelector(".twk-folder").classList.contains("is-collapsed"), false, "and nothing folded");
    key(header, { key: "Backspace" });
    assert.equal(p.params.top, 2, "a bare Backspace does nothing");
  } finally {
    p.destroy();
  }
});

test("Alt+Backspace on a folder with no values in it does nothing, and says nothing", async () => {
  const p = tweaks("R5", { top: [1, 0, 10, 1], actions: { go: { action() {} }, sep: { type: "separator" } } });
  document.body.append(p.el);
  await p.ready;
  try {
    p.set("top", 2);
    const said = await warnings(async () => {
      key(p.el.querySelector(".twk-folder-header"), { key: "Backspace", altKey: true });
      await wait(20);
    });
    assert.deepEqual(said, [], "the folder is right there: no typo to report");
    assert.equal(p.params.top, 2);
  } finally {
    p.destroy();
  }
});

// A path is nested keys, and a key may hold a dot of its own: "a.b" at the top is one control, and no child of a folder
// "a". Matched as a prefix of the dotted id, reset("a") reached it.
test("a path matches whole keys: a control keyed with a dot is under no folder its key seems to name", async () => {
  const p = tweaks("R6", {
    a: { n: [1, 0, 10, 1] },
    "a.b": [5, 0, 100, 1],
    "c.d": [5, 0, 100, 1],
    card: { "x.y": [4, 0, 100, 1] },
    tabs: { type: "tabs", pages: { "Lay out": { gap: 8 }, Layout: { gap: 8 } } },
  });
  await p.ready;
  const tuned = {
      a: { n: 2 },
      "a.b": 50,
      "c.d": 50,
      card: { "x.y": 40 },
      tabs: { "lay-out": { gap: 3 }, layout: { gap: 3 } },
    },
    tune = () => p.fromJSON({ values: tuned }),
    values = () => JSON.parse(JSON.stringify(p.params));
  try {
    tune();
    assert.deepEqual(values(), tuned);
    p.reset("a");
    assert.deepEqual(values(), { ...tuned, a: { n: 1 } }, 'the folder "a" alone, not the control keyed "a.b"');

    const said = await warnings(() => {
      p.reset("c");
      p.reset("card.x");
      p.reset("tabs.lay");
    });
    assert.deepEqual(values(), { ...tuned, a: { n: 1 } }, "part of a key is no path to it");
    for (const path of ["c", "card.x", "tabs.lay"])
      assert.ok(
        said.some((m) => m.includes(`reset("${path}") — no control, folder or tab page at that path`)),
        `reset("${path}") says so`,
      );
    assert.equal(said.length, 3);

    p.reset("c.d");
    assert.equal(p.params["c.d"], 5, "its whole key is its path");
    p.reset("card.x.y");
    assert.equal(p.params.card["x.y"], 4, "under its folder too");
    p.reset("tabs.layout");
    assert.deepEqual(
      p.params.tabs,
      { "lay-out": { gap: 3 }, layout: { gap: 8 } },
      "a page by its slug, and only that one",
    );
    for (const id of Object.keys(p.changes())) p.reset(id);
    assert.deepEqual(p.changes(), {}, "and every key changes() names is a path reset() takes");
  } finally {
    p.destroy();
  }
});

test("a path that names both a nested control and a dotted key resets both", async () => {
  const p = tweaks("R7", { card: { size: 10, gap: 4 }, "card.size": [1, 0, 10, 1] });
  await p.ready;
  try {
    p.fromJSON({ values: { card: { size: 20, gap: 8 }, "card.size": 2 } });
    p.reset("card");
    assert.deepEqual(JSON.parse(JSON.stringify(p.params)), { card: { size: 10, gap: 4 }, "card.size": 2 });
    p.fromJSON({ values: { card: { size: 20, gap: 8 } } });
    p.reset("card.size");
    assert.deepEqual(JSON.parse(JSON.stringify(p.params)), { card: { size: 10, gap: 8 }, "card.size": 1 });
  } finally {
    p.destroy();
  }
});

test("randomize(path) takes its path the same way", async () => {
  const p = tweaks("R8", { a: { n: [1, 0, 10, 1] }, "a.b": [5, 0, 100, 1], "c.d": [5, 0, 100, 1] });
  await p.ready;
  const random = Math.random;
  Math.random = () => 0.9; // every draw lands away from its default
  try {
    p.randomize("a");
    assert.equal(p.params.a.n, 9, "the folder's control is rolled");
    assert.equal(p.params["a.b"], 5, 'the control keyed "a.b" is not');
    const said = await warnings(() => p.randomize("c"));
    assert.equal(p.params["c.d"], 5);
    assert.match(said.join("\n"), /randomize\("c"\) — no control, folder or tab page at that path/);
    p.randomize("c.d");
    assert.equal(p.params["c.d"], 90);
  } finally {
    Math.random = random;
    p.destroy();
  }
});
