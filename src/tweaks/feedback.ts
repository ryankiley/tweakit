/* Panel feedback chrome — the toolbar button factories (copy / reset and their one-shot
 * animations) and the hint marker. The screen-reader announcer they speak through and the
 * clipboard helper live in shared.ts, where the lazy controls reach them too. */
import { el, btn, announce, copyText, notice } from "./shared.js";
import type { Tr } from "./shared.js";
import { ICON_COPY, ICON_CHECK, ICON_RESET, ICON_INFO } from "./icons.js";

/** A toolbar button with its one-shot animation state: timer, spin settle hook, last click time. */
interface ToolbarBtn extends HTMLButtonElement {
  _t?: number;
  _spinSettle?: () => void;
  _spinT?: number;
}

/** An icon toolbar button with matching title and aria-label. */
let masks = 0; // an icon's mask (icons.ts) gets its own id: a shared one resolves to the first, which may be hidden
const toolbarBtn = (cls: string, icon: string, label: string): ToolbarBtn => {
  const b = btn("twk-toolbar-btn" + (cls ? " " + cls : ""), icon.replace(/twk-[cp]m/g, `$&${++masks}`));
  b.title = label;
  b.setAttribute("aria-label", label);
  return b;
};
/** Copy: puts `text(changedOnly)` on the clipboard and confirms with the check swap, and to a screen reader in words.
 *  `text` returns the payload and a count (-1 for the full snapshot; 0 copies nothing).
 *  Both handlers bail while `disabled`: a synthetic dispatchEvent(click) reaches a disabled button. */
const makeCopyBtn = (text: (changedOnly: boolean) => [string, number], tr: Tr) => {
  const b = toolbarBtn(
    "twk-toolbar-btn--swap",
    `<span class="twk-toolbar-btn__icons">${ICON_COPY}${ICON_CHECK}</span>`,
    tr("copy", "Copy values (⇧: changed only)"),
  );
  b.addEventListener("click", async (e) => {
    if (b.disabled) return;
    const [t, n] = text(e.shiftKey);
    if (!n) return announce(tr("nothingChanged", "Nothing has changed"));
    if (!(await copyText(t))) return announce(tr("copyFailed", "Copy failed"));
    flashCopied(b);
    announce(
      n > 0
        ? tr("copiedChanged", (v) => `${v.n} changed value${v.n === 1 ? "" : "s"} copied`, { n })
        : tr("copied", "Values copied"),
    );
  });
  return b;
};
/** Reset: runs `onReset` behind the icon's one-shot spin. */
const makeResetBtn = (onReset: () => void, tr: Tr) => {
  const b = toolbarBtn("twk-toolbar-btn--reset", ICON_RESET, tr("reset", "Reset"));
  b.addEventListener("click", () => {
    if (b.disabled || b.getAttribute("aria-disabled") == "true") return;
    spinReset(b);
    onReset();
  });
  return b;
};
const flashCopied = (btn: ToolbarBtn) => {
  btn.classList.add("is-copied");
  clearTimeout(btn._t);
  btn._t = setTimeout(() => btn.classList.remove("is-copied"), 1400);
};
/** Reset spin — an accumulated rotation on --twk-spin driven by the transform transition, so a
 *  second click mid-spin retargets smoothly instead of snapping back. Once settled the counter
 *  renormalizes to 0 with the transition suppressed (−n·360° is the same angle). "Settled" is the
 *  transform's own transitionend, not a timer: the hover wind-up shares the transform and restarts
 *  the clock. An end <250ms after the click is a stale wind settle; the timeout is only a fallback
 *  for when no transition runs at all (reduced motion, hidden panel). */
const spinReset = (btn: ToolbarBtn) => {
  const svg = btn.querySelector("svg");
  if (!btn._spinSettle) {
    btn._spinSettle = () => {
      clearTimeout(btn._t);
      btn.classList.remove("is-spinning");
      svg.style.transition = "none";
      svg.style.setProperty("--twk-spin", "0deg");
      // getBoundingClientRect, not offsetWidth: on an SVG element offsetWidth is undefined, so the
      // reflow idiom flushed nothing and the −n·360° → 0 change animated as a visible unwind.
      void svg.getBoundingClientRect();
      svg.style.transition = "";
    };
    svg.addEventListener("transitionend", (e) => {
      if (
        e.propertyName === "transform" &&
        btn.classList.contains("is-spinning") &&
        performance.now() - btn._spinT > 250
      )
        btn._spinSettle();
    });
  }
  btn._spinT = performance.now();
  svg.style.setProperty("--twk-spin", `${(parseFloat(svg.style.getPropertyValue("--twk-spin")) || 0) - 360}deg`);
  btn.classList.add("is-spinning");
  clearTimeout(btn._t);
  const fallback = () => {
    if (svg.getAnimations && svg.getAnimations().length) btn._t = setTimeout(fallback, 250);
    else btn._spinSettle();
  };
  btn._t = setTimeout(fallback, 600);
};

// The hint tip, one shared bubble, lives in the heavy chunk (heavy.ts), reached through notice(): a panel whose hints
// nobody points at never downloads it, and one that does fetches it inside the tip's own 0.25 s show delay. Nothing
// calls into the chunk before a tip has been asked for, so destroying a panel never downloads it.
let tipped = false;
/** Hide the tip now; with `owner` (panel.destroy()), only a tip anchored inside it — the node is shared. */
const hideHintNow = (owner?: Element) => {
  if (tipped) notice("tipNow", owner);
};
const hideHint = () => notice("tipOff");
/** Every control's label element — the one list behind the hint marker's home and the per-control
 *  reset target (panel.ts wireReset), so the two can't drift. */
const LABEL_SEL =
  ".twk-slider-label, .twk-row-label, .twk-select-label, .twk-trigger-label, .twk-radiogrid-label, .twk-field-label, .twk-folder-title, .twk-fps-label, .twk-plot-label, .twk-spring-label, .twk-bezier-label";
/** A control's `hint` becomes a ⓘ marker beside its label that reveals the tooltip on hover/focus. */
function addHintMarker(node: Element, hint: string) {
  const label = node.querySelector(LABEL_SEL) || node;
  if (label === node && node.classList.contains("twk-separator")) return; // a divider has no label to carry a marker
  // Inside a <button> (select trigger, folder header), which can't contain interactive content, the
  // ⓘ is a decorative span and the hint rides the host button's aria-description for screen readers.
  const hostBtn = label.closest("button");
  const mark = hostBtn ? el("span", "twk-hint", ICON_INFO) : btn("twk-hint", ICON_INFO);
  const show = () => {
    tipped = true;
    notice("tip", mark, hint);
  };
  if (hostBtn) {
    mark.setAttribute("aria-hidden", "true");
    const prior = hostBtn.getAttribute("aria-description");
    hostBtn.setAttribute("aria-description", prior ? `${prior}. ${hint}` : hint);
  } else {
    mark.setAttribute("aria-label", hint);
    mark.addEventListener("focus", show);
    mark.addEventListener("blur", hideHint);
    // keyboard activation stays on the marker
    mark.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") e.stopPropagation();
    });
  }
  mark.addEventListener("pointerenter", show);
  mark.addEventListener("pointerleave", hideHint);
  mark.addEventListener("pointerdown", (e) => e.stopPropagation()); // mustn't start a slider scrub or panel drag
  // and (inside a control button) mustn't toggle the parent
  mark.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  label.appendChild(mark);
}

export { toolbarBtn, makeCopyBtn, makeResetBtn, spinReset, hideHintNow, addHintMarker, LABEL_SEL };
