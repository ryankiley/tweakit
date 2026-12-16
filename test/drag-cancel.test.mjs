/* A press the browser cancels mid-drag (it took the touch for a scroll or a system gesture) puts the value back, as
 * Escape does: the person never finished that drag. A release keeps it. jsdom lays out nothing, so each surface's rect
 * is stubbed. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, ptr } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
const box = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0 });
const mount = async (schema) => {
  const p = tweaks("Cancel", schema);
  document.body.append(p.el);
  await p.ready;
  return p;
};

test("a number's scrub: pointercancel puts the number back and ends the scrub; pointerup keeps it", async () => {
  const p = await mount({ n: { type: "number", value: 10, min: 0, max: 100, step: 1 } });
  try {
    const grab = p.el.querySelector(".twk-num-grab");
    grab.dispatchEvent(ptr("pointerdown", { clientX: 0, clientY: 0 }));
    grab.dispatchEvent(ptr("pointermove", { clientX: 15, clientY: 0 }));
    assert.equal(p.params.n, 25);
    grab.dispatchEvent(ptr("pointercancel", { buttons: 0 }));
    assert.equal(p.params.n, 10);
    assert.equal(grab.classList.contains("is-dragging"), false, "the scrub ended");

    grab.dispatchEvent(ptr("pointerdown", { clientX: 0, clientY: 0 }));
    grab.dispatchEvent(ptr("pointermove", { clientX: 5, clientY: 0 }));
    grab.dispatchEvent(ptr("pointerup", { buttons: 0 }));
    assert.equal(p.params.n, 15, "a release keeps what the drag set");
  } finally {
    p.destroy();
  }
});

test("an interval and a curve handle come back on pointercancel", async () => {
  const p = await mount({ span: [[20, 80], 0, 100, 1], ease: { type: "cubicbezier", value: [0.25, 0.1, 0.25, 1] } });
  try {
    const span = p.el.querySelector(".twk-interval");
    span.parentElement.getBoundingClientRect = box;
    span.dispatchEvent(ptr("pointerdown", { clientX: 10, clientY: 0 }));
    span.dispatchEvent(ptr("pointermove", { clientX: 5, clientY: 0 }));
    assert.deepEqual(p.params.span, [5, 80]);
    span.dispatchEvent(ptr("pointercancel", { buttons: 0 }));
    assert.deepEqual(p.params.span, [20, 80]);

    const graph = p.el.querySelector(".twk-bezier-graph"),
      handle = p.el.querySelector(".twk-bezier-handle");
    graph.getBoundingClientRect = () => ({ ...box(), width: 200, height: 200, right: 200, bottom: 200 });
    handle.dispatchEvent(ptr("pointerdown", { clientX: 100, clientY: 100 }));
    handle.dispatchEvent(ptr("pointermove", { clientX: 150, clientY: 40 }));
    assert.notDeepEqual(p.params.ease, [0.25, 0.1, 0.25, 1]);
    handle.dispatchEvent(ptr("pointercancel", { buttons: 0 }));
    assert.deepEqual(p.params.ease, [0.25, 0.1, 0.25, 1]);
  } finally {
    p.destroy();
  }
});
