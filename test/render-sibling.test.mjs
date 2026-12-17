/* A row's render or disabled predicate reads get("key") as its sibling first, so two folders of one shape each follow
 * their own toggle; a dotted path reaches any value from the top, and a key no sibling has still finds the first
 * control so keyed elsewhere. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
// the disabled mark of every slider row, in panel order
const off = (p) => [...p.el.querySelectorAll(".twk-slider")].map((n) => n.closest(".is-disabled") !== null);

test("two folders of one shape each follow their own sibling", async () => {
  const folder = () => ({
    glow: true,
    strength: { type: "slider", value: 5, min: 0, max: 10, disabled: (get) => !get("glow") },
  });
  const p = tweaks("Sib", { A: folder(), B: folder() });
  document.body.append(p.el);
  await p.ready;
  assert.deepEqual(off(p), [false, false]);
  p.set("B.glow", false);
  assert.deepEqual(off(p), [false, true], "B's strength follows B's glow, A's stays on");
  p.set("A.glow", false);
  p.set("B.glow", true);
  assert.deepEqual(off(p), [true, false]);
  p.destroy();
});

test("a dotted path reads from the top, and a key no sibling has finds the first control so keyed", async () => {
  const p = tweaks("Far", {
    on: true,
    A: { glow: true },
    card: {
      size: { type: "slider", value: 5, min: 0, max: 10, disabled: (get) => !get("on") },
      depth: { type: "slider", value: 5, min: 0, max: 10, disabled: (get) => !get("A.glow") },
    },
  });
  document.body.append(p.el);
  await p.ready;
  assert.deepEqual(off(p), [false, false]);
  p.set("on", false);
  assert.deepEqual(off(p), [true, false]);
  p.set("A.glow", false);
  assert.deepEqual(off(p), [true, true]);
  p.destroy();
});
