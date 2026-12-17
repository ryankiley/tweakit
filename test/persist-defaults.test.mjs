/* A persisting panel saves the defaults its values were saved against, { v: 1, values, defaults }, so a default changed
 * in source since reaches a value nobody tuned: the stored copy of the old default doesn't hide it, nor read as a
 * change. It never writes over a record a newer tweakit saved, writes a waiting save when the page goes, and says once
 * when storage refuses a save. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait, warnings } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
const build = async (schema, key) => {
  const p = tweaks("Card", schema, { persist: key });
  document.body.append(p.el);
  await p.ready;
  return p;
};
const record = (k) => JSON.parse(localStorage.getItem(k));
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const fromOtherTab = (key, rec) => {
  put(key, rec);
  window.dispatchEvent(new window.StorageEvent("storage", { key, newValue: JSON.stringify(rec) }));
};

test("a default changed in source reaches a stored value nobody tuned; a tuned one stays", async () => {
  put("tw:pd-a", { v: 1, values: { radius: 22, blur: 12 }, defaults: { radius: 18, blur: 12 } });
  const p = await build({ radius: [18, 0, 60, 1], blur: [20, 0, 40, 1] }, "pd-a");
  try {
    assert.equal(p.params.blur, 20, "blur was saved at its old default, 12: the new one wins");
    assert.equal(p.params.radius, 22, "radius was tuned: it stays");
    assert.deepEqual(p.changes(), { radius: 22 }, "an untuned row isn't a change for a copy to hand back");
  } finally {
    p.destroy();
    localStorage.removeItem("tw:pd-a");
  }
});

test("a save writes the defaults beside the values, and the next build reads them", async () => {
  localStorage.removeItem("tw:pd-b");
  const p = await build({ radius: [18, 0, 60, 1], blur: [12, 0, 40, 1], card: { size: [4, 0, 10, 1] } }, "pd-b");
  p.set("radius", 30);
  await wait(220);
  p.destroy();
  assert.deepEqual(record("tw:pd-b"), {
    v: 1,
    values: { radius: 30, blur: 12, card: { size: 4 } },
    defaults: { radius: 18, blur: 12, "card.size": 4 },
  });
  const q = await build({ radius: [18, 0, 60, 1], blur: [20, 0, 40, 1], card: { size: [6, 0, 10, 1] } }, "pd-b");
  try {
    assert.deepEqual([q.params.radius, q.params.blur, q.params.card.size], [30, 20, 6]);
  } finally {
    q.destroy();
    localStorage.removeItem("tw:pd-b");
  }
});

test("a row kept out of saves, or a key holding a dot, keeps out of the defaults or keys them apart", async () => {
  localStorage.removeItem("tw:pd-c");
  const p = await build(
    { "a.b": [1, 0, 10, 1], a: { b: [2, 0, 10, 1] }, note: { type: "text", value: "x", persist: false } },
    "pd-c",
  );
  p.set("note", "y");
  await wait(220);
  p.destroy();
  assert.deepEqual(record("tw:pd-c").defaults, { "a~0b": 1, "a.b": 2 });
  localStorage.removeItem("tw:pd-c");
});

test("values saved before defaults were stored all come back, and the next save adds them", async () => {
  put("tw:pd-d", { v: 1, values: { radius: 18, blur: 12 } });
  const p = await build({ radius: [18, 0, 60, 1], blur: [20, 0, 40, 1] }, "pd-d");
  try {
    assert.deepEqual([p.params.radius, p.params.blur], [18, 12], "nothing says blur was untuned, so it's kept");
    p.set("radius", 19);
    await wait(220);
    assert.deepEqual(record("tw:pd-d").defaults, { radius: 18, blur: 20 });
  } finally {
    p.destroy();
    localStorage.removeItem("tw:pd-d");
  }
});

test("another tab's value at its default comes in as this tab's default", async () => {
  localStorage.removeItem("tw:pd-e");
  const p = await build({ radius: [18, 0, 60, 1], blur: [20, 0, 40, 1] }, "pd-e");
  const heard = [];
  p.on((_, k) => heard.push(k));
  try {
    p.set("blur", 33);
    // the other tab, on an older build whose blur default was 12, reset it there
    fromOtherTab("tw:pd-e", { v: 1, values: { radius: 25, blur: 12 }, defaults: { radius: 18, blur: 12 } });
    assert.deepEqual([p.params.radius, p.params.blur], [25, 20]);
    assert.deepEqual(heard, ["blur", undefined], "one notify for the restore, as before");
  } finally {
    p.destroy();
    localStorage.removeItem("tw:pd-e");
  }
});

test("a record a newer tweakit saved reads as nothing and is never written over, values or presets", async () => {
  const newer = { v: 2, values: { radius: 40 }, more: "kept" };
  put("tw:pd-f", newer);
  put("tw:pd-f:presets", { v: 2, presets: { a: { radius: 41 } } });
  const msgs = await warnings(async () => {
    const p = await build({ radius: [18, 0, 60, 1] }, "pd-f");
    try {
      assert.equal(p.params.radius, 18, "opens on its default");
      p.set("radius", 30);
      await wait(220);
      p.set("radius", 31);
      await wait(220);
      assert.deepEqual(record("tw:pd-f"), newer, "not written over");
      assert.equal(p.savePreset("b"), false, "a preset save is refused, as storage refusing it would be");
      p.deletePreset("a");
      assert.deepEqual(record("tw:pd-f:presets"), { v: 2, presets: { a: { radius: 41 } } });
    } finally {
      p.destroy();
    }
  });
  assert.equal(msgs.filter((m) => m.includes('"tw:pd-f"') && m.includes("newer")).length, 1, msgs.join("\n"));
  assert.equal(msgs.filter((m) => m.includes('"tw:pd-f:presets"')).length, 1, msgs.join("\n"));
  assert.deepEqual(record("tw:pd-f"), newer, "nor by the flush on destroy");
  localStorage.removeItem("tw:pd-f");
  localStorage.removeItem("tw:pd-f:presets");
});

test("a save still waiting when the page goes is written then", async () => {
  localStorage.removeItem("tw:pd-g");
  const p = await build({ radius: [18, 0, 60, 1] }, "pd-g");
  try {
    p.set("radius", 44);
    assert.equal(localStorage.getItem("tw:pd-g"), null, "debounced");
    window.dispatchEvent(new window.Event("pagehide"));
    assert.equal(record("tw:pd-g").values.radius, 44);
  } finally {
    p.destroy();
  }
  localStorage.removeItem("tw:pd-g");
  window.dispatchEvent(new window.Event("pagehide"));
  assert.equal(localStorage.getItem("tw:pd-g"), null, "a destroyed panel's listener is gone");
});

test("a save storage refuses is said once, not on every save", async () => {
  const proto = Object.getPrototypeOf(localStorage),
    setItem = proto.setItem;
  const msgs = await warnings(async () => {
    const p = await build({ radius: [18, 0, 60, 1] }, "pd-h");
    proto.setItem = () => {
      throw new window.DOMException("full", "QuotaExceededError");
    };
    try {
      p.set("radius", 20);
      await wait(220);
      p.set("radius", 21);
      await wait(220);
    } finally {
      proto.setItem = setItem;
      p.destroy();
    }
  });
  assert.equal(msgs.filter((m) => m.includes('"tw:pd-h"') && m.includes("refused")).length, 1, msgs.join("\n"));
  localStorage.removeItem("tw:pd-h");
});

// Another tab's save that lands while this tab's own is still waiting moves only the rows this tab hasn't touched since
// its last save; this tab's edit stays, and its save writes both.
test("another tab's save keeps this tab's edit still waiting to be saved, and the next save holds both", async () => {
  localStorage.removeItem("tw:pd-two");
  const p = await build({ x: [1, 0, 10, 1], y: [1, 0, 10, 1] }, "pd-two");
  try {
    await wait(200);
    p.set("y", 7); // this tab's edit, its save due in 150 ms
    await wait(20);
    fromOtherTab("tw:pd-two", { v: 1, values: { x: 5, y: 1 }, defaults: { x: 1, y: 1 } }); // the other tab moved x
    assert.deepEqual({ ...p.params }, { x: 5, y: 7 }, "x from the other tab, y kept");
    await wait(300);
    assert.deepEqual(record("tw:pd-two").values, { x: 5, y: 7 });
    // once saved, y is no longer this tab's own: the next save from elsewhere moves it
    fromOtherTab("tw:pd-two", { v: 1, values: { x: 5, y: 2 }, defaults: { x: 1, y: 1 } });
    assert.equal(p.params.y, 2);
  } finally {
    p.destroy();
    localStorage.removeItem("tw:pd-two");
  }
});
