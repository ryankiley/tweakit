/* Edges of single controls that a review turned up: a value pasted back as AGENTS.md says, markup that should read as
 * the schema does, a number written off its step, an interval past what a timer holds, a default that can't be read,
 * a plot past Number.MAX_VALUE, and a hole in a button group's list. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait, warnings } from "./_helpers.mjs";

const { tweaks, enhance } = await loadSingle();
const mount = async (schema) => {
  const p = tweaks("E", schema);
  document.body.append(p.el);
  await p.ready;
  return p;
};
const markup = async (html) => {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  await enhance(host);
  await wait(30);
  return [...host.querySelectorAll("[data-twk]")];
};
// a laid-out box, so a plot draws and a pad takes a press
const boxed = async (fn) => {
  const was = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    right: 200,
    bottom: 100,
    width: 200,
    height: 100,
    x: 0,
    y: 0,
  });
  try {
    return await fn();
  } finally {
    Element.prototype.getBoundingClientRect = was;
  }
};

test("a sides' tuned fields pasted beside its value win over its numbers and keep its unit", async () => {
  const p = await mount({ pad: { type: "sides", value: "1rem 2rem", top: 1.5, bottom: 1.5 } });
  try {
    assert.deepEqual({ ...p.params.pad }, { top: 1.5, right: 2, bottom: 1.5, left: 2, css: "1.5rem 2rem" });
  } finally {
    p.destroy();
  }
});

test("markup reads a plot's range as data-x-min, as every option flattens (data-xmin still works)", async () => {
  await boxed(async () => {
    for (const attrs of [
      'data-x-min="2" data-x-max="5" data-y-min="0" data-y-max="9"',
      'data-xmin="2" data-xmax="5"',
    ]) {
      const [h] = await markup(`<div data-twk="plot" data-label="P" data-expr="x" ${attrs}></div>`);
      // x from 2 to 5 holds no 0: the y-axis isn't drawn
      assert.equal(h.querySelectorAll(".twk-plot-axis")[1].style.display, "none", attrs);
    }
  });
});

test("markup builds a point's pad unless data-pad is false, and takes a bare data-invert-y as true", async () => {
  const [plain, off] = await markup(
    `<div data-twk="point" data-value="0,0" data-min="-1" data-max="1"></div><div data-twk="point" data-value="0,0" data-min="-1" data-max="1" data-pad="false"></div>`,
  );
  assert.ok(plain.querySelector(".twk-pad"), "no data-pad: a pad, as the schema's default");
  assert.ok(!off.querySelector(".twk-pad"), 'data-pad="false": none');
  await boxed(async () => {
    const [h] = await markup(`<div data-twk="point" data-value="0,0" data-min="-1" data-max="1" data-invert-y></div>`);
    const pad = h.querySelector(".twk-pad");
    pad.setPointerCapture = pad.releasePointerCapture = () => {};
    const ev = (t, b) =>
      Object.assign(new Event(t, { bubbles: true }), { pointerId: 1, button: 0, buttons: b, clientX: 50, clientY: 0 });
    pad.dispatchEvent(ev("pointerdown", 1));
    pad.dispatchEvent(ev("pointerup", 0));
    assert.equal(h._tw.ctrl.get().y, -1, "a press at the top is the min");
  });
});

test("markup takes a curve as a keyword or a cubic-bezier(), as the schema does", async () => {
  const hosts = await markup(
    `<div data-twk="cubicbezier" data-value="ease-in"></div><div data-twk="cubicbezier" data-value="cubic-bezier(0.1, 0.7, 0.3, 1)"></div><div data-twk="cubicbezier" data-value="0.1,0.7,0.3,1"></div><div data-twk="motion" data-curve="ease-out"></div>`,
  );
  assert.deepEqual(hosts[0]._tw.ctrl.get(), [0.42, 0, 1, 1]);
  assert.deepEqual(hosts[1]._tw.ctrl.get(), [0.1, 0.7, 0.3, 1]);
  assert.deepEqual(hosts[2]._tw.ctrl.get(), [0.1, 0.7, 0.3, 1]);
  assert.deepEqual(hosts[3]._tw.ctrl.get().curve, [0, 0, 0.58, 1], "a motion's data-curve");
});

test("a physics spring's fields show its values as written, and stay so until edited", async () => {
  const p = await mount({ s: { type: "spring", stiffness: 304.6, damping: 10.3, mass: 0.25 } });
  try {
    const shown = [...p.el.querySelectorAll(".twk-spring .twk-num")].map((i) => i.value);
    assert.deepEqual(shown, ["304.6", "10.3", "0.25"]);
    assert.deepEqual({ ...p.params.s }, { stiffness: 304.6, damping: 10.3, mass: 0.25 });
  } finally {
    p.destroy();
  }
});

test("a monitor interval past what a timer holds polls no faster than it asks", async () => {
  let n = 0;
  const p = await mount({ m: { type: "monitor", get: () => ++n, interval: 2 ** 31 } });
  try {
    n = 0;
    await wait(200);
    assert.ok(n <= 1, `${n} calls in 200 ms`);
  } finally {
    p.destroy();
  }
});

test("a box-shadow string it can't read says so, as sides does", async () => {
  const w = await warnings(async () => {
    const p = await mount({
      s: { type: "shadow", value: "0 4px 12px black" },
      ok: { type: "shadow", value: "0 4px 12px #0003" },
    });
    p.destroy();
  });
  assert.equal(w.filter((m) => /shadow "S": can’t read "0 4px 12px black"/.test(m)).length, 1, w.join("\n"));
  assert.equal(w.filter((m) => /shadow "Ok"/.test(m)).length, 0, "a readable one is quiet");
});

test("a plot whose values span more than Number.MAX_VALUE still draws, axis and all", async () => {
  await boxed(async () => {
    for (const expr of ["x * 1e307", "x * 1e308"]) {
      const p = await mount({ f: { type: "plot", expr } });
      await wait(30);
      try {
        assert.doesNotMatch(p.el.querySelector(".twk-plot-curve").getAttribute("d"), /NaN/, expr);
        assert.ok(Number.isFinite(+p.el.querySelector(".twk-plot-axis").getAttribute("y1")), `${expr}: the x-axis`);
      } finally {
        p.destroy();
      }
    }
  });
});

test("a null in a button group's list is skipped, not the whole group", async () => {
  const w = await warnings(async () => {
    const p = await mount({
      g: { type: "buttongroup", buttons: [{ label: "One", action: () => {} }, null, { label: "Two" }] },
    });
    assert.deepEqual(
      [...p.el.querySelectorAll(".twk-buttongroup-btn")].map((b) => b.textContent),
      ["One", "Two"],
    );
    p.destroy();
  });
  assert.deepEqual(w, []);
});
