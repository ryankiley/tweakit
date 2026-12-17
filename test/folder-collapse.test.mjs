/* Folding from code: `collapsed` starts the panel or named folders folded, `collapse(path?, collapsed)` folds and
 * unfolds them after, and a path that names no folder warns. Runs against both builds under jsdom. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, loadSplit, warnings, wait } from "./_helpers.mjs";

const builds = { single: await loadSingle(), split: await loadSplit() };
const schema = () => ({
  card: { size: [8, 0, 40, 1], shadow: { blur: [4, 0, 20, 1] } },
  open: { gap: [2, 0, 10, 1] },
  tabs: { type: "tabs", pages: { Layout: { box: { w: [1, 0, 9, 1] } } } },
});
const folder = (p, title) =>
  [...p.el.querySelectorAll(".twk-folder")].find((f) => f.querySelector(".twk-folder-title").textContent === title);
const folded = (f) =>
  f.classList.contains("is-collapsed") &&
  f.firstElementChild.getAttribute("aria-expanded") === "false" &&
  f.lastElementChild.inert === true;

for (const [name, { tweaks }] of Object.entries(builds)) {
  test(`${name}: collapsed names the folders that start folded, nested and on a tab page too`, async () => {
    const p = tweaks("Fold", schema(), { collapsed: ["card.shadow", "tabs.layout.box"] });
    document.body.append(p.el);
    await p.ready;
    assert.ok(folded(folder(p, "Shadow")), "card.shadow");
    assert.ok(folded(folder(p, "Box")), "tabs.layout.box");
    assert.ok(!folder(p, "Card").classList.contains("is-collapsed"), "its parent stays open");
    assert.ok(!folder(p, "Open").classList.contains("is-collapsed"));
    assert.ok(!p.el.classList.contains("is-collapsed"), "and the panel");
    assert.deepEqual(p.toJSON().ui.folders, { card: false, "card.shadow": true, open: false, "tabs.layout.box": true });
    p.destroy();
  });

  test(`${name}: collapsed: true starts the panel itself folded`, async () => {
    const p = tweaks("Fold", schema(), { collapsed: true });
    document.body.append(p.el);
    await p.ready;
    assert.ok(p.el.classList.contains("is-collapsed"));
    assert.equal(p.el.querySelector(".twk-header-toggle").getAttribute("aria-expanded"), "false");
    assert.equal(p.el.querySelector(".twk-body").inert, true);
    p.destroy();
  });

  test(`${name}: collapse() folds and unfolds a folder, or the panel with no path; one that names no folder warns`, async () => {
    const p = tweaks("Fold", schema());
    document.body.append(p.el);
    p.collapse("card"); // before ready on the code-split build: it lands once the controls are built
    await p.ready;
    assert.ok(folded(folder(p, "Card")));
    p.collapse("card", false);
    assert.ok(!folder(p, "Card").classList.contains("is-collapsed"), "false unfolds it");
    p.collapse();
    assert.ok(p.el.classList.contains("is-collapsed"), "no path: the panel");
    p.collapse(undefined, false);
    assert.ok(!p.el.classList.contains("is-collapsed"));
    const said = await warnings(() => {
      p.collapse("nope");
      p.collapse("card.size"); // a control, not a folder
    });
    assert.deepEqual(said, [
      '[tweaks] collapse("nope") — no folder at that path; nothing changed',
      '[tweaks] collapse("card.size") — no folder at that path; nothing changed',
    ]);
    p.fromJSON({ ui: { folders: { card: true } } });
    assert.ok(folded(folder(p, "Card")), "fromJSON still sets it");
    p.destroy();
  });

  test(`${name}: a collapsed path that names no folder warns, and the rest still fold`, async () => {
    const said = await warnings(async () => {
      const p = tweaks("Fold", schema(), { collapsed: ["open", "card.size", "missing"] });
      document.body.append(p.el);
      await p.ready;
      assert.ok(folded(folder(p, "Open")));
      p.destroy();
    });
    assert.deepEqual(said, [
      '[tweaks] collapsed: "card.size" names no folder, so nothing starts folded there',
      '[tweaks] collapsed: "missing" names no folder, so nothing starts folded there',
    ]);
  });
}

test("a folder that starts folded opens with a click, as any other", async () => {
  const p = builds.single.tweaks("Fold", schema(), { collapsed: ["open"] });
  document.body.append(p.el);
  folder(p, "Open").firstElementChild.click();
  await wait(0);
  assert.ok(!folder(p, "Open").classList.contains("is-collapsed"));
  assert.equal(folder(p, "Open").lastElementChild.inert, false);
  p.destroy();
});
