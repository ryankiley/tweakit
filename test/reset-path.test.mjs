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
