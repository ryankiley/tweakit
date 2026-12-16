/* The progress control — a playhead from 0 to 1: the slider's own row to scrub it, a button that plays it over
 * `duration` ms, with `loop` to wrap. Frames are stepped by hand here, so a play lands on exact numbers. Runs against the
 * built single-file bundle under jsdom. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, mounter, distCss, ptr, key, close } from "./_helpers.mjs";

const { tweaks, enhance } = await loadSingle();
const mount = mounter(tweaks, "P");

// The page's frames, queued and run on demand: step(ms) is one frame, `ms` after the last.
const frames = () => {
  const real = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame];
  let q = new Map(),
    id = 0,
    now = 1000;
  globalThis.requestAnimationFrame = (fn) => (q.set(++id, fn), id);
  globalThis.cancelAnimationFrame = (i) => q.delete(i);
  return {
    step(ms = 16) {
      now += ms;
      const run = [...q.values()];
      q.clear();
      for (const fn of run) fn(now);
    },
    restore: () => ([globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = real),
  };
};
// One mounted panel with stepped frames: the row's parts, and every value a listener heard.
const stage = async (schema, opts) => {
  const f = frames();
  const p = await mount(schema, opts);
  const row = p.el.querySelector(".twk-progress"),
    play = row.querySelector(".twk-progress-btn"),
    heard = [];
  p.on((v, k) => heard.push([k, v.p]));
  return {
    p,
    f,
    row,
    play,
    heard,
    track: row.querySelector(".twk-slider"),
    end: () => (p.destroy(), f.restore()),
  };
};

test("it is a slider with one button after it, and holds a number from 0 to 1", async () => {
  const { p, row, track, play, end } = await stage({
    p: { type: "progress" },
    q: { type: "progress", value: 0.25, loop: true },
  });
  assert.deepEqual(
    [...row.children].map((n) => n.className.split(" ")[0]),
    ["twk-slider-wrap", "twk-progress-btn"],
  );
  assert.equal(track.getAttribute("role"), "slider");
  assert.deepEqual([track.getAttribute("aria-valuemin"), track.getAttribute("aria-valuemax")], ["0", "1"]);
  assert.deepEqual(p.params, { p: 0, q: 0.25 });
  assert.equal(play.getAttribute("aria-label"), "Play");
  end();
});

test("play runs the value to 1 over `duration` and stops there; the button reads Pause while it runs", async () => {
  const { p, f, play, heard, track, end } = await stage({ p: { type: "progress", duration: 400 } });
  play.click();
  assert.equal(play.getAttribute("aria-label"), "Pause");
  assert.equal(play.title, "Pause");
  f.step(); // a play's first frame only starts its clock
  assert.equal(p.params.p, 0);
  f.step(100);
  close(p.params.p, 0.25, 1e-9, "100 of 400 ms");
  f.step(100);
  close(p.params.p, 0.5, 1e-9);
  assert.equal(track.getAttribute("aria-valuenow"), "0.5", "the track follows");
  assert.deepEqual(heard.at(-1)[0], "p", "each frame names the control");
  f.step(100);
  f.step(100);
  assert.equal(p.params.p, 1, "it ends on 1 exactly");
  assert.equal(play.getAttribute("aria-label"), "Play");
  const n = heard.length;
  f.step(100);
  assert.equal(heard.length, n, "and stays there");
  end();
});

test("a frame after a stall counts as one long frame, so a hidden tab's return is no jump", async () => {
  const { p, f, play, end } = await stage({ p: { type: "progress", duration: 1000 } });
  play.click();
  f.step();
  f.step(5000);
  close(p.params.p, 0.1, 1e-9, "100 ms of it");
  end();
});

test("at the end the button offers a replay, and play starts over; with `loop` a play wraps and keeps going", async () => {
  const mark = (b) => b.querySelector("path").getAttribute("d");
  const { p, f, play, heard, end } = await stage({ p: { type: "progress", value: 1, duration: 400, loop: true } });
  const replay = mark(play);
  p.set("p", 0.5);
  assert.notEqual(mark(play), replay, "off the end it is the play mark");
  p.set("p", 1);
  assert.equal(mark(play), replay, "and at the end the replay mark again");
  play.click();
  assert.equal(p.el.querySelector(".twk-slider").getAttribute("aria-valuenow"), "0", "back at the start");
  f.step();
  f.step(100);
  close(p.params.p, 0.25, 1e-9);
  f.step(100);
  f.step(100);
  f.step(100);
  f.step(100);
  close(p.params.p, 0.25, 1e-9, "past 1 and round to where it was");
  assert.equal(play.getAttribute("aria-label"), "Pause", "still playing");
  assert.ok(
    heard.every(([, v]) => v >= 0 && v < 1 + 1e-9),
    "never past 1",
  );
  end();
});

test("pause lands on a step, where the readout already is; a default duration is one second", async () => {
  const { p, f, play, track, end } = await stage({ p: { type: "progress", duration: "soon" } });
  play.click();
  f.step();
  f.step(77);
  close(p.params.p, 0.077, 1e-9, "a duration that is no number plays over 1000 ms");
  play.click();
  assert.equal(play.getAttribute("aria-label"), "Play");
  assert.equal(p.params.p, 0.08, "on the 0.01 grid");
  assert.equal(track.querySelector(".twk-slider-value").textContent, "0.08");
  f.step(100);
  assert.equal(p.params.p, 0.08, "and nothing moves it after");
  end();
});

test("a hand on the track ends the play: a press, a key, a typed value", async () => {
  const { p, f, play, track, end } = await stage({ p: { type: "progress", duration: 1000 } });
  const running = () => play.getAttribute("aria-label") === "Pause";
  play.click();
  f.step();
  f.step(100);
  track.dispatchEvent(ptr("pointerdown", { clientX: 0 }));
  assert.ok(!running(), "a press");
  track.dispatchEvent(ptr("pointerup", { clientX: 0 }));
  play.click();
  f.step();
  key(track, { key: "ArrowRight" });
  assert.ok(!running(), "a key");
  const was = p.params.p;
  f.step(100);
  assert.equal(p.params.p, was, "the value is the key's");
  end();
});

test("a write moves the playhead and leaves a play running; it clamps, and refuses what is no number", async () => {
  const { p, f, play, end } = await stage({ p: { type: "progress", duration: 1000 } });
  const warn = console.warn;
  console.warn = () => {};
  try {
    play.click();
    f.step();
    p.set("p", 0.5);
    assert.equal(p.params.p, 0.5);
    f.step(100);
    close(p.params.p, 0.6, 1e-9, "it plays on from there");
    play.click();
    p.set("p", 7);
    assert.equal(p.params.p, 1, "past the end clamps to it");
    p.set("p", "half");
    assert.equal(p.params.p, 1, "not a number: it keeps its own");
    p.reset("p");
    assert.equal(p.params.p, 0, "reset puts the playhead back");
    const readout = p.el.querySelector(".twk-progress .twk-slider-value");
    assert.ok(readout.matches(".twk-resettable"), "and its readout is what a hold resets, as on any slider");
  } finally {
    console.warn = warn;
  }
  end();
});

// Tuning while an animation loops is what `loop` is for: the frames going by must not hold the save or the undo step
// off, as an edit made every 16ms would.
test("a play's frames are not edits: a looping play holds up neither the save nor an undo step", async () => {
  const { p, f, play, end } = await stage(
    { p: { type: "progress", loop: true }, size: [10, 0, 100, 1] },
    { persist: "prog-live", undo: true },
  );
  // the loop running for `ms`, a frame every 16ms, past both debounces (150ms and 350ms)
  const run = async (ms) => {
    for (const until = Date.now() + ms; Date.now() < until;) {
      f.step();
      await new Promise((r) => setTimeout(r, 16));
    }
  };
  try {
    play.click();
    f.step();
    p.set("size", 20);
    await run(500);
    assert.equal(JSON.parse(localStorage.getItem("tw:prog-live")).values.size, 20, "saved, the play still running");
    p.set("size", 30);
    await run(500);
    assert.ok(p.params.p > 0 && play.getAttribute("aria-label") === "Pause", "still playing");
    p.undo();
    assert.equal(p.params.size, 20, "one step back is the last edit alone");
    p.undo();
    assert.equal(p.params.size, 10);
  } finally {
    end();
    localStorage.removeItem("tw:prog-live");
  }
});

test("off the page, disabled, or destroyed, a play stops where it is", async () => {
  const { p, f, play, heard, end } = await stage({
    on: true,
    p: { type: "progress", duration: 1000, disabled: (get) => !get("on") },
  });
  const running = () => play.getAttribute("aria-label") === "Pause";
  play.click();
  f.step();
  f.step(100);
  p.set("on", false); // the row's condition disables it
  f.step(100);
  assert.ok(!running(), "disabled");
  close(p.params.p, 0.1, 1e-9, "it kept its place");
  p.set("on", true);
  play.click();
  f.step();
  p.el.remove();
  f.step(100);
  assert.ok(!running(), "off the page");
  document.body.append(p.el);
  play.click();
  f.step();
  p.destroy();
  const n = heard.length;
  f.step(100);
  f.step(100);
  assert.equal(heard.length, n, "a destroyed panel's play is over");
  end();
});

test("randomize leaves a playhead alone, and markup builds one", async () => {
  const { p, end } = await stage({ p: { type: "progress", value: 0.3 }, n: [5, 0, 10, 1] });
  for (let i = 0; i < 5; i++) p.randomize();
  assert.equal(p.params.p, 0.3);
  end();
  const host = document.createElement("div");
  host.innerHTML = '<div data-twk="progress" data-label="Scrub" data-value="0.4" data-duration="250" data-loop></div>';
  document.body.append(host);
  await enhance(host);
  const row = host.querySelector(".twk-progress");
  assert.ok(row, 'data-twk="progress" builds the row');
  assert.equal(row.querySelector(".twk-slider").getAttribute("aria-valuenow"), "0.4");
  assert.equal(row.querySelectorAll(".twk-progress-btn").length, 1);
  assert.ok(row.querySelector(".twk-progress-btn").matches(".twk-gradient-tool"), "the gradient tool's button");
  host.remove();
});

test("the button is a square of the row's height, in the gradient tools' design", () => {
  const css = distCss();
  assert.match(css, /\.twk-progress-btn\{width:var\(--twk-row-height\)\}/);
  assert.match(css, /\.twk-progress>\.twk-slider-wrap\{[^}]*flex:1/, "the slider takes what the button leaves");
});
