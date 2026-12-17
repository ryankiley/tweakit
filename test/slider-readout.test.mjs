/* A slider's readout sits on its track, so one press has to mean one thing: a press on the readout that stays put is a
 * click and opens the editor, one that travels scrubs, and neither moves the value on the way down. The same on a
 * panel's slider, whose readout also carries the reset, and on one mounted alone. jsdom lays out nothing, so the rect
 * is stubbed. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait, ptr, key } from "./_helpers.mjs";

const { tweaks, mountControl } = await loadSingle();
const box = () => ({ left: 0, top: 0, width: 100, height: 32, right: 100, bottom: 32, x: 0, y: 0 });

// A 0–100 slider at 50, in a panel or alone: its parts, its value, and every value a listener heard.
const sliders = {
  "in a panel": async (schema = [50, 0, 100, 1]) => {
    const p = tweaks("Readout", { r: schema });
    document.body.append(p.el);
    await p.ready;
    const heard = [];
    p.on((params) => heard.push(params.r));
    return { root: p.el, get: () => p.params.r, heard, done: () => p.destroy() };
  },
  "mounted alone": async (schema = [50, 0, 100, 1]) => {
    const host = document.body.appendChild(document.createElement("div")),
      heard = [];
    const c = mountControl(host, schema, { key: "r", label: "R", onChange: (v) => heard.push(v) });
    await c.ready;
    return {
      root: host,
      get: c.get,
      heard,
      done: () => {
        c.destroy();
        host.remove();
      },
    };
  },
};
const parts = (root) => {
  const track = root.querySelector(".twk-slider"),
    readout = track.querySelector(".twk-slider-value");
  track.parentElement.getBoundingClientRect = box;
  return { track, readout, editor: () => root.querySelector(".twk-slider-input") };
};

for (const [where, make] of Object.entries(sliders)) {
  test(`${where}: a click on the readout opens the editor and moves nothing`, async () => {
    const s = await make();
    try {
      const { readout, editor } = parts(s.root);
      readout.dispatchEvent(ptr("pointerdown", { clientX: 95, clientY: 16 }));
      assert.equal(s.get(), 50, "the press didn't jump the slider to the readout's end of the track");
      readout.dispatchEvent(ptr("pointerup", { clientX: 95, clientY: 16, buttons: 0 }));
      readout.dispatchEvent(ptr("click", { clientX: 95, clientY: 16, buttons: 0 }));
      assert.ok(editor(), "no hover to wait out: the click opened the editor");
      assert.equal(s.get(), 50);
      assert.deepEqual(s.heard, [], "and nothing was emitted");
    } finally {
      s.done();
    }
  });

  test(`${where}: a press on the readout that travels scrubs, and its click opens nothing`, async () => {
    const s = await make();
    try {
      const { track, readout, editor } = parts(s.root);
      readout.dispatchEvent(ptr("pointerdown", { clientX: 95, clientY: 16 }));
      readout.dispatchEvent(ptr("pointermove", { clientX: 93, clientY: 16 }));
      assert.equal(s.get(), 50, "2px is still a click");
      readout.dispatchEvent(ptr("pointermove", { clientX: 60, clientY: 16 }));
      assert.equal(s.get(), 60, "past the threshold the value follows the pointer");
      assert.ok(track.classList.contains("is-active"));
      readout.dispatchEvent(ptr("pointerup", { clientX: 60, clientY: 16, buttons: 0 }));
      readout.dispatchEvent(ptr("click", { clientX: 60, clientY: 16, buttons: 0 })); // capture sends it to the readout
      assert.equal(editor(), null, "the drag's closing click isn't a click on the readout");
      assert.equal(s.get(), 60);
      // the next plain click is one again
      readout.dispatchEvent(ptr("pointerdown", { clientX: 95, clientY: 16 }));
      readout.dispatchEvent(ptr("pointerup", { clientX: 95, clientY: 16, buttons: 0 }));
      readout.dispatchEvent(ptr("click", { clientX: 95, clientY: 16, buttons: 0 }));
      assert.ok(editor(), "a later click still types");
    } finally {
      s.done();
    }
  });

  test(`${where}: a finger's tap on the readout may wander further than a mouse's click`, async () => {
    const s = await make();
    try {
      const { readout, editor } = parts(s.root);
      const touch = { pointerType: "touch" };
      readout.dispatchEvent(ptr("pointerdown", { clientX: 95, clientY: 16, ...touch }));
      readout.dispatchEvent(ptr("pointermove", { clientX: 89, clientY: 16, ...touch }));
      assert.equal(s.get(), 50, "6px under a finger is still a tap");
      readout.dispatchEvent(ptr("pointerup", { clientX: 89, clientY: 16, buttons: 0, ...touch }));
      readout.dispatchEvent(ptr("click", { clientX: 89, clientY: 16, buttons: 0, ...touch }));
      assert.ok(editor(), "so it opens the editor");
      key(editor(), { key: "Escape" });
      readout.dispatchEvent(ptr("pointerdown", { clientX: 95, clientY: 16, ...touch }));
      readout.dispatchEvent(ptr("pointermove", { clientX: 80, clientY: 16, ...touch }));
      assert.equal(s.get(), 80, "15px is a drag");
      readout.dispatchEvent(ptr("pointerup", { clientX: 80, clientY: 16, buttons: 0, ...touch }));
      assert.deepEqual(s.heard, [80]);
      // up or down is a scroll the browser is about to take: it moves nothing on the way
      readout.dispatchEvent(ptr("pointerdown", { clientX: 95, clientY: 16, ...touch }));
      readout.dispatchEvent(ptr("pointermove", { clientX: 96, clientY: 46, ...touch }));
      assert.equal(s.get(), 80);
      readout.dispatchEvent(ptr("pointercancel", { clientX: 96, clientY: 46, buttons: 0, ...touch }));
      assert.deepEqual(s.heard, [80], "nothing more was emitted");
    } finally {
      s.done();
    }
  });

  test(`${where}: a press on the readout taken back emits nothing and opens nothing`, async () => {
    const s = await make();
    try {
      const { track, readout, editor } = parts(s.root);
      // the browser takes a finger's press as a scroll
      readout.dispatchEvent(ptr("pointerdown", { clientX: 95, clientY: 16, pointerType: "touch" }));
      readout.dispatchEvent(ptr("pointercancel", { clientX: 95, clientY: 40, buttons: 0, pointerType: "touch" }));
      assert.deepEqual(s.heard, [], "a scroll that began on the readout emits nothing");
      // Escape mid-press
      readout.dispatchEvent(ptr("pointerdown", { clientX: 95, clientY: 16 }));
      assert.ok(key(track, { key: "Escape" }).defaultPrevented, "the Escape is the press's");
      readout.dispatchEvent(ptr("pointerup", { clientX: 95, clientY: 16, buttons: 0 }));
      readout.dispatchEvent(ptr("click", { clientX: 95, clientY: 16, buttons: 0 }));
      assert.equal(editor(), null, "its release isn't a click");
      assert.equal(s.get(), 50);
      assert.deepEqual(s.heard, []);
    } finally {
      s.done();
    }
  });

  test(`${where}: a click on a snap slider's readout leaves a default between notches as written`, async () => {
    const s = await make([2.5, 0, 5, 1]);
    try {
      const { track, readout, editor } = parts(s.root);
      readout.dispatchEvent(ptr("pointerdown", { clientX: 95, clientY: 16 }));
      readout.dispatchEvent(ptr("pointerup", { clientX: 95, clientY: 16, buttons: 0 }));
      await wait(60); // a spring left running would settle it on a notch
      assert.equal(s.get(), 2.5);
      assert.ok(!track.classList.contains("is-active"));
      readout.dispatchEvent(ptr("click", { clientX: 95, clientY: 16, buttons: 0 }));
      assert.ok(editor());
      assert.deepEqual(s.heard, []);
    } finally {
      s.done();
    }
  });
}

test("a hold on the readout resets, and the finger's drift after it scrubs nothing", async () => {
  const p = tweaks("Hold", { r: [50, 0, 100, 1] });
  document.body.append(p.el);
  await p.ready;
  try {
    p.set("r", 70);
    const { readout, editor } = parts(p.el);
    const touch = { pointerType: "touch" };
    readout.dispatchEvent(ptr("pointerdown", { clientX: 95, clientY: 16, ...touch }));
    await wait(540);
    assert.equal(p.params.r, 50, "the hold reset it");
    readout.dispatchEvent(ptr("pointermove", { clientX: 60, clientY: 16, ...touch }));
    assert.equal(p.params.r, 50, "the press ended with the reset");
    readout.dispatchEvent(ptr("pointerup", { clientX: 60, clientY: 16, buttons: 0, ...touch }));
    readout.dispatchEvent(ptr("click", { clientX: 60, clientY: 16, buttons: 0, ...touch }));
    assert.equal(editor(), null, "and its release opens no editor");
  } finally {
    p.destroy();
  }
});

test("a press on the track still jumps there, right up to the readout", async () => {
  const s = await sliders["in a panel"]();
  try {
    const { track, editor } = parts(s.root);
    track.dispatchEvent(ptr("pointerdown", { clientX: 80, clientY: 16 }));
    assert.equal(s.get(), 80);
    track.dispatchEvent(ptr("pointerup", { clientX: 80, clientY: 16, buttons: 0 }));
    track.dispatchEvent(ptr("click", { clientX: 80, clientY: 16, buttons: 0 }));
    assert.equal(editor(), null);
  } finally {
    s.done();
  }
});

test("the editor opens at the readout's own width, and widens only for text that needs more", async () => {
  const s = await sliders["mounted alone"]();
  const readout = s.root.querySelector(".twk-slider-value");
  readout.getBoundingClientRect = () => ({ ...box(), width: 15.5 });
  readout.dispatchEvent(new window.Event("click", { bubbles: true }));
  const input = s.root.querySelector(".twk-slider-input");
  // in px alone: counted in ch, the "." of "1.0" would open it wider than the pill
  assert.equal(input.style.width, "15.5px", "the hover's pill, not a wider field");
  input.value = "12345";
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.equal(input.style.width, "max(15.5px, 5ch)");
  s.done();
});

// Under a scaled or zoomed ancestor the rect is in screen px: half the pill under scale(0.5), which clipped the text.
test("under a scaled ancestor the editor opens at the pill's layout width, not its screen width", async () => {
  const s = await sliders["mounted alone"]();
  const readout = s.root.querySelector(".twk-slider-value");
  readout.getBoundingClientRect = () => ({ ...box(), width: 23.5 });
  Object.defineProperty(readout, "offsetWidth", { value: 47, configurable: true });
  readout.dispatchEvent(new window.Event("click", { bubbles: true }));
  assert.equal(s.root.querySelector(".twk-slider-input").style.width, "47px");
  s.done();
});
