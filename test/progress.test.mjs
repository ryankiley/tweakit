/* The progress control — a playhead from 0 to 1: the slider's own row to scrub it, a button that plays it over
 * `duration` ms, with `loop` to wrap. Frames are stepped by hand here, so a play lands on exact numbers. Runs against the
 * built single-file bundle under jsdom. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, mounter, distCss, ptr, key, close, near, wait } from "./_helpers.mjs";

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
  assert.ok(close(p.params.p, 0.25, 1e-9), "100 of 400 ms");
  f.step(100);
  assert.ok(close(p.params.p, 0.5, 1e-9));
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
  assert.ok(close(p.params.p, 0.1, 1e-9), "100 ms of it");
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
  assert.ok(close(p.params.p, 0.25, 1e-9));
  f.step(100);
  f.step(100);
  f.step(100);
  f.step(100);
  assert.ok(close(p.params.p, 0.25, 1e-9), "past 1 and round to where it was");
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
  assert.ok(close(p.params.p, 0.077, 1e-9), "a duration that is no number plays over 1000 ms");
  play.click();
  assert.equal(play.getAttribute("aria-label"), "Play");
  assert.equal(p.params.p, 0.08, "on the 0.01 grid");
  assert.equal(track.querySelector(".twk-slider-value").textContent, "0.08");
  f.step(100);
  assert.equal(p.params.p, 0.08, "and nothing moves it after");
  end();
});

// A panel stops a readout's press where it lands (its hold-to-reset), so the play is ended on the way down: left
// running, each frame's write dropped the press, and the readout took no click and no scrub while a play ran.
test("a press on the readout ends the play too, in a panel: its click opens the editor and its drag scrubs", async () => {
  const { p, f, row, play, track, end } = await stage({ p: { type: "progress", duration: 4000, loop: true } });
  const readout = row.querySelector(".twk-slider-value"),
    running = () => play.getAttribute("aria-label") === "Pause",
    click = (n) => n.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
  for (const n of [readout, track]) n.setPointerCapture = n.releasePointerCapture = () => {};
  play.click();
  f.step();
  f.step(100);
  readout.dispatchEvent(ptr("pointerdown", { clientX: 50, clientY: 5 }));
  assert.ok(!running(), "the press ends the play");
  f.step();
  f.step(); // the frames a held button would have seen
  readout.dispatchEvent(ptr("pointerup", { clientX: 50, clientY: 5, buttons: 0 }));
  click(readout);
  const input = row.querySelector(".twk-slider-input");
  assert.ok(input, "and its click opens the editor");
  input.value = "0.5";
  key(input, { key: "Enter" });
  assert.equal(p.params.p, 0.5, "a typed value is the playhead");

  play.click();
  f.step();
  row.querySelector(".twk-slider-wrap").getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 28 });
  readout.dispatchEvent(ptr("pointerdown", { clientX: 180, clientY: 5 }));
  f.step();
  track.dispatchEvent(ptr("pointermove", { clientX: 150, clientY: 5 }));
  f.step();
  track.dispatchEvent(ptr("pointermove", { clientX: 20, clientY: 5 }));
  assert.ok(!running(), "a drag from it ends the play");
  assert.ok(close(p.params.p, 0.1, 1e-9), `and scrubs: the pointer is at 0.1, the playhead at ${p.params.p}`);
  track.dispatchEvent(ptr("pointerup", { clientX: 20, clientY: 5, buttons: 0 }));
  end();
});

test("a hand on the track ends the play: a press, a key", async () => {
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
    assert.ok(close(p.params.p, 0.6, 1e-9), "it plays on from there");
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

// Playing is no edit, to its last frame: a save, an undo step and changes() hold the playhead where a hand last put
// it, so a play neither costs the redo branch by ending nor is rewound by undoing something else.
test("a play is no edit: its end keeps the redo branch, and saves, undo and changes() hold where it rested", async () => {
  const { p, f, play, end } = await stage(
    { p: { type: "progress", duration: 400 }, size: [10, 0, 100, 1] },
    { persist: "prog-rest", undo: true },
  );
  const saved = () => JSON.parse(localStorage.getItem("tw:prog-rest")).values;
  try {
    p.set("size", 20);
    await new Promise((r) => setTimeout(r, 400)); // past the undo step's debounce
    p.undo();
    assert.equal(p.params.size, 10);
    play.click();
    f.step();
    for (let i = 0; i < 5; i++) f.step(100);
    assert.equal(p.params.p, 1, "played to the end");
    assert.equal(play.getAttribute("aria-label"), "Play", "and stopped");
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual(p.changes(), {}, "the end of a play is no change to bake");
    assert.equal(p.toJSON().values.p, 0, "nor a value to carry off");
    p.redo();
    assert.equal(p.params.size, 20, "and the redo branch is still there");

    // mid-play: another control's edits, then one undo
    p.set("p", 0);
    play.click();
    f.step();
    f.step(100);
    p.set("size", 30);
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(saved().p, 0, "saved mid-play, the playhead is where it rested");
    f.step(100);
    p.set("size", 40);
    await new Promise((r) => setTimeout(r, 400));
    const at = p.params.p;
    assert.ok(at > 0.4 && at < 1, `still playing, at ${at}`);
    p.undo();
    assert.equal(p.params.size, 30, "the undo is the other control's");
    assert.equal(p.params.p, at, "and the play isn't rewound by it");
    assert.equal(play.getAttribute("aria-label"), "Pause");

    // a pause is a hand on it: that is where it rests
    play.click();
    assert.equal(p.changes().p, p.params.p, "paused, the playhead is a value like any other");
  } finally {
    end();
    localStorage.removeItem("tw:prog-rest");
  }
});

// What carries the values off mid-play carries where each playhead rested, in a folder and on a tabs page too, and
// bringing that back is no write to a row still resting there: applied, it would rewind every play it reached.
test("fromJSON(toJSON()) mid-play neither rewinds a play nor ends it; a snapshot holding another value moves the playhead", async () => {
  const f = frames();
  const p = await mount({
    p: { type: "progress", duration: 1000, loop: true },
    card: { q: { type: "progress", value: 0.2, duration: 1000, loop: true } },
    tabs: { type: "tabs", pages: { Motion: { r: { type: "progress", value: 0.5, duration: 1000, loop: true } } } },
  });
  const plays = [...p.el.querySelectorAll(".twk-progress-btn")],
    at = () => [p.params.p, p.params.card.q, p.params.tabs.motion.r],
    playing = () => plays.map((b) => b.getAttribute("aria-label") === "Pause");
  try {
    for (const b of plays) b.click();
    f.step();
    f.step(100);
    near(at(), [0.1, 0.3, 0.6], "all three play");
    const state = p.toJSON();
    assert.deepEqual(state.values, { p: 0, card: { q: 0.2 }, tabs: { motion: { r: 0.5 } } }, "where each rested");
    assert.deepEqual(p.changes(), {}, "and none of them is a change");
    f.step(100);
    const was = at();
    p.fromJSON(state);
    assert.deepEqual(at(), was, "back in, it rewinds no playhead");
    assert.deepEqual(playing(), [true, true, true], "and ends no play");
    f.step(100);
    near(at(), [0.3, 0.5, 0.8], "each plays on from where it was");
    assert.deepEqual(p.toJSON().values, state.values, "still resting where they did");

    // a value other than where it rests is a write: the playhead goes there, and the play goes on from it
    p.fromJSON({ values: { p: 0.7, card: { q: 0.2 } } });
    assert.equal(p.params.p, 0.7, "the snapshot's value is the playhead");
    assert.ok(close(p.params.card.q, 0.5, 1e-9), "the row it agrees with is left playing");
    f.step(100);
    near(at(), [0.8, 0.6, 0.9], "and the moved one plays on from there");
    assert.deepEqual(playing(), [true, true, true]);
    assert.equal(p.toJSON().values.p, 0.7, "which is where it now rests");
  } finally {
    p.destroy();
    f.restore();
  }
});

test("a preset saved mid-play holds where the playhead rested, and loading it leaves the play alone", async () => {
  const { p, f, play, end } = await stage(
    { p: { type: "progress", duration: 1000, loop: true }, size: [10, 0, 100, 1] },
    { persist: "prog-preset" },
  );
  try {
    p.set("p", 0.3);
    play.click();
    f.step();
    f.step(100);
    p.set("size", 20);
    assert.ok(p.savePreset("mid"));
    assert.deepEqual(JSON.parse(localStorage.getItem("tw:prog-preset:presets")).presets.mid, { p: 0.3, size: 20 });
    f.step(100);
    p.set("size", 30);
    p.loadPreset("mid");
    assert.equal(p.params.size, 20, "the preset's other values land");
    assert.ok(close(p.params.p, 0.5, 1e-9), `and the play isn't rewound: the playhead is at ${p.params.p}`);
    assert.equal(play.getAttribute("aria-label"), "Pause");

    play.click();
    assert.equal(p.params.p, 0.5, "paused there");
    p.loadPreset("mid");
    assert.equal(p.params.p, 0.3, "at rest it is a value like any other, and the preset's is written");
  } finally {
    end();
    localStorage.removeItem("tw:prog-preset");
    localStorage.removeItem("tw:prog-preset:presets");
  }
});

test("a reset mid-play starts the playhead over and the play goes on: its default is what is saved, undone and redone", async () => {
  const { p, f, play, end } = await stage(
    { p: { type: "progress", duration: 1000, loop: true }, size: [10, 0, 100, 1] },
    { persist: "prog-reset", undo: true },
  );
  const running = () => play.getAttribute("aria-label") === "Pause";
  try {
    p.setMany({ p: 0.3, size: 20 });
    await wait(400); // past the undo step's debounce
    play.click();
    f.step();
    f.step(100);
    p.reset();
    assert.deepEqual({ ...p.params }, { p: 0, size: 10 }, "back at the start");
    assert.ok(running(), "and still playing");
    f.step(100);
    assert.ok(close(p.params.p, 0.1, 1e-9), "on from there");
    assert.deepEqual(p.changes(), {}, "the frames since the reset are no change");
    await wait(400);
    assert.deepEqual(JSON.parse(localStorage.getItem("tw:prog-reset")).values, { p: 0, size: 10 }, "nor saved");

    p.undo();
    assert.equal(p.params.size, 20, "undo takes the reset back");
    assert.equal(p.params.p, 0.3, "the playhead to where it rested before it");
    assert.ok(running());
    f.step(100);
    p.redo();
    assert.deepEqual({ ...p.params }, { p: 0, size: 10 }, "and redo is the reset again, not a frame that followed it");
    assert.ok(running());

    // one row's reset is the same write
    p.set("p", 0.6);
    f.step(100);
    p.reset("p");
    f.step(100);
    assert.ok(close(p.params.p, 0.1, 1e-9));
    assert.deepEqual(p.changes(), {});
  } finally {
    end();
    localStorage.removeItem("tw:prog-reset");
  }
});

test("a write mid-play is where the playhead rests: the save that follows holds it, and so does the one destroy() makes", async () => {
  const { p, f, play, end } = await stage(
    { p: { type: "progress", duration: 1000, loop: true }, size: [10, 0, 100, 1] },
    { persist: "prog-set" },
  );
  const stored = () => JSON.parse(localStorage.getItem("tw:prog-set")).values;
  try {
    play.click();
    f.step();
    f.step(100);
    p.set("p", 0.5);
    f.step(100);
    assert.ok(close(p.params.p, 0.6, 1e-9), "the play goes on from the write");
    await wait(200); // past the save's debounce
    assert.deepEqual(stored(), { p: 0.5, size: 10 }, "saved as written, not as the frame the save found");
    assert.deepEqual(p.changes(), { p: 0.5 });
    assert.equal(p.toJSON().values.p, 0.5);

    p.set("size", 20); // a save is owed
    f.step(100);
    p.destroy();
    assert.deepEqual(stored(), { p: 0.5, size: 20 }, "destroyed mid-play, its last save holds the same");
  } finally {
    end();
    localStorage.removeItem("tw:prog-set");
  }
});

// A frame can leave the value exactly where the pause then lands. The pause is still the edit: unsaid, the playhead
// would go on resting where it was before the play, with nothing saved.
test("a pause on the value its last frame left is still an edit: one notify, and it is saved", async () => {
  const { p, f, play, heard, end } = await stage({ p: { type: "progress", duration: 400 } }, { persist: "prog-pause" });
  try {
    play.click();
    f.step();
    f.step(100);
    assert.equal(p.params.p, 0.25, "a frame on a step");
    const n = heard.length;
    play.click();
    assert.deepEqual(heard.slice(n), [["p", 0.25]], "the pause is told once");
    assert.deepEqual(p.changes(), { p: 0.25 }, "and the playhead rests there");
    await wait(200);
    assert.equal(JSON.parse(localStorage.getItem("tw:prog-pause"))?.values.p, 0.25, "saved");

    play.click();
    f.step(); // the first frame only starts the clock
    play.click();
    assert.equal(heard.length, n + 1, "a pause that follows no frame moves nothing, and says nothing");
  } finally {
    end();
    localStorage.removeItem("tw:prog-pause");
  }
});

// The same at the end of a play, which is a frame too: a key that leaves the playhead at 1 is a hand on it.
test("after a play ends, a key that leaves the playhead at the end is an edit: it rests there", async () => {
  const { p, f, play, track, heard, end } = await stage({ p: { type: "progress", duration: 200 } });
  play.click();
  f.step();
  for (let i = 0; i < 3; i++) f.step(100);
  assert.equal(p.params.p, 1);
  assert.equal(play.getAttribute("aria-label"), "Play", "the play is over");
  const n = heard.length;
  key(track, { key: "End" });
  assert.deepEqual(heard.slice(n), [["p", 1]], "told once");
  assert.deepEqual(p.changes(), { p: 1 }, "and the end is where it rests");
  assert.equal(p.toJSON().values.p, 1);
  key(track, { key: "End" });
  assert.equal(heard.length, n + 1, "a second one moves nothing, and says nothing");
  end();
});

// Two tabs on one persist key: the other's save holds this playhead where it rested, as this tab's own would.
test("another tab's save mid-play doesn't rewind the play; one that moved the playhead there moves it here", async () => {
  const { p, f, play, end } = await stage(
    { p: { type: "progress", duration: 1000, loop: true }, size: [10, 0, 100, 1] },
    { persist: "prog-tab" },
  );
  const other = (values) => {
    const rec = JSON.stringify({ v: 1, values, defaults: { p: 0, size: 10 } });
    localStorage.setItem("tw:prog-tab", rec);
    window.dispatchEvent(new window.StorageEvent("storage", { key: "tw:prog-tab", newValue: rec }));
  };
  try {
    p.set("p", 0.4);
    play.click();
    f.step();
    f.step(100);
    other({ p: 0.4, size: 30 });
    assert.equal(p.params.size, 30, "the other tab's edit arrives");
    assert.ok(close(p.params.p, 0.5, 1e-9), `and the play isn't rewound: the playhead is at ${p.params.p}`);
    f.step(100);
    assert.ok(close(p.params.p, 0.6, 1e-9), "it plays on");
    other({ p: 0.9, size: 30 });
    assert.equal(p.params.p, 0.9, "a playhead moved there is moved here");
    assert.equal(play.getAttribute("aria-label"), "Pause", "under a play that goes on");
  } finally {
    end();
    localStorage.removeItem("tw:prog-tab");
  }
});

// Once a play has run to its end it isn't live, but its row still rests where the play started: a snapshot holding that
// value from another tab's save leaves the playhead at the end. (A restore of its own still moves it: see below.)
test("a play run to its end stays there through another tab's save that left it where it rests", async () => {
  const { p, f, play, end } = await stage(
    { p: { type: "progress", duration: 400, value: 0.2 }, size: [10, 0, 100, 1] },
    { persist: "prog-end" },
  );
  const other = (values) => {
    const rec = JSON.stringify({ v: 1, values, defaults: { p: 0.2, size: 10 } });
    localStorage.setItem("tw:prog-end", rec);
    window.dispatchEvent(new window.StorageEvent("storage", { key: "tw:prog-end", newValue: rec }));
  };
  try {
    play.click();
    f.step();
    for (let i = 0; i < 6; i++) f.step(100);
    assert.equal(p.params.p, 1, "the play ran to its end");
    other({ p: 0.2, size: 30 });
    assert.equal(p.params.size, 30, "the other tab's edit arrives");
    assert.equal(p.params.p, 1, "and the playhead stays at the end");
    other({ p: 0.5, size: 30 });
    assert.equal(p.params.p, 0.5, "one that moved it there moves it here");
  } finally {
    end();
    localStorage.removeItem("tw:prog-end");
  }
});

// The same with the playhead resting at its default, the usual case: the other tab's record leaves that row out as
// untuned, and the mirror put every such row back to its default, which started the play over at each save there.
test("another tab's save doesn't rewind a play that rests at its default either", async () => {
  const { p, f, play, end } = await stage(
    { p: { type: "progress", duration: 1000, loop: true }, size: [10, 0, 100, 1] },
    { persist: "prog-tab0" },
  );
  try {
    play.click();
    f.step();
    f.step(100);
    f.step(100);
    const rec = JSON.stringify({ v: 1, values: { p: 0, size: 20 }, defaults: { p: 0, size: 10 } });
    localStorage.setItem("tw:prog-tab0", rec);
    window.dispatchEvent(new window.StorageEvent("storage", { key: "tw:prog-tab0", newValue: rec }));
    assert.equal(p.params.size, 20, "the other tab's edit arrives");
    assert.ok(close(p.params.p, 0.2, 1e-9), `and the playhead is where the play had it: ${p.params.p}`);
  } finally {
    end();
    localStorage.removeItem("tw:prog-tab0");
  }
});

// Where a play rested shields only a play that is running. Once it has ended (or been stopped by its row turning
// disabled), a restore is a write like any other: fromJSON, a preset or another tab put the playhead where it says.
test("once a play has stopped, a restore moves the playhead, and fromJSON(toJSON()) leaves params as toJSON() says", async () => {
  const { p, f, play, end } = await stage(
    { p: { type: "progress", duration: 300 }, size: [10, 0, 100, 1] },
    { persist: "prog-stop" },
  );
  try {
    play.click();
    f.step();
    for (let i = 0; i < 4; i++) f.step(100);
    assert.equal(play.getAttribute("aria-label"), "Play", "the play is over");
    assert.equal(p.params.p, 1);
    p.fromJSON(p.toJSON());
    assert.equal(p.params.p, p.toJSON().values.p, "the round trip leaves params as toJSON() has them");
    assert.equal(p.params.p, 0, "where the play rested");
    p.savePreset("one");
    p.set("p", 0.6);
    p.loadPreset("one");
    for (let i = 0; i < 60 && p.params.p !== 0; i++) await wait(20);
    assert.equal(p.params.p, 0, "a preset moves it too");

    // stopped by its row turning disabled: no play runs, so a restore lands
    p.el.querySelector(".twk-progress").classList.add("is-disabled");
    play.click();
    f.step();
    f.step(100);
    f.step(16); // the frame that finds the row disabled
    assert.equal(play.getAttribute("aria-label"), "Play", "a disabled row stops the play");
    p.fromJSON({ values: { p: 0 } });
    assert.equal(p.params.p, 0);
  } finally {
    end();
    localStorage.removeItem("tw:prog-stop");
    localStorage.removeItem("tw:prog-stop:presets");
  }
});

// A write the control refuses is no edit: it leaves where the play rested as it was, and a save holds that. A write
// that lands on the frame the play had reached is an edit: it is where the value rests now, so it is told and saved.
test("mid-play, a refused write leaves where the play rested; one that lands on the current frame is an edit", async () => {
  const { p, f, play, heard, end } = await stage({ p: { type: "progress", duration: 1000 }, size: [10, 0, 100, 1] });
  const quiet = console.warn;
  console.warn = () => {};
  try {
    play.click();
    f.step();
    f.step(200);
    const n = heard.length;
    p.set("p", "junk");
    p.setMany({ p: NaN });
    assert.deepEqual(p.changes(), {}, "refused, it still rests at 0");
    assert.equal(p.toJSON().values.p, 0);
    const at = p.params.p;
    assert.equal(p.set("p", at), undefined);
    assert.deepEqual(heard.slice(n), [["p", at]], "a write on the frame is told once");
    assert.deepEqual(p.changes(), { p: at }, "and rests there");
  } finally {
    console.warn = quiet;
    end();
  }
});

test("a play's own frame written back mid-play stays where it is, though it's off the scrubber's grid", async () => {
  const { p, f, play, end } = await stage({ p: { type: "progress", duration: 1000 } });
  try {
    play.click();
    f.step();
    f.step(37);
    const at = p.params.p;
    assert.ok(Math.abs(at * 100 - Math.round(at * 100)) > 1e-6, "the frame is between steps");
    p.set("p", at);
    assert.equal(p.params.p, at, "not rounded onto a step");
    assert.deepEqual(p.changes(), { p: at }, "and it rests there, as any write does");
  } finally {
    end();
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
  assert.ok(close(p.params.p, 0.1, 1e-9), "it kept its place");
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
