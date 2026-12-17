/* A popover rides with its row while the page scrolls: it keeps the offset place() chose
 * on open (no re-flip, no re-clamp, so it never drifts off its row as the row nears a
 * viewport edge), and closes once the row has scrolled out of view. A resize re-places.
 * jsdom lays out nothing, so the trigger's rect is stubbed and the pop sizes from its fallbacks. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait, ptr } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
// Where a row is on the page. A color's pane is placed against its row, whose button is only part of it, so both get
// the rect; every other pane is placed against its button.
const rowAt = (trigger, rectOf) => {
  for (const n of [trigger, trigger.closest(".twk-color")]) if (n) n.getBoundingClientRect = rectOf;
};
const rect = (top, left = 50, w = 200, h = 32) => ({
  top,
  left,
  width: w,
  height: h,
  bottom: top + h,
  right: left + w,
  x: left,
  y: top,
  toJSON() {},
});

test("a scroll carries the popover with its row; the row leaving the viewport closes it", async () => {
  const p = tweaks("F", { tint: "#ff0000" });
  document.body.append(p.el);
  await p.ready;
  const root = p.el.querySelector(".twk-color"),
    trigger = root.querySelector(".twk-trigger");
  let r = rect(100);
  rowAt(trigger, () => r);
  trigger.click();
  await wait(60);
  const pop = document.body.querySelector(".twk-color-pop.is-open");
  assert.ok(pop, "open");
  assert.equal(pop.style.top, "138px", "placed under the row: bottom 132 + gap 6");
  assert.equal(pop.style.left, "50px");
  r = rect(60);
  window.dispatchEvent(new window.Event("scroll")); // the page scrolled 40px
  assert.equal(pop.style.top, "98px", "moved with the row by exactly the scroll");
  // the row is at the very top; the pop would once have re-clamped itself to the top edge and drifted off the row
  r = rect(2);
  window.dispatchEvent(new window.Event("scroll"));
  assert.equal(pop.style.top, "40px", "still glued, even though a fresh placement would have moved it");
  r = rect(-20);
  window.dispatchEvent(new window.Event("scroll")); // row partly out (bottom 12): still attached
  assert.ok(root.classList.contains("is-open"), "a row still partly in view keeps its pop");
  // a resize re-places from scratch: 282 + 12 no longer fits below (768 - 512), so it flips above
  r = rect(480);
  window.dispatchEvent(new window.Event("resize"));
  assert.equal(pop.style.top, "192px", "resize re-placed, above the row: 480 - 282 - 6");
  r = rect(-100);
  window.dispatchEvent(new window.Event("scroll")); // bottom -68: gone
  assert.ok(!root.classList.contains("is-open"), "the row scrolled out of view closes its pop");
  await wait(230);
  assert.ok(!pop.isConnected, "and the node is removed after the fade");
  p.destroy();
});

test("a row scrolled out of a floating panel closes its pop, though it's still in the viewport", async () => {
  const p = tweaks("FS", { tint: "#0000ff" }, { floating: { x: 16, y: 16 } });
  document.body.append(p.el);
  await p.ready;
  const root = p.el.querySelector(".twk-color"),
    trigger = root.querySelector(".twk-trigger");
  p.el.getBoundingClientRect = () => rect(60, 16, 236, 300); // the scrolling panel shows 60..360
  let r = rect(100);
  rowAt(trigger, () => r);
  trigger.click();
  await wait(60);
  // partly past the panel's top edge (bottom 72): still attached
  r = rect(40);
  p.el.dispatchEvent(new window.Event("scroll"));
  assert.ok(root.classList.contains("is-open"), "a row still partly in the panel keeps its pop");
  r = rect(10);
  p.el.dispatchEvent(new window.Event("scroll")); // bottom 42, above the panel's top: scrolled out
  assert.ok(!root.classList.contains("is-open"), "the row left the panel's view: its pop closes");
  p.destroy();
});

test("an inner scroller's scroll (capture) is heard too, and a hidden row closes", async () => {
  const p = tweaks("F", { tint: "#00ff00" });
  const box = document.createElement("div");
  box.append(p.el);
  document.body.append(box);
  await p.ready;
  const root = p.el.querySelector(".twk-color"),
    trigger = root.querySelector(".twk-trigger");
  let r = rect(300);
  rowAt(trigger, () => r);
  trigger.click();
  await wait(60);
  const pop = document.body.querySelector(".twk-color-pop.is-open");
  assert.ok(pop, "open");
  // a scroll event that doesn't bubble, from an element: capture on window sees it
  r = rect(250);
  box.dispatchEvent(new window.Event("scroll"));
  assert.equal(pop.style.top, "288px");
  // the row went display:none (a tab switch, a collapsed folder)
  r = rect(0, 0, 0, 0);
  box.dispatchEvent(new window.Event("scroll"));
  assert.ok(
    !root.classList.contains("is-open"),
    "a zero-rect row closes rather than parking its pop in the viewport corner",
  );
  p.destroy();
  box.remove();
});

test("a list records the side it opened on and its height, so its entrance grows out of the trigger", async () => {
  const p = tweaks("S", { pick: ["a", "b", "c"] });
  document.body.append(p.el);
  await p.ready;
  const trigger = p.el.querySelector(".twk-select-trigger");
  let r = rect(100);
  rowAt(trigger, () => r);
  trigger.click();
  await wait(60);
  const pop = document.body.querySelector(".twk-select-dropdown.is-open");
  assert.ok(pop, "open");
  assert.equal(pop.dataset.side, "below");
  assert.equal(pop.style.getPropertyValue("--twk-pop-h"), "200", "jsdom has no layout, so the list's fallback height");
  assert.equal(pop.style.transition, "", "the transition-free placement handed the transition back");
  trigger.click();
  await wait(230);
  r = rect(700);
  trigger.click();
  await wait(60); // 200 + 12 doesn't fit under 732 in a 768 viewport
  assert.equal(pop.dataset.side, "above", "flipped above the trigger");
  p.destroy();
});

test("a popover reopened as it fades out stays where it is and turns around; only its last close removes it", async () => {
  const p = tweaks("R", { pick: ["a", "b"] });
  document.body.append(p.el);
  await p.ready;
  const trigger = p.el.querySelector(".twk-select-trigger");
  rowAt(trigger, () => rect(100));
  trigger.click();
  await wait(60);
  const pop = document.body.querySelector(".twk-select-dropdown.is-open");
  assert.ok(pop, "open");
  trigger.click();
  await wait(60); // closing, 60ms into the fade
  const append = document.body.appendChild;
  let moved = 0;
  document.body.appendChild = function (n) {
    if (n === pop) moved++;
    return append.call(this, n);
  };
  try {
    trigger.click();
  } finally {
    document.body.appendChild = append;
  }
  assert.equal(moved, 0, "not moved, which would drop its running transition");
  await wait(200);
  assert.ok(pop.isConnected && pop.classList.contains("is-open"), "the first close's removal didn't fire");
  trigger.click();
  await wait(100);
  assert.ok(pop.isConnected, "a close fades out in full");
  await wait(140);
  assert.ok(!pop.isConnected, "then the node goes");
  p.destroy();
});

test("an editor's pane takes its trigger's width, as the list's does, and the same gap below it", async () => {
  const p = tweaks("M", { tint: "#7C5CFF", pick: ["a", "b"] });
  document.body.append(p.el);
  await p.ready;
  for (const sel of [".twk-color .twk-trigger", ".twk-select-trigger"]) {
    const trigger = p.el.querySelector(sel);
    rowAt(trigger, () => rect(100, 50, 300));
    trigger.click();
    await wait(60);
    const pop = document.body.querySelector(".twk-portal.is-open");
    assert.equal(pop.style.width, "300px", `${sel}: matched`);
    assert.equal(pop.style.top, "138px", `${sel}: 6px under the 132 bottom`);
    trigger.click();
    await wait(230);
  }
  p.destroy();
});

test("a pane held at its floor by a nested folder's narrower row keeps the row's right edge and grows left", async () => {
  const p = tweaks("N", { tint: "#7C5CFF" });
  document.body.append(p.el);
  await p.ready;
  const trigger = p.el.querySelector(".twk-color .twk-trigger");
  rowAt(trigger, () => rect(100, 50, 236));
  trigger.click();
  await wait(60);
  const pop = document.body.querySelector(".twk-color-pop.is-open");
  trigger.click();
  await wait(230);
  // jsdom has no min-width
  Object.defineProperty(pop, "offsetWidth", {
    get: () => Math.max(236, parseFloat(pop.style.width) || 0),
    configurable: true,
  });
  rowAt(trigger, () => rect(100, 70, 216)); // two folders in: 20px of indent
  trigger.click();
  await wait(60);
  assert.equal(pop.style.left, "50px", "right edge on the row's (286), so the pane spans the panel's 50–286");
  trigger.click();
  await wait(230);
  rowAt(trigger, () => rect(100, 50, 300));
  trigger.click();
  await wait(60);
  assert.equal(pop.style.left, "50px", "a row the pane can match starts at its left edge as before");
  p.destroy();
});

test("Escape in a field with a typed edit puts it back and stops; the next closes the pane, and neither reaches the host", async () => {
  const p = tweaks("E", { drop: { type: "shadow", x: 0, y: 4, blur: 12, spread: 0, color: "#00000066" } });
  document.body.append(p.el);
  await p.ready;
  let host = 0;
  const onHost = (e) => {
    if (e.key === "Escape") host++;
  };
  window.addEventListener("keydown", onHost);
  const esc = (t) =>
    t.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  try {
    const trigger = p.el.querySelector(".twk-shadow .twk-trigger");
    rowAt(trigger, () => rect(100));
    trigger.click();
    await wait(60);
    const pop = document.body.querySelector(".twk-color-pop.is-open"),
      field = pop.querySelector("input");
    const kept = field.value;
    field.focus();
    field.value = "40";
    field.dispatchEvent(new window.Event("input", { bubbles: true }));
    esc(field);
    assert.equal(field.value, kept, "the typed edit is put back");
    assert.ok(pop.classList.contains("is-open"), "and the pane stays");
    esc(field);
    assert.ok(!pop.classList.contains("is-open"), "the second Escape closes it");
    assert.equal(p.params.drop.x, 0, "nothing was committed");
    assert.equal(host, 0, "and the host heard neither");
  } finally {
    window.removeEventListener("keydown", onHost);
    p.destroy();
  }
});

test("a pane drags by its edge and keeps that offset while open; a press on its parts doesn't move it; reopening puts it back", async () => {
  const p = tweaks("D", { tint: "#7C5CFF" });
  document.body.append(p.el);
  await p.ready;
  const trigger = p.el.querySelector(".twk-color .twk-trigger");
  let r = rect(100);
  rowAt(trigger, () => r);
  // an open pane's frame watchdog would keep a failed run alive
  try {
    trigger.click();
    await wait(60);
    const pop = document.body.querySelector(".twk-color-pop.is-open");
    pop.setPointerCapture = () => {};
    const at = () => [pop.style.left, pop.style.top];
    assert.deepEqual(at(), ["50px", "138px"]);
    const drag = (target, dx, dy) => {
      target.dispatchEvent(ptr("pointerdown", { clientX: 60, clientY: 140 }));
      pop.dispatchEvent(ptr("pointermove", { clientX: 60 + dx, clientY: 140 + dy }));
      pop.dispatchEvent(ptr("pointerup", { clientX: 60 + dx, clientY: 140 + dy, buttons: 0 }));
    };
    drag(pop, 200, 100);
    assert.deepEqual(at(), ["250px", "238px"], "moved by the drag");
    drag(pop.querySelector(".twk-color-body"), 50, 50);
    assert.deepEqual(at(), ["250px", "238px"], "a press on the picker's parts never moves it");
    drag(pop, 2, 1);
    assert.deepEqual(at(), ["250px", "238px"], "under 4px is a press, not a move");
    pop.dispatchEvent(ptr("pointerdown", { clientX: 60, clientY: 140 }));
    pop.dispatchEvent(ptr("lostpointercapture", {}));
    pop.dispatchEvent(ptr("pointermove", { clientX: 160, clientY: 240 }));
    assert.deepEqual(at(), ["250px", "238px"], "a lost capture ends the press: a later move carries nothing");
    r = rect(60);
    window.dispatchEvent(new window.Event("scroll"));
    assert.deepEqual(at(), ["250px", "198px"], "a scroll carries it at its new offset from the row");
    window.dispatchEvent(new window.Event("resize"));
    assert.deepEqual(at(), ["250px", "198px"], "a resize keeps it where it was moved to");
    trigger.click();
    await wait(230);
    r = rect(100);
    trigger.click();
    await wait(60);
    assert.deepEqual(at(), ["50px", "138px"], "the next open is under the row again");
  } finally {
    p.destroy();
  }
});

test("Escape hands focus back to the row as the pane was opened: quietly after a click, ringed after a key", async () => {
  const p = tweaks("F", { pick: ["a", "b"] });
  document.body.append(p.el);
  await p.ready;
  try {
    const trigger = p.el.querySelector(".twk-select-trigger");
    rowAt(trigger, () => rect(100));
    const calls = [];
    const focus = trigger.focus.bind(trigger);
    trigger.focus = (o) => {
      calls.push(o);
      focus(o);
    };
    const esc = () =>
      document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    trigger.dispatchEvent(ptr("pointerdown", {}));
    trigger.click();
    await wait(60);
    esc();
    assert.deepEqual(calls.at(-1), { focusVisible: false, preventScroll: true }, "opened by a click: no ring");
    await wait(230);
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    trigger.click();
    await wait(60);
    esc();
    assert.deepEqual(
      calls.at(-1),
      { focusVisible: true, preventScroll: true },
      "opened from the keyboard: the ring shows where focus went",
    );
  } finally {
    p.destroy();
  }
});

test("a list's dropdown doesn't move: it's a menu that closes on a pick", async () => {
  const p = tweaks("L", { pick: ["a", "b"] });
  document.body.append(p.el);
  await p.ready;
  try {
    const trigger = p.el.querySelector(".twk-select-trigger");
    rowAt(trigger, () => rect(100));
    trigger.click();
    await wait(60);
    const dd = document.body.querySelector(".twk-select-dropdown.is-open");
    dd.setPointerCapture = () => {};
    const at = [dd.style.left, dd.style.top];
    dd.dispatchEvent(ptr("pointerdown", { clientX: 52, clientY: 140 }));
    dd.dispatchEvent(ptr("pointermove", { clientX: 252, clientY: 240 }));
    dd.dispatchEvent(ptr("pointerup", { clientX: 252, clientY: 240, buttons: 0 }));
    assert.deepEqual([dd.style.left, dd.style.top], at);
  } finally {
    p.destroy();
  }
});

test("a pane that changes size while open holds its top edge, and moves only to stay on screen", async () => {
  const observed = [];
  globalThis.ResizeObserver = window.ResizeObserver = class {
    constructor(cb) {
      this.cb = cb;
      observed.push(this);
    }
    observe() {}
    disconnect() {
      this.off = true;
    }
  };
  const p = tweaks("Z", { tint: "#7C5CFF" });
  document.body.append(p.el);
  await p.ready;
  try {
    // near the bottom of a 768 window: it opens above, at its fallback 282
    const trigger = p.el.querySelector(".twk-color .twk-trigger");
    rowAt(trigger, () => rect(600));
    trigger.click();
    await wait(60);
    const pop = document.body.querySelector(".twk-color-pop.is-open"),
      ro = observed.at(-1),
      top = `${600 - 282 - 6}px`;
    assert.equal(pop.style.top, top, "above its row");
    let h = 370;
    Object.defineProperty(pop, "offsetHeight", { get: () => h, configurable: true });
    ro.cb();
    assert.equal(pop.style.top, top, "grown, its top edge is where it was: the switch stays under the pointer");
    h = 282;
    ro.cb();
    assert.equal(pop.style.top, top, "and shrunk");
    h = 500;
    ro.cb();
    assert.equal(pop.style.top, `${768 - 500 - 6}px`, "too tall for the room under it, it slides up by what it must");
    trigger.click();
    await wait(10);
    assert.ok(ro.off, "closing lets go of the observer");
  } finally {
    p.destroy();
    delete globalThis.ResizeObserver;
    delete window.ResizeObserver;
  }
});

test("a color's pane opens on a side with room for a gradient, so switching to one never flips it", async () => {
  // 768 tall: under a row at 400 there is room for one color's pane (282) and not for a gradient's (370)
  const p = tweaks("Side", { tint: "#7C5CFF", only: { type: "color", value: "#7C5CFF", gradient: false } });
  document.body.append(p.el);
  await p.ready;
  try {
    const [tint, only] = p.el.querySelectorAll(".twk-color > .twk-trigger");
    for (const t of [tint, only]) rowAt(t, () => rect(400));
    tint.click();
    await wait(60);
    assert.equal(document.body.querySelector(".twk-color-pop.is-open").style.top, `${400 - 282 - 6}px`, "above");
    only.click();
    await wait(60);
    const pop = document.body.querySelector(".twk-color-pop.is-open");
    assert.equal(pop.style.top, `${432 + 6}px`, "a color that is never a gradient needs no such room: below");
  } finally {
    p.destroy();
  }
});

test("a pane follows its row when the row moves with no scroll, and closes when the row is hidden", async () => {
  const p = tweaks("Moved", { tint: "#00aa00" });
  document.body.append(p.el);
  await p.ready;
  const root = p.el.querySelector(".twk-color"),
    trigger = root.querySelector(".twk-trigger");
  let r = rect(100);
  rowAt(trigger, () => r);
  trigger.click();
  await wait(60);
  const pop = document.body.querySelector(".twk-color-pop.is-open");
  assert.equal(pop.style.top, "138px");
  r = rect(160, 80); // a folder above opened: the row moved down 60 and right 30, no scroll
  await wait(60);
  assert.equal(pop.style.top, "198px", "the pane came along");
  assert.equal(pop.style.left, "80px");
  // A press scales the row a touch, and its rect with it: the pane holds still through the press and its release.
  const matches = trigger.matches;
  trigger.matches = (sel) => sel === ":active" || matches.call(trigger, sel);
  r = rect(161, 82);
  await wait(60);
  assert.equal(pop.style.top, "198px", "a pressed row doesn't carry its pane");
  assert.equal(pop.style.left, "80px");
  trigger.matches = matches;
  r = rect(160, 80); // released: back where it was
  await wait(360);
  assert.equal(pop.style.top, "198px");
  r = rect(180, 80); // and a real move after it is followed again
  await wait(60);
  assert.equal(pop.style.top, "218px");
  r = rect(0, 0, 0, 0); // the row was hidden
  await wait(60);
  assert.ok(!root.classList.contains("is-open"), "a hidden row closes its pane");
  await wait(230);
  p.destroy();
});
