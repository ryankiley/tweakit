/* Where a value would go back to: a slider shows a tick at its default while the value is elsewhere, and the toolbar's
 * Reset reads as having nothing to do (aria-disabled, still focusable) while every value is at its default, unless
 * onReset gives it work of its own. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait } from "./_helpers.mjs";

const { tweaks } = await loadSingle();

test("a slider's default tick sits at the default and shows while the value is elsewhere", async () => {
  const p = tweaks("Tick", { r: [20, 0, 80, 1], off: [576.5, 0, 1000, 1] });
  document.body.append(p.el);
  await p.ready;
  try {
    const [r, off] = p.el.querySelectorAll(".twk-slider");
    const tick = r.querySelector(".twk-slider-default");
    assert.equal(tick.style.left, "25%");
    assert.ok(!r.classList.contains("is-moved"), "at its default: no tick");
    p.set("r", 40);
    assert.ok(r.classList.contains("is-moved"), "moved: the tick shows");
    p.set("r", 20);
    assert.ok(!r.classList.contains("is-moved"), "back on it: gone");
    assert.ok(!off.classList.contains("is-moved"), "an off-grid default, as written, is at its default");
    p.set("off", 577);
    assert.ok(off.classList.contains("is-moved"), "the grid point beside it is not the default");
    p.reset();
    assert.ok(!off.classList.contains("is-moved") && !r.classList.contains("is-moved"));
  } finally {
    p.destroy();
  }
});

test("Reset reads as disabled while every value is at its default, and a click then does nothing", async () => {
  const p = tweaks("Dim", { a: [1, 0, 10, 1], b: true });
  document.body.append(p.el);
  await p.ready;
  try {
    const reset = p.el.querySelector(".twk-toolbar-btn--reset");
    assert.equal(reset.getAttribute("aria-disabled"), "true");
    assert.equal(reset.disabled, false, "still focusable");
    let calls = 0;
    p.on(() => calls++);
    reset.click();
    assert.equal(calls, 0, "nothing to reset, nothing fired");
    p.set("b", false);
    assert.equal(reset.getAttribute("aria-disabled"), "false");
    p.set("b", true);
    assert.equal(reset.getAttribute("aria-disabled"), "true", "back at the default by hand");
    p.set("a", 5, { silent: true });
    assert.equal(reset.getAttribute("aria-disabled"), "false", "a silent write counts too");
    reset.click();
    assert.equal(p.params.a, 1);
    assert.equal(reset.getAttribute("aria-disabled"), "true");
  } finally {
    p.destroy();
  }
});

test("Reset with onReset always has work, and a panel restored off its defaults starts live", async () => {
  localStorage.clear();
  let ran = 0;
  const own = tweaks("Own", { a: 1 }, { onReset: () => ran++ });
  document.body.append(own.el);
  await own.ready;
  const r1 = own.el.querySelector(".twk-toolbar-btn--reset");
  assert.equal(r1.getAttribute("aria-disabled"), "false");
  r1.click();
  assert.equal(ran, 1);
  own.destroy();

  localStorage.setItem("tw:dim-restore", JSON.stringify({ v: 1, values: { a: 7 } }));
  const p = tweaks("Restored", { a: [1, 0, 10, 1] }, { persist: "dim-restore" });
  document.body.append(p.el);
  await p.ready;
  await wait(0);
  try {
    assert.equal(p.params.a, 7);
    assert.equal(p.el.querySelector(".twk-toolbar-btn--reset").getAttribute("aria-disabled"), "false");
  } finally {
    p.destroy();
    localStorage.clear();
  }
});
