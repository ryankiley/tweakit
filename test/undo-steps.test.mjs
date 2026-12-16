/* What lands as its own undo step on a panel. A whole-panel action (a reset, a preset loaded, fromJSON) and a new press
 * each start a step of their own: an edit still settling in the history's 350 ms is committed first, not folded in,
 * so ⌘Z after them goes back to that edit. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait, ptr } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
const make = async (opts = {}) => {
  const p = tweaks("Steps", { x: [1, 0, 10, 1], y: [1, 0, 10, 1] }, { undo: true, ...opts });
  document.body.append(p.el);
  await p.ready;
  await wait(400); // the base step
  return p;
};
const vals = (p) => ({ x: p.params.x, y: p.params.y });

for (const [name, act] of [
  ["reset()", (p) => p.reset()],
  ["reset(path)", (p) => p.reset("x")],
  ["the toolbar's reset", (p) => p.el.querySelector(".twk-toolbar-btn--reset").click()],
  ["fromJSON()", (p) => p.fromJSON({ values: { y: 7 } })],
  ["loadPreset()", (p) => p.loadPreset("nine")],
]) {
  test(`${name} right after an edit is a step of its own: one undo goes back to the edit`, async () => {
    localStorage.clear();
    const p = await make(name === "loadPreset()" ? { persist: "undo-steps" } : {});
    if (name === "loadPreset()") {
      p.set("y", 9);
      p.savePreset("nine");
      p.set("y", 1);
      await wait(400);
    }
    p.set("x", 5);
    await wait(50); // inside the history's 350 ms
    act(p);
    await wait(400);
    p.undo();
    assert.deepEqual(vals(p), { x: 5, y: 1 }, "the edit before it");
    p.undo();
    assert.deepEqual(vals(p), { x: 1, y: 1 }, "then the base");
    p.destroy();
  });
}

test("a press right after an edit starts a step of its own: the edit isn't folded into the drag", async () => {
  const p = await make();
  p.set("x", 5);
  await wait(50);
  document.body.dispatchEvent(ptr("pointerdown", { pointerId: 7 }));
  p.set("y", 3);
  await wait(400); // held: the drag's step stays open
  p.set("y", 6);
  document.body.dispatchEvent(ptr("pointerup", { pointerId: 7, buttons: 0 }));
  await wait(400);
  p.undo();
  assert.deepEqual(vals(p), { x: 5, y: 1 }, "the drag comes off alone");
  p.undo();
  assert.deepEqual(vals(p), { x: 1, y: 1 });
  p.destroy();
});
