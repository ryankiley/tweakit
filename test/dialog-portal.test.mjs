/* A panel inside an open <dialog> puts its panes in the dialog: a modal one makes the rest of the page inert, so a
 * pane on <body> would sit under it and take no clicks. Outside a dialog they still go to <body>. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait } from "./_helpers.mjs";

const { tweaks } = await loadSingle();

const openPane = async (host) => {
  const p = tweaks("D", { tint: "#ff8800" });
  host.append(p.el);
  await p.ready;
  p.el.querySelector(".twk-color .twk-trigger").click();
  await wait(60);
  return { p, pop: document.querySelector(".twk-color-pop.is-open") };
};

test("a pane opened from a panel in an open dialog goes in the dialog", async () => {
  const dialog = document.createElement("dialog");
  dialog.setAttribute("open", "");
  document.body.append(dialog);
  const { p, pop } = await openPane(dialog);
  try {
    assert.ok(pop, "the pane opened");
    assert.equal(pop.parentNode, dialog);
    assert.ok(!pop.classList.contains("twk-in-shadow"), "a dialog is no shadow root: the page's tokens still apply");
  } finally {
    p.destroy();
    dialog.remove();
  }
});

test("outside a dialog, or in a closed one's absence, panes still go to <body>", async () => {
  const box = document.createElement("div");
  document.body.append(box);
  const { p, pop } = await openPane(box);
  try {
    assert.equal(pop.parentNode, document.body);
  } finally {
    p.destroy();
    box.remove();
  }
});
