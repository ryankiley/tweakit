/* undo.ts on its own: the history against a plain state object, no panel. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { bundle } from "./_bundle.mjs";
import { key, wait } from "./_helpers.mjs";

const { createUndo } = await bundle("src/tweaks/undo.ts");
const atPath = (o, path) => path.reduce((x, k) => (x == null ? undefined : x[k]), o);
// A state the history reads and writes, and the change hook a panel would call after each write.
// applySnapshot announces its write, as the panel's does, and `react` stands in for a host listener that changes
// another value when it hears one: the history has to tell its own writes, and what they set off, from edits.
const rig = (state, react = () => {}) => {
  let fire = () => {};
  const panel = document.createElement("div");
  document.body.append(panel);
  const h = createUndo(
    panel,
    () => JSON.parse(JSON.stringify(state)),
    (s) => {
      for (const k in s) state[k] = s[k];
      react();
      fire();
    },
    atPath,
    (t) => !!t?.matches?.("input"),
    (fn) => {
      fire = fn;
    },
  );
  h.arm();
  return {
    h,
    panel,
    edit: (k, v) => {
      state[k] = v;
      fire();
    },
  };
};

test("undo and redo walk the steps; an edit right before undo is its own step; a new edit drops the redo branch", () => {
  const state = { x: 1, y: "a" },
    { h, edit } = rig(state);
  edit("x", 2);
  h.flush();
  edit("x", 3); // the second edit is still in its debounce when undo runs
  h.undo();
  assert.equal(state.x, 2);
  h.undo();
  assert.equal(state.x, 1);
  h.undo();
  assert.equal(state.x, 1, "the base is as far back as it goes");
  h.redo();
  assert.equal(state.x, 2);
  edit("y", "b");
  h.flush();
  h.redo();
  assert.deepEqual(state, { x: 2, y: "b" }, "the edit dropped the redo of x = 3");
});

test("a write the history makes itself, and what it sets off, isn't a step", async () => {
  const state = { x: 1, heard: 0 },
    { h, edit } = rig(state, () => {
      state.heard++;
    });
  edit("x", 2);
  h.flush();
  h.undo();
  await wait(400); // past the debounce: a step queued here would drop the redo branch
  h.redo();
  assert.equal(state.x, 2, "redo still reaches 2");
});

// A host listener hears a step's write; an undo() or redo() it calls then (a validator taking back a value) mustn't take a
// step of its own: the history had not moved yet, so it applied the same step again, forever.
test("an undo or redo asked for while a step is being applied takes no step of its own", () => {
  const state = { x: 1 };
  let heard = 0,
    ask = () => {};
  const { h, edit } = rig(state, () => {
    if (++heard < 50) ask();
  });
  for (const v of [2, 3, 4]) {
    edit("x", v);
    h.flush();
  }
  ask = () => h.undo();
  h.undo();
  assert.equal(state.x, 3, "one undo is one step back");
  assert.equal(heard, 1, "and one write");
  ask = () => h.redo();
  h.redo();
  assert.equal(state.x, 4, "one redo is one step on");
  ask = () => {};
  h.undo();
  h.undo();
  assert.equal(state.x, 2, "the history still walks");
});

test("rewriting a value it already holds commits no step", () => {
  const state = { x: 1 },
    { h, edit } = rig(state);
  edit("x", 2);
  h.flush();
  edit("x", 2);
  h.flush();
  h.undo();
  assert.equal(state.x, 1, "one undo reaches the base");
});

test("patch writes a late restore into every step that still held the row's old value", () => {
  const state = { im: null, x: 1 },
    { h, edit } = rig(state);
  edit("x", 2);
  h.flush();
  h.patch(["im"], null, "data:image/png;base64,AAAA");
  state.im = "data:image/png;base64,AAAA";
  h.undo();
  assert.deepEqual(state, { im: "data:image/png;base64,AAAA", x: 1 }, "undo kept the restored image");
});

test("⌘Z and ⌘⇧Z belong to the panel while it's focused, and not inside an editable field", () => {
  const state = { x: 1 },
    { h, panel, edit } = rig(state);
  const field = document.createElement("input"),
    item = document.createElement("button");
  panel.append(field, item);
  edit("x", 2);
  h.flush();
  document.addEventListener("keydown", h.onKey);
  try {
    field.focus();
    assert.equal(key(field, { key: "z", metaKey: true }).defaultPrevented, false, "a field keeps its own undo");
    item.focus();
    assert.equal(key(item, { key: "z", metaKey: true }).defaultPrevented, true);
    assert.equal(state.x, 1);
    key(item, { key: "z", metaKey: true, shiftKey: true });
    assert.equal(state.x, 2, "⌘⇧Z redoes");
    item.blur();
    key(document.body, { key: "z", metaKey: true });
    assert.equal(state.x, 2, "unfocused, the page's ⌘Z is its own");
  } finally {
    document.removeEventListener("keydown", h.onKey);
    panel.remove();
  }
});
