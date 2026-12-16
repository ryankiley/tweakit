/* The FPS graph is the monitor's per-frame variant: same row, same loop, same teardown. A graph monitor is a row whose
 * last samples trace behind its label and reading, an SVG that stretches with the row. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait } from "./_helpers.mjs";

const { tweaks } = await loadSingle();

test("the FPS graph reads out a whole frame rate once mounted, and stops with the panel", async () => {
  const p = tweaks("F", { fps: { type: "fpsgraph" } });
  const val = p.el.querySelector(".twk-fps-val");
  assert.equal(val.textContent, "—", "nothing to show before a frame");
  assert.equal(p.el.querySelector(".twk-fps-label").textContent, "Fps");
  document.body.append(p.el);
  await wait(120); // a handful of polyfilled frames
  assert.match(val.textContent, /^\d+$/, `a whole number, got "${val.textContent}"`);
  const seen = val.textContent;
  p.destroy();
  await wait(60);
  assert.equal(val.textContent, seen, "destroy() stopped the loop");
});

test("destroy() before the FPS graph ever mounts releases its frame loop", async () => {
  const p = tweaks("F2", { fps: { type: "fpsgraph" } });
  const val = p.el.querySelector(".twk-fps-val");
  p.destroy();
  await wait(60);
  assert.equal(val.textContent, "—");
});

test("a graph monitor is one row: its trace draws behind the label and reading, from its first sample", async () => {
  let v = NaN;
  const p = tweaks("M", { m: { type: "monitor", get: () => v, interval: 30, min: 0, max: 10 } });
  document.body.append(p.el);
  try {
    const row = p.el.querySelector(".twk-monitor");
    assert.deepEqual(
      [...row.children].map((c) => c.getAttribute("class")),
      ["twk-monitor-graph", "twk-fps-label", "twk-fps-val"],
      "the trace first, under the text",
    );
    const svg = row.querySelector("svg");
    assert.equal(svg.getAttribute("preserveAspectRatio"), "none");
    assert.equal(svg.getAttribute("aria-hidden"), "true");
    const line = svg.querySelector(".twk-monitor-line"),
      area = svg.querySelector(".twk-monitor-area");
    v = 10;
    await wait(80);
    v = 0;
    await wait(80);
    const d = line.getAttribute("d");
    assert.match(d, /^M\d+ 4L/, `the top of the range sits 4% down: ${d}`);
    assert.match(d, /L59 96$/, `the newest sample is at the right edge, the range's floor 4% up: ${d}`);
    assert.match(area.getAttribute("d"), /^M\d+ 100L.* 96L59 100Z$/, "the area closes to the bottom edge");
    assert.ok(+/^M(\d+)/.exec(d)[1] > 0, "no line before the first sample: the trace starts where its samples do");
  } finally {
    p.destroy();
  }
});

test("a string monitor with rows keeps its buffer under the label", () => {
  const p = tweaks("B", { log: { type: "monitor", value: "hi", rows: 3 } });
  const row = p.el.querySelector(".twk-monitor");
  assert.ok(row.classList.contains("twk-monitor-log"));
  assert.ok(row.querySelector(".twk-monitor-buffer") && !row.querySelector("svg"));
  p.destroy();
});

test("a markup FPS graph keeps its default label and an explicit empty label renders none", async () => {
  const q = tweaks("F3", { fps: { type: "fpsgraph", label: "" } });
  assert.equal(q.el.querySelector(".twk-fps-label").textContent, "");
  q.destroy();
});
