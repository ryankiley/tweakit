/* Presets written in code (opts.presets as an object): listed first, loaded over the defaults, read-only, and there
 * with or without persist. Runs against both builds under jsdom. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, loadSplit, armPresets, warnings, wait } from "./_helpers.mjs";

const builds = { single: await loadSingle(), split: await loadSplit() };
const schema = () => ({
  radius: [12, 0, 40, 1],
  tint: "#7c5cff",
  card: { blur: [4, 0, 40, 1], lift: [2, 0, 20, 1] },
});
const presets = {
  Calm: { radius: 4, "card.blur": 20 }, // keyed by dotted path, as ⇧-copy gives them
  Punchy: { radius: 30, tint: "#ff3366", card: { lift: 12 } }, // nested, as a full copy gives them
};
const mount = async (tweaks, opts) => {
  const p = tweaks("Looks", schema(), { presets, ...opts });
  document.body.append(p.el);
  await p.ready;
  return p;
};
const values = (p) => JSON.parse(JSON.stringify(p.params));
const openMenu = async (p) => {
  (await armPresets(p)).click();
  await wait(30);
  return [...document.querySelectorAll(".twk-presets-menu")].at(-1); // the newest: a destroyed panel's may linger
};

for (const [name, { tweaks }] of Object.entries(builds)) {
  test(`${name}: a preset written in code loads over the defaults, by dotted path or nested, in one change`, async () => {
    const p = await mount(tweaks);
    const seen = [];
    p.on((v, key) => seen.push([key, v.radius]));
    assert.deepEqual(p.presets(), ["Calm", "Punchy"]);
    p.set("card.lift", 9);
    assert.equal(p.loadPreset("Calm"), true);
    assert.deepEqual(
      values(p),
      { radius: 4, tint: "#7c5cff", card: { blur: 20, lift: 2 } },
      "lift back to its default",
    );
    p.loadPreset("Punchy");
    assert.deepEqual(values(p), { radius: 30, tint: "#ff3366", card: { blur: 4, lift: 12 } });
    assert.deepEqual(seen, [
      ["card.lift", 12],
      [undefined, 4],
      [undefined, 30],
    ]);
    assert.equal(p.loadPreset("Nope"), false);
    p.destroy();
  });

  test(`${name}: without persist the menu lists them, with no save row and no delete buttons`, async () => {
    const p = await mount(tweaks);
    const menu = await openMenu(p);
    assert.equal(menu.querySelector(".twk-presets-save"), null);
    assert.deepEqual(
      [...menu.querySelectorAll(".twk-presets-load")].map((b) => b.textContent),
      ["Calm", "Punchy"],
    );
    assert.equal(menu.querySelector(".twk-presets-del"), null);
    menu.querySelector(".twk-presets-load").click();
    assert.equal(p.params.radius, 4);
    assert.equal(p.savePreset("Mine"), false, "nowhere to save it");
    p.destroy();
  });
}

test("with persist, saved presets follow the code's, and a code preset's name can't be saved over or deleted", async () => {
  localStorage.clear();
  const p = await mount(builds.single.tweaks, { persist: "code-presets" });
  try {
    p.set("radius", 22);
    assert.equal(p.savePreset("Calm"), false);
    assert.equal(p.savePreset("Mine"), true);
    assert.deepEqual(p.presets(), ["Calm", "Punchy", "Mine"]);
    p.deletePreset("Calm");
    assert.deepEqual(p.presets(), ["Calm", "Punchy", "Mine"]);
    const menu = await openMenu(p);
    const rows = [...menu.querySelectorAll(".twk-presets-row")];
    assert.deepEqual(
      rows.map((r) => [r.firstChild.textContent, !!r.querySelector(".twk-presets-del")]),
      [
        ["Calm", false],
        ["Punchy", false],
        ["Mine", true],
      ],
    );
    const input = menu.querySelector(".twk-presets-input");
    input.value = "Punchy";
    menu.querySelector(".twk-presets-savebtn").click();
    await wait(150);
    assert.equal(input.value, "Punchy", "the typed name stays, to be changed");
    assert.equal(
      document.querySelector(".twk-sr[role=status]")?.textContent,
      "Preset Punchy is built in: save under another name",
    );
    p.loadPreset("Punchy");
    p.loadPreset("Mine");
    assert.equal(p.params.radius, 22, "a saved one loads whole");
  } finally {
    p.destroy();
    localStorage.clear();
  }
});

test("loading a code preset is one undo step", async () => {
  const p = await mount(builds.single.tweaks, { undo: true });
  p.set("radius", 18);
  await wait(400);
  p.loadPreset("Punchy");
  assert.equal(p.params.radius, 30);
  p.undo();
  assert.deepEqual(values(p), { radius: 18, tint: "#7c5cff", card: { blur: 4, lift: 2 } });
  p.destroy();
});

test("a code preset key no control has warns once, at build", async () => {
  const said = await warnings(async () => {
    const p = await mount(builds.split.tweaks, { presets: { Odd: { radius: 3, raduis: 9, "card.blurr": 1 } } });
    p.loadPreset("Odd");
    assert.equal(p.params.radius, 3);
    p.destroy();
  });
  assert.deepEqual(said, [
    '[tweaks] presets: "Odd" names "raduis", which no control has — skipped',
    '[tweaks] presets: "Odd" names "card.blurr", which no control has — skipped',
  ]);
});
