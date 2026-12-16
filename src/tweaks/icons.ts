/* Inline SVG icons for the kit's core chrome (toolbar, folder chevron, select, hint marker),
 * kept in one module so one notice covers them all (../../THIRD-PARTY-NOTICES.md). */
// ── Icons for the toolbar ──
// Every icon in the kit is drawn on one 16px grid and shown at 16px: the forms of Central Icons' 24px grid at two
// thirds, in a 1.5px stroke with round ends and joins (at 1.2px the set read thin). The icon color is translucent, so
// strokes that cross double-composite into a bright hotspot, and two shapes butted together show a seam: where an
// icon's strokes meet they are one path, the copy's two squares and the presets' two layers too.
import { icon } from "./shared.js";
const ICON_COPY = icon(
  '<path d="M10 6V3.5A1.5 1.5 0 0 0 8.5 2h-5A1.5 1.5 0 0 0 2 3.5v5A1.5 1.5 0 0 0 3.5 10H6m1.5-4h5A1.5 1.5 0 0 1 14 7.5v5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 6 12.5v-5A1.5 1.5 0 0 1 7.5 6z"/>',
  "twk-toolbar-btn__copy",
  1.5,
  16,
);
const ICON_CHECK = icon('<path d="M3.33 9.25 6.13 12l6.54-7.33"/>', "twk-toolbar-btn__check", 1.5, 16);
// Reset is most of a turn about the icon's center, so the spin on click reads as a turn. Its arrowhead is a square
// corner with the stroke's own round tip, and the arc flattens to end on that corner.
const ICON_RESET = icon(
  '<path d="M2.97 9.78A5.33 5.33 0 1 0 8 2.67c-2.06 0-3.35 1-4.67 2.66M3.33 2.67v2.66H6"/>',
  "",
  1.5,
  16,
);
// In a folder's header and a select's trigger: two straight arms that meet in the stroke's round join. The picker's
// menus draw the same one (tweaks.css).
const chevronIcon = (cls: string) => icon('<path d="M4 6.33l4 4 4-4"/>', cls, 1.5, 16);
const ICON_CHEVRON = chevronIcon("twk-chevron");
const ICON_PRESETS = icon(
  // two layers: the upper whole, the lower from where it shows
  '<path d="M5.27 8 2.4 9.4c-.5.24-.5.96 0 1.2l5.31 2.59c.18.09.4.09.58 0l5.31-2.59c.5-.24.5-.96 0-1.2L10.73 8M2.4 6.6c-.5-.24-.5-.96 0-1.2l5.31-2.59c.18-.09.4-.09.58 0l5.31 2.59c.5.24.5.96 0 1.2l-5.31 2.59c-.18.09-.4.09-.58 0z"/>',
  "",
  1.5,
  16,
);
const ICON_X = icon('<path d="M5.33 5.33l5.34 5.34m0-5.34-5.34 5.34"/>', "", 1.5, 16);
// The i has a serif to its left, and a dot a little slighter than its stem.
const ICON_INFO = icon(
  '<circle cx="8" cy="8" r="6"/><path d="M7.33 7.33H8v3.34"/><circle cx="8" cy="5.33" r=".6" fill="currentColor" stroke="none"/>',
  "",
  1.5,
  16,
);

export { ICON_COPY, ICON_CHECK, ICON_RESET, ICON_CHEVRON, ICON_PRESETS, ICON_X, ICON_INFO, chevronIcon };
