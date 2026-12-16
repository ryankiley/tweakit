/* An edit touches only its own row. A change to one control must not redraw its neighbours: with every kind of control
 * in one panel, each is written in turn and the DOM is watched for what moved. Only that control's row may change, with
 * the toolbar's Reset (it wakes once anything is off its default) and the status region. This is what keeps a drag
 * cheap on a long panel, and a whole-panel re-render would slip in unseen without it. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
// each control, and a value to write that differs from its default
const CASES = {
  slider: [[10, 0, 100, 1], 40],
  number: [{ type: "number", value: 3, min: 0, max: 9 }, 7],
  interval: [
    [[20, 80], 0, 100, 1],
    [30, 60],
  ],
  checkbox: [true, false],
  text: ["Hello", "World"],
  list: [["a", "b", "c"], "b"],
  segmented: [{ type: "segmented", options: ["a", "b", "c"], value: "a" }, "c"],
  radiogrid: [{ type: "radiogrid", options: ["a", "b", "c"], value: "a" }, "b"],
  color: ["#7c5cff", "#00aa55"],
  gradient: ["linear-gradient(90deg, #f00, #00f)", "linear-gradient(45deg, #000, #fff)"], // a color holding one
  shadow: [
    { type: "shadow", y: 4, blur: 12 },
    { x: 2, y: 8, blur: 20, spread: 0, color: "#000", inset: false },
  ],
  sides: [{ type: "sides", value: 8 }, [4, 8, 12, 16]],
  point: [
    { type: "point", value: { x: 0, y: 0 } },
    { x: 0.5, y: -0.25 },
  ],
  motion: [
    { type: "motion", mode: "easing", duration: 200 },
    { mode: "easing", curve: [0.2, 0, 0, 1], duration: 400 },
  ],
  spring: [
    { type: "spring", stiffness: 200, damping: 20 },
    { stiffness: 320, damping: 14, mass: 1 },
  ],
  cubicbezier: [{ type: "cubicbezier", value: [0.4, 0, 0.2, 1] }, [0.1, 0.7, 0.3, 1]],
};

test("writing one control changes its row, the toolbar's Reset and the status region, and nothing else", async () => {
  const schema = Object.fromEntries(Object.entries(CASES).map(([k, [def]]) => [k, def]));
  const p = tweaks("Rows", schema);
  document.body.append(p.el);
  await p.ready;
  await wait(20);
  const rows = [...p.el.querySelector(".twk-controls").children];
  const keys = Object.keys(CASES);
  assert.equal(rows.length, keys.length, "one row a control");
  const seen = [],
    quiet = [];
  const watch = new window.MutationObserver((list) => seen.push(...list));
  watch.observe(p.el, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    for (const [i, k] of keys.entries()) {
      seen.length = 0;
      const before = structuredClone(p.params[k]);
      p.set(k, CASES[k][1]);
      await wait(5);
      seen.push(...watch.takeRecords());
      assert.notDeepEqual(p.params[k], before, `${k} took its write`);
      if (!seen.some((m) => rows[i].contains(m.target))) quiet.push(k);
      const stray = seen
        .map((m) => (m.target.nodeType === 1 ? m.target : m.target.parentElement))
        .filter((n) => n && !rows[i].contains(n) && !n.closest(".twk-toolbar, .twk-sr"));
      assert.deepEqual(
        [...new Set(stray.map((n) => `${n.className || n.tagName} (row ${rows.findIndex((r) => r.contains(n))})`))],
        [],
        `writing ${k} moved something outside its row`,
      );
    }
    // The watch is watching: every row was seen to change but the ones whose write is an input's value alone.
    assert.deepEqual(quiet, ["number", "text"]);
  } finally {
    watch.disconnect();
    p.destroy();
  }
});
