/* Inline SVG icons for the kit's core chrome (toolbar, folder chevron, select, hint marker),
 * kept in one module so one notice covers them all (../../THIRD-PARTY-NOTICES.md). */
// ── Icons for the toolbar ──
// Every icon in the kit is drawn on one 16px grid and shown at 16px: the forms of Central Icons' 24px grid at two
// thirds, in a 1.5px stroke with round ends and joins (at 1.2px the set read thin). The icon color is translucent, so
// strokes that cross double-composite into a bright hotspot, and two shapes butted together show a seam: where an
// icon's strokes meet they are one path. The copy's two squares and the presets' two layers are the exception: they
// move apart under the pointer (tweaks.css), so each is two paths in a mask over one fill, which paints where they
// overlap once. A page's masks would share an id, so toolbarBtn (feedback.ts) numbers each button's.
import { icon } from "./shared.js";
const ICON_COPY = icon(
  '<mask id="twk-cm"><g stroke="#fff"><path class="twk-copy-back" d="M10 5.25V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h1.25"/><path class="twk-copy-front" d="M8 6h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/></g></mask><rect width="16" height="16" fill="currentColor" stroke="none" mask="url(#twk-cm)"/>',
  "twk-toolbar-btn__copy",
);
const ICON_CHECK = icon('<path d="M3.33 9.25 6.13 12l6.54-7.33"/>', "twk-toolbar-btn__check");
// Reset is most of a turn about the icon's center, so the spin on click reads as a turn. Its arrowhead is a square
// corner with the stroke's own round tip, and the arc flattens to end on that corner.
const ICON_RESET = icon('<path d="M2.97 9.78A5.33 5.33 0 1 0 8 2.67c-2.06 0-3.35 1-4.67 2.66M3.33 2.67v2.66H6"/>');
// In a folder's header and a select's trigger: two straight arms that meet in the stroke's round join. The picker's
// menus draw the same one (tweaks.css).
const chevronIcon = (cls: string) => icon('<path d="M4 6.33l4 4 4-4"/>', cls);
const ICON_CHEVRON = chevronIcon("twk-chevron");
const ICON_PRESETS = icon(
  // two layers: the upper whole, the lower from where it shows
  '<mask id="twk-pm"><g stroke="#fff"><path d="M5.28 8 2.64 9.36Q1.4 10 2.64 10.64l4.29 2.21Q8 13.4 9.07 12.85l4.29-2.21Q14.6 10 13.36 9.36L10.72 8"/><path class="twk-layer-top" d="M2.64 5.36l4.29-2.21Q8 2.6 9.07 3.15l4.29 2.21Q14.6 6 13.36 6.64L9.07 8.85Q8 9.4 6.93 8.85L2.64 6.64Q1.4 6 2.64 5.36z"/></g></mask><rect width="16" height="16" fill="currentColor" stroke="none" mask="url(#twk-pm)"/>',
);
const ICON_X = icon('<path d="M5.33 5.33l5.34 5.34m0-5.34-5.34 5.34"/>');
// The i has a serif to its left, and a dot a little slighter than its stem.
const ICON_INFO = icon(
  '<circle cx="8" cy="8" r="6"/><path d="M7.33 7.33H8v3.34"/><circle cx="8" cy="5.33" r=".6" fill="currentColor" stroke="none"/>',
);

export { ICON_COPY, ICON_CHECK, ICON_RESET, ICON_CHEVRON, ICON_PRESETS, ICON_X, ICON_INFO, chevronIcon };
