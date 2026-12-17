/* The presets menu (opts.persist, or presets written in opts.presets): the toolbar button's pane for saving, loading
 * and deleting named snapshots. Its own
 * chunk, loaded when the button is first hovered, focused or pressed: a panel whose button nobody reaches never
 * downloads it. */
import { el, btn, txt, popover, quietFocus } from "./shared.js";
import type { Tr } from "./shared.js";

/** Build the menu on `trigger`. `fixed` names the presets written in code: loaded, never saved over or deleted. `save`
 *  is null without storage, which leaves the save row out, and returns false when storage refused the write. Returns the popover, which owns the
 *  button's clicks from here on. `announce` and the delete icon come from the core: imported here, they would split
 *  feedback.ts and icons.ts into a chunk of their own that every panel downloads. `tr` is the panel's words. */
export const presetsMenu = (
  trigger: HTMLButtonElement,
  names: () => string[],
  fixed: string[],
  save: ((nm: string) => boolean) | null,
  load: (nm: string) => void,
  remove: (nm: string) => void,
  announce: (msg: string) => void,
  iconX: string,
  tr: Tr,
) => {
  const menu = el("div", "twk-presets-menu");
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-label", tr("presets", "Presets"));
  const saveRow = el("div", "twk-presets-save");
  const input = el("input", "twk-presets-input");
  input.type = "text";
  input.placeholder = tr("presetName", "Preset name…");
  input.spellcheck = false;
  input.setAttribute("aria-label", tr("newPreset", "New preset name"));
  quietFocus(input);
  const saveBtn = txt("button", "twk-presets-savebtn", tr("save", "Save"));
  saveRow.append(input, saveBtn);
  const list = el("div", "twk-presets-list");
  if (save) menu.append(saveRow);
  menu.append(list);
  const renderList = () => {
    const all = names();
    list.replaceChildren();
    if (!all.length) return list.append(txt("div", "twk-presets-empty", tr("noPresets", "No presets yet")));
    for (const nm of all) {
      const row = el("div", "twk-presets-row");
      const loadBtn = txt("button", "twk-presets-load", nm);
      loadBtn.addEventListener("click", () => {
        load(nm);
        menuPop.close();
        announce(tr("presetLoaded", "Loaded preset {name}", { name: nm }));
      });
      const del = btn("twk-presets-del", iconX);
      del.setAttribute("aria-label", tr("presetDelete", "Delete preset {name}", { name: nm }));
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        remove(nm);
        renderList();
      });
      row.append(loadBtn);
      if (!fixed.includes(nm)) row.append(del);
      list.append(row);
    }
  };
  // a refused save keeps the typed name
  const doSave = () => {
    const nm = input.value.trim();
    if (!nm) {
      input.focus();
      return;
    }
    if (fixed.includes(nm)) {
      announce(tr("presetFixed", "Preset {name} is built in: save under another name", { name: nm }));
      return;
    }
    if (!save!(nm)) {
      announce(tr("presetFull", "Preset {name} not saved: storage is full", { name: nm }));
      return;
    }
    input.value = "";
    renderList();
    announce(tr("presetSaved", "Saved preset {name}", { name: nm }));
  };
  // The shared popover shell; align:"end" hangs it off the button's right edge.
  const menuPop = popover(trigger, trigger, menu, {
    width: 208,
    fallbackH: 160,
    align: "end",
    onOpen: () => {
      renderList();
      (save ? input : list.querySelector("button"))?.focus();
    },
  });
  saveBtn.addEventListener("click", doSave);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") doSave();
  });
  return menuPop;
};
