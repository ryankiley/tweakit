/* On the code-split build the hint tip lives in the heavy chunk, fetched on the first hover or focus of a marker; the
 * marker itself, and what it gives a screen reader, are there from the build. A slider is a core control, so nothing
 * else in this file brings the chunk in. */
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import "./_setup-dom.mjs";
import { loadSplit, wait, distUrl } from "./_helpers.mjs";

const { tweaks } = await loadSplit();
// Wait for the chunk the tip lives in, however long it takes: a fixed wait for it once ran out on a loaded CI runner,
// and the tip a hover asked for opened late, after the test had looked. The same URL is the same module, and the
// core's own import of it, made first, settles first.
const tipChunk = readdirSync(distUrl("tweaks")).find(
  (f) => f.endsWith(".js") && readFileSync(distUrl(`tweaks/${f}`), "utf8").includes("twk-tip twk-portal"),
);
const chunkIn = async () => {
  await import(distUrl(`tweaks/${tipChunk}`));
  await wait(0);
};

test("a hover that leaves before the chunk lands leaves no tip open", async () => {
  const p = tweaks("Hint2", { h: { type: "slider", value: 1, min: 0, max: 2, hint: "b hint" } });
  document.body.append(p.el);
  try {
    const mark = p.el.querySelector(".twk-hint");
    mark.dispatchEvent(new Event("pointerenter"));
    mark.dispatchEvent(new Event("pointerleave"));
    await chunkIn();
    await wait(120); // the tip's 80ms grace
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
    await chunkIn();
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
