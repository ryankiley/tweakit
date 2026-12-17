/* onLive (shared.ts) releases a global listener on the first event after its owner has
 * LEFT the document — which it can only tell apart from "not mounted yet" once it has seen
 * the owner connected. A host appends a panel right after building it, before any event
 * can arrive, so the mount is noted a frame later; without that, a panel appended and then
 * unmounted without destroy() (an SPA route change) with no event in between kept every
 * control's resize listener for the page's life. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle } from "./_helpers.mjs";

const { tweaks, mountControl } = await loadSingle();
const frame = () => new Promise((r) => setTimeout(r, 40));

test("a listener registered before the mount still releases after an unmount with no event in between", async () => {
  const counts = { add: 0, remove: 0 };
  const add = window.addEventListener.bind(window),
    remove = window.removeEventListener.bind(window);
  window.addEventListener = (t, fn, o) => {
    if (t === "resize") counts.add++;
    return add(t, fn, o);
  };
  window.removeEventListener = (t, fn, o) => {
    if (t === "resize") counts.remove++;
    return remove(t, fn, o);
  };
  try {
    const host = document.createElement("div");
    document.body.append(host);
    const p = tweaks("Slider", { x: [1, 0, 10, 1] }); // the slider registers its resize listener while still detached
    host.append(p.el);
    await frame(); // the mount is noted next frame
    host.remove(); // unmounted without destroy(), no resize while connected
    window.dispatchEvent(new window.Event("resize"));
    assert.ok(counts.add >= 1, "the slider registered a resize listener");
    assert.equal(counts.remove, counts.add, "every resize listener released on the first event after the unmount");
  } finally {
    window.addEventListener = add;
    window.removeEventListener = remove;
  }
});

test("an event before the mount is still skipped, not fatal", async () => {
  const p = tweaks("Early", { x: [1, 0, 10, 1] });
  window.dispatchEvent(new window.Event("resize")); // never mounted yet: ignored
  document.body.append(p.el);
  await frame();
  const track = p.el.querySelector(".twk-slider");
  window.dispatchEvent(new window.Event("resize"));
  assert.ok(track.isConnected, "the panel is live and the listener still bound");
  p.destroy();
});

test("a destroy() within a frame of the build still releases the controls' window listeners", async () => {
  // Track the listeners by identity: panels earlier tests destroyed release theirs on these
  // same resize events, which a bare count would mistake for ours.
  const added = new Set(),
    removed = new Set();
  const add = window.addEventListener.bind(window),
    remove = window.removeEventListener.bind(window);
  window.addEventListener = (t, fn, o) => {
    if (t === "resize") added.add(fn);
    return add(t, fn, o);
  };
  window.removeEventListener = (t, fn, o) => {
    if (t === "resize") removed.add(fn);
    return remove(t, fn, o);
  };
  const leftover = () => [...added].filter((fn) => !removed.has(fn)).length;
  try {
    const p = tweaks("R6D", {
      x: [1, 0, 10, 1],
      s: { type: "spring", value: { stiffness: 100, damping: 12, mass: 1 } },
    });
    document.body.append(p.el);
    p.destroy(); // same frame: onLive never saw the panel connected
    window.dispatchEvent(new window.Event("resize"));
    window.dispatchEvent(new window.Event("resize"));
    assert.ok(added.size >= 2);
    assert.equal(leftover(), 0, "every control listener released on the first event after the destroy");
    const host = document.createElement("div");
    document.body.append(host);
    const m = mountControl(host, [1, 0, 10, 1]);
    await m.ready;
    m.destroy();
    window.dispatchEvent(new window.Event("resize"));
    assert.equal(leftover(), 0, "the standalone control's listener released too");
  } finally {
    window.addEventListener = add;
    window.removeEventListener = remove;
  }
});

// A pane takes its content out of the document once it has faded closed, and puts it back on the next open. That
// content isn't gone while its row is in the page: an event while the pane is closed mustn't drop its listeners, or the
// reopened pane stops following a resize, a re-theme or a scheme flip.
test("a curve in a motion pane still follows a resize after its pane has closed and opened again", async () => {
  const p = tweaks("Pane", { e: { type: "motion", value: { mode: "easing", curve: "ease", duration: 300 } } });
  document.body.append(p.el);
  await p.ready;
  const trigger = p.el.querySelector(".twk-motion .twk-trigger"),
    pop = p.el.querySelector(".twk-motion-pop"),
    graph = pop.querySelector(".twk-bezier-graph");
  let w = 200;
  Object.defineProperty(graph, "offsetWidth", { configurable: true, get: () => w });
  Object.defineProperty(graph, "offsetHeight", { configurable: true, get: () => 120 });
  const viewBox = () => pop.querySelector(".twk-bezier-svg").getAttribute("viewBox");
  try {
    trigger.click();
    await frame();
    trigger.click();
    await new Promise((r) => setTimeout(r, 260));
    assert.equal(pop.isConnected, false, "the closed pane has left the document");
    window.dispatchEvent(new window.Event("resize")); // heard while it's closed
    trigger.click();
    await frame();
    w = 320;
    window.dispatchEvent(new window.Event("resize"));
    assert.equal(viewBox(), "0 0 320 120");
  } finally {
    p.destroy();
  }
});

test("a spring's scheme watcher lets go once its panel is unmounted without destroy()", async () => {
  const saved = globalThis.MutationObserver;
  let live = 0;
  globalThis.MutationObserver = class extends window.MutationObserver {
    constructor(fn) {
      super(fn);
      live++;
    }
    disconnect() {
      live--;
      return super.disconnect();
    }
  };
  const host = document.createElement("div");
  document.body.append(host);
  try {
    const p = tweaks("Sp", { s: { type: "spring", visualDuration: 0.3, bounce: 0.2 } });
    host.append(p.el);
    await frame();
    assert.ok(live > 0, "it watches the page's scheme pin");
    host.remove(); // an SPA route change
    document.documentElement.setAttribute("data-twk-scheme", "light");
    await frame();
    assert.equal(live, 0, "released on the first flip after");
  } finally {
    globalThis.MutationObserver = saved;
    document.documentElement.removeAttribute("data-twk-scheme");
  }
});

test("a monitor unmounted before its first read stops polling", async () => {
  const si = globalThis.setInterval,
    ci = globalThis.clearInterval,
    running = new Set();
  globalThis.setInterval = (fn, ms) => {
    const id = si(fn, ms);
    running.add(id);
    return id;
  };
  globalThis.clearInterval = (id) => {
    running.delete(id);
    return ci(id);
  };
  const host = document.createElement("div");
  document.body.append(host);
  try {
    const p = tweaks("Mon", { m: { type: "monitor", get: () => 1, interval: 200 } });
    host.append(p.el);
    await frame();
    host.remove(); // before the first tick, 200 ms in
    await new Promise((r) => setTimeout(r, 450));
    assert.equal(running.size, 0);
  } finally {
    for (const id of running) ci(id); // a leaked one would hold the test process open
    globalThis.setInterval = si;
    globalThis.clearInterval = ci;
  }
});
