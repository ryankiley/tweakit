/* On the code-split build the hint tip lives in the heavy chunk, fetched on the first hover or focus of a marker; the
 * marker itself, and what it gives a screen reader, are there from the build. A slider is a core control, so nothing
 * else in this file brings the chunk in. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSplit, wait } from "./_helpers.mjs";

const { tweaks } = await loadSplit();

test("a hover that leaves before the chunk lands leaves no tip open", async () => {
  const p = tweaks("Hint2", { h: { type: "slider", value: 1, min: 0, max: 2, hint: "b hint" } });
  document.body.append(p.el);
  try {
    const mark = p.el.querySelector(".twk-hint");
    mark.dispatchEvent(new Event("pointerenter"));
    mark.dispatchEvent(new Event("pointerleave"));
    await wait(150);
    assert.ok(!document.querySelector(".twk-tip.is-open"));
  } finally {
    p.destroy();
  }
});

test("a hint's marker is built at once and its tip opens once the chunk is in", async () => {
  const p = tweaks("Hint", { h: { type: "slider", value: 1, min: 0, max: 2, hint: "a hint" } });
  document.body.append(p.el);
  try {
    const mark = p.el.querySelector(".twk-hint");
    assert.ok(mark, "the marker is there from the build");
    assert.equal(mark.getAttribute("aria-label"), "a hint");
    mark.dispatchEvent(new Event("pointerenter"));
    await wait(50);
    const tip = document.querySelector(".twk-tip");
    assert.ok(tip?.classList.contains("is-open"), "a hover opens the tip once the chunk is in");
    assert.equal(tip.textContent, "a hint");
    mark.dispatchEvent(new Event("pointerleave"));
    await wait(120);
    assert.ok(!tip.classList.contains("is-open"), "and it closes after its grace");
    mark.dispatchEvent(new Event("pointerenter"));
    assert.ok(tip.classList.contains("is-open"), "with the chunk in, a hover opens it at once");
    p.destroy();
    assert.ok(!tip.classList.contains("is-open"), "destroy() closes it");
  } finally {
    p.destroy();
  }
});
