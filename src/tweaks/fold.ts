/* The fold a row behind a render condition hides and shows with. A panel with conditionals
 * imports it once its first pass is done, so a basic panel never fetches it.
 * The rows below close up over the row's height and gap as it's clipped from the bottom and
 * fades; its own height is held so nothing inside squashes, and flipped mid-fold it turns
 * around from where it's drawn.
 * A row that hides beside one that shows, in one pass, swaps with it instead: the two share
 * one place and cross-fade there, and the rows below move only by what their heights differ. */
import { REDUCE_MOTION } from "./shared.js";

type Row = HTMLElement & {
  _fold?: Animation;
  /** The fold in flight: h the row's height, d the room it takes, at where it was drawn when it turned around. */
  _f?: { hide: boolean; h: number; d: number; at: Keyframe | false; ease: string; pair?: boolean };
};

// Run `node`'s fold. With `o`, the room of the row it swaps with: the `first` of the pair gives up its own room for
// the whole run, so the second draws over it, and the second carries the room from one row's to the other's.
const play = (node: Row, o?: number, first?: boolean) => {
  const { hide, h, d, at, ease } = node._f!,
    height = h + "px",
    whole: Keyframe = { height, clipPath: "inset(0)" },
    gone: Keyframe = {
      height,
      marginBottom: (o == null || first ? -d : o - d) + "px",
      clipPath: `inset(0 0 ${o == null ? d : Math.max(0, d - o)}px)`,
      opacity: 0,
    };
  if (first) whole.marginBottom = gone.marginBottom;
  node._fold?.cancel();
  (node._fold = node.animate([at || (hide ? whole : gone), hide ? gone : whole], {
    duration: 350,
    easing: ease,
  })).onfinish = () => node.classList.toggle("twk-cond-hidden", hide);
  node.classList.remove("twk-cond-hidden"); // after animate(): a refused easing leaves the toggle done
};

/** Fold `node` shut or open; reduced motion, no Animations API or a row with nothing drawn just toggle the class. */
export const fold = (node: Row, hide: boolean) => {
  const cs = getComputedStyle(node),
    at = node._fold?.playState == "running" && {
      marginBottom: cs.marginBottom,
      clipPath: cs.clipPath,
      opacity: cs.opacity,
    };
  node._fold?.cancel();
  node.classList.remove("twk-cond-hidden");
  const h = !REDUCE_MOTION.matches && node.animate && node.offsetHeight;
  node.classList.toggle("twk-cond-hidden", hide);
  if (h)
    try {
      // d is the room the row takes: its height, the 6px stack gap (tweaks.css) and its own top margin.
      const d = h + 6 + parseFloat(cs.marginTop);
      node._f = { hide, h, d, at, ease: cs.getPropertyValue("--twk-ease-fold").trim() };
      // The row drawn just above, if it folded the other way in this pass (its fold hasn't drawn a frame) and
      // isn't already in a swap, swaps with this one.
      let p = node.previousElementSibling as Row | null;
      while (p?.classList.contains("twk-cond-hidden")) p = p.previousElementSibling as Row | null;
      const pf = p?._fold?.pending && p._f;
      if (pf && pf.hide != hide && !pf.pair) {
        pf.pair = node._f.pair = true;
        play(p!, d, true);
        play(node, pf.d);
      } else play(node);
    } catch {}
};
