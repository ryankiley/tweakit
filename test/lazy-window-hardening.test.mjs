/* The lazy window's edges (dist/tweaks/core.js, before `ready`): a destroy() from inside
 * the replay, a key that can't stringify, the toolbar's disabled triggers, a load queued
 * behind its save, and the global listeners the build registers. Each test needs a lazy
 * control the earlier tests did NOT load — once a chunk is registered the next panel
 * assembles synchronously and the window closes — so each uses its own type. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSplit, tick } from "./_helpers.mjs";

const { tweaks } = await loadSplit();
const click = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));

test("a destroy() from a listener mid-replay drops the rest of the queue and arms no save", async () => {
  localStorage.clear();
  const p = tweaks(
    "D",
    { x: [1, 0, 10, 1], s: { type: "spring", value: { stiffness: 100, damping: 12, mass: 1 } } },
    { persist: "lwh-destroy" },
  );
  document.body.append(p.el);
  p.on(() => p.destroy());
  p.set("x", 3);
  p.set("x", 5);
  await p.ready;
  await tick(250);
  assert.equal(p.params.x, 3, "the write behind the destroying listener never applied");
  assert.equal(localStorage.getItem("tw:lwh-destroy"), null, "no persist write landed after destroy()");
});

test("a key that can't stringify throws at the call; the panel still becomes ready with its toolbar live", async () => {
  const p = tweaks("K", { x: [1, 0, 10, 1], b: { type: "cubicbezier", value: [0.4, 0, 0.2, 1] } });
  document.body.append(p.el);
  assert.throws(() => p.set(Object.create(null), 1), TypeError);
  p.set("x", 5);
  await p.ready;
  assert.equal(p.params.x, 5, "the write queued after the bad one still applied");
  assert.equal(p.el.querySelector(".twk-toolbar-btn--reset").disabled, false, "the toolbar came live");
  p.destroy();
});

test("a queued call that throws costs only itself", async () => {
  // A throwing opts.onReset inside a queued reset() used to throw out of the replay: ready
  // rejected, the writes behind it were lost, and the toolbar stayed disabled for good.
  const errors = [];
  const err = console.error;
  console.error = (...a) => errors.push(String(a[0]));
  try {
    const p = tweaks(
      "T",
      {
        x: [1, 0, 10, 1],
        pt: {
          type: "point",
          components: [
            { key: "x", value: 0 },
            { key: "y", value: 0 },
          ],
        },
      },
      {
        onReset: () => {
          throw new Error("onReset boom");
        },
      },
    );
    document.body.append(p.el);
    p.set("x", 5);
    p.reset();
    p.set("x", 7);
    await p.ready;
    assert.equal(p.params.x, 7, "the write behind the throwing reset still applied");
    assert.equal(p.el.querySelector(".twk-toolbar-btn--reset").disabled, false, "the toolbar came live");
    assert.ok(
      errors.some((m) => m.includes("queued before ready failed")),
      "the throw was reported",
    );
    p.destroy();
  } finally {
    console.error = err;
  }
});

test("the disabled presets trigger stays inert to a synthetic click before ready", async () => {
  localStorage.clear();
  const p = tweaks(
    "I",
    { x: [1, 0, 10, 1], r: { type: "interval", value: [2, 8], min: 0, max: 10, step: 1 } },
    { persist: "lwh-inert" },
  );
  document.body.append(p.el);
  const presets = p.el.querySelector('[aria-label="Presets"]');
  assert.ok(presets.disabled);
  click(presets);
  await tick(30);
  assert.equal(presets.getAttribute("aria-expanded"), "false");
  assert.equal(document.querySelector("body > .twk-presets-menu.is-open"), null, "no menu opened on the unbuilt panel");
  await p.ready;
  click(presets);
  await tick(30);
  assert.ok(document.querySelector("body > .twk-presets-menu"), "after ready the same click opens it");
  p.destroy();
});

test("the undo keys release after a mount-then-unmount with no event while connected", async () => {
  const counts = { add: 0, remove: 0 };
  const add = document.addEventListener.bind(document),
    remove = document.removeEventListener.bind(document);
  document.addEventListener = (t, fn, o) => {
    if (t === "keydown") counts.add++;
    return add(t, fn, o);
  };
  document.removeEventListener = (t, fn, o) => {
    if (t === "keydown") counts.remove++;
    return remove(t, fn, o);
  };
  try {
    const host = document.createElement("div");
    document.body.append(host);
    const p = tweaks("U", { x: [1, 0, 10, 1], pl: { type: "plot", expr: "x" } }, { undo: true });
    host.append(p.el); // mounted before ready, as a host normally does
    await p.ready;
    host.remove(); // unmounted without destroy() — an SPA route change
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", metaKey: true, bubbles: true }));
    assert.equal(counts.add, 1, "the undo listener was registered once");
    assert.equal(counts.remove, 1, "and released on the first keydown after the panel left the document");
  } finally {
    document.addEventListener = add;
    document.removeEventListener = remove;
  }
});

test("a chunk that fails to load leaves the API inert instead of a silent sink", async () => {
  // Build against a copy of the split build whose color control is missing (its chunk is named for the gradient
  // editor it holds), so a panel that needs it can never assemble.
  const { mkdtemp, cp, readdir, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const dir = await mkdtemp(path.join(tmpdir(), "twk-broken-"));
  await cp(new URL("../dist/tweaks/", import.meta.url), dir, { recursive: true });
  for (const f of await readdir(dir)) if (/^gradient-.*\.js$/.test(f)) await rm(path.join(dir, f));
  const { tweaks: broken } = await import(path.join(dir, "core.js"));
  const errors = [];
  const err = console.error;
  console.error = (...a) => errors.push(a);
  try {
    const p = broken("Broken", { x: [1, 0, 10, 1], c: "#7c5cff" }, { persist: "lwh-broken" });
    document.body.append(p.el);
    p.set("x", 5);
    await assert.rejects(p.ready);
    assert.equal(p.savePreset("ghost"), false, "a save after the failure is refused, not pretended");
    p.set("x", 6);
    p.set("x", 7);
    assert.equal(p.params.x, undefined, "nothing applied and nothing queued");
    assert.equal(p.el.querySelector(".twk-toolbar-btn--reset").disabled, true, "the toolbar stays inert");
    assert.ok(
      errors.some((a) => String(a[0]).includes("failed to load")),
      "the failure is reported once on the console",
    );
    p.destroy();
  } finally {
    console.error = err;
    await rm(dir, { recursive: true, force: true });
  }
});

test("mountControl() and enhance() whose chunk fails: the handle takes nothing in, and the host is let go to retry", async () => {
  const { mkdtemp, cp, readdir, rename, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const dir = await mkdtemp(path.join(tmpdir(), "twk-broken-"));
  await cp(new URL("../dist/tweaks/", import.meta.url), dir, { recursive: true });
  const chunk = (await readdir(dir)).find((f) => /^interval-.*\.js$/.test(f));
  await rename(path.join(dir, chunk), path.join(dir, chunk + ".gone"));
  const { mountControl, enhance } = await import(path.join(dir, "core.js"));
  const err = console.error;
  console.error = () => {};
  const host = document.createElement("div"),
    box = document.createElement("div");
  box.innerHTML = '<div id="a" data-twk="interval" data-value="2,8" data-max="10"></div>';
  document.body.append(host, box);
  try {
    const heard = [];
    const c = mountControl(host, { type: "interval", value: [2, 8], max: 10 }, { onChange: (v) => heard.push(v) });
    await assert.rejects(c.ready);
    c.set([3, 4]);
    assert.deepEqual(c.get(), [2, 8], "inert, as a panel is then: no set() is taken in and lost");
    assert.equal(heard.length, 0);
    c.destroy();
    await enhance(box);
    const a = box.querySelector("#a");
    assert.equal(a.hasAttribute("data-twk-bound"), false, "the host is let go");
    await rename(path.join(dir, chunk + ".gone"), path.join(dir, chunk)); // the network is back
    await enhance(box);
    assert.ok(a.querySelector(".twk-interval"), "and binds on the next enhance()");
  } finally {
    console.error = err;
    host.remove();
    box.remove();
    await rm(dir, { recursive: true, force: true });
  }
});
