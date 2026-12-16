/* Lazy-control loading — the dynamic-import map behind the code-split build, plus the schema
 * scan that preloads what a panel needs before it assembles. */
import { getControl } from "./shared.js";
import type { Meta } from "./schema.js";

/** What the preload scan reads off a meta. */
type MetaNode = Pick<Meta, "type" | "children" | "pages">;

// ── Lazy controls — each import registers its constructor(s) into the shared registry ──
// TW_SPLIT is an esbuild `define`: `false` for the single-file bundle, where single.ts imports
// every control statically, so this map is empty and esbuild drops the import()s.
declare const TW_SPLIT: boolean;
// null-prototype: "constructor" isn't a chunk
const LAZY_IMPORT: Record<string, () => Promise<unknown>> = Object.assign(
  Object.create(null),
  TW_SPLIT
    ? {
        number: () => import("./heavy.js"), // heavy.js registers the Number control itself
        interval: () => import("./controls/interval.js"),
        color: () => import("./controls/gradient.js"), // the control, a color or a gradient; it builds on color.js
        colorpicker: () => import("./controls/color.js"), // the picker alone, createColorPicker()'s
        shadow: () => import("./controls/shadow.js"),
        sides: () => import("./controls/sides.js"),
        tabs: () => import("./controls/tabs.js"),
        image: () => import("./controls/image.js"),
        fpsgraph: () => import("./controls/monitor.js"),
        monitor: () => import("./controls/monitor.js"),
        spring: () => import("./controls/spring.js"),
        cubicbezier: () => import("./controls/bezier.js"),
        // motion registers last, so a failed editor chunk leaves it unregistered for the next panel to retry.
        motion: () =>
          Promise.all([import("./controls/bezier.js"), import("./controls/spring.js")]).then(
            () => import("./controls/motion.js"),
          ),
        point: () => import("./controls/point.js"),
        progress: () => import("./controls/progress.js"),
        plot: () => import("./controls/plot.js"),
      }
    : {},
);
const loading: Record<string, Promise<unknown>> = {};
// a rejection isn't cached, so a later panel retries
const ensure = (type: string) =>
  getControl(type) || !LAZY_IMPORT[type]
    ? null
    : (loading[type] ||= LAZY_IMPORT[type]().catch((e) => {
        delete loading[type];
        console.error(`[tweaks] control chunk "${type}" failed to load:`, e);
        throw e;
      }));
const scanTypes = (metas: MetaNode[], set = new Set<string>()) => {
  for (const m of metas) {
    set.add(m.type);
    if (m.children) scanTypes(m.children, set);
    if (m.pages) for (const pg of m.pages) scanTypes(pg.children, set);
  }
  return set;
};
const ensureForMetas = (metas: MetaNode[]) => {
  const pend = [...scanTypes(metas)].map(ensure).filter(Boolean);
  return pend.length ? Promise.all(pend) : null;
};

export { ensureForMetas, scanTypes, LAZY_IMPORT }; // LAZY_IMPORT is exported for the registry sync test only
