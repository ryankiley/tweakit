/* Markup-driven enhancement — the work behind enhance(): it turns [data-twk] hosts into live controls, sharing the
 * panel's meta derivation through the kit. A lazy chunk in the code-split build, fetched by the first enhance() on a
 * page with markup (single.ts imports it statically). It imports shared.ts alone: a panel module imported here as well
 * as by core would become a shared chunk every basic panel fetches, so core lends what it needs (enhance.ts builds the
 * kit). */
import {
  el,
  btn,
  foldBody,
  getControl,
  titleCase,
  setMarkup,
  notice,
  controlTypes,
  hasOwn,
  valueChanged,
  restoreDefault,
  SPRING_KEYS,
  using,
  words,
} from "./shared.js";
import type { Words } from "./shared.js";
import type { metaFor } from "./schema.js";
import type { ensureForMetas, LAZY_IMPORT } from "./lazy.js";
import type { createFolder, createControl } from "./controls/basic.js";
import type { makeCopyBtn, makeResetBtn, addHintMarker } from "./feedback.js";
import type { Control, SchemaObject } from "./types.js";

/** What core lends the markup chunk. */
export interface MarkupKit {
  metaFor: typeof metaFor;
  ensureForMetas: typeof ensureForMetas;
  LAZY_IMPORT: typeof LAZY_IMPORT;
  createFolder: typeof createFolder;
  createControl: typeof createControl;
  makeCopyBtn: typeof makeCopyBtn;
  makeResetBtn: typeof makeResetBtn;
  addHintMarker: typeof addHintMarker;
}

// ── The markup forms — each [data-twk] type parses its dataset into the same verbose
// schema value TYPED_META consumes, then rides metaFor: ONE derivation, so markup defaults can't drift. ──
// the motion control reads the same markup
const springData = (d: DOMStringMap) => ({
  ...Object.fromEntries(SPRING_KEYS.map((k) => [k, num(d[k])])),
  mode: d.mode,
});
// the radio grid, by either name
const choices = (d: DOMStringMap) => ({ options: splitList(d.options), value: d.value, cols: num(d.cols) });
const DATA_VALUE: Partial<Record<SchemaObject["type"], (d: DOMStringMap, host: HTMLElement, label: string) => object>> =
  {
    // absent bounds derive from the value, like the schema
    slider: (d) => ({
      value: num(d.value),
      min: num(d.min),
      max: num(d.max),
      step: num(d.step),
      soft: flag(d.soft),
      unit: d.unit,
    }),
    checkbox: (d) => (d.options ? { type: "radiogrid", ...choices(d) } : { value: d.checked === "true" }),
    radiogrid: choices,
    segmented: choices,
    list: (d) => ({ options: splitList(d.options), value: d.value }),
    // data-options is a comma list, so it takes URLs, not data URLs (they carry a comma).
    image: (d) => ({
      value: d.value,
      options: d.options ? splitList(d.options) : undefined,
      cols: num(d.cols),
      maxSize: num(d.maxSize),
      fit: d.fit === "false" ? false : num(d.fit),
      quality: num(d.quality),
      upload: d.upload === "false" ? false : undefined,
      clear: d.clear === "false" ? false : undefined,
    }),
    // data-gradient="false": one color, never a gradient
    color: (d) => ({ value: d.value, mode: d.mode, gradient: d.gradient === "false" ? false : undefined }),
    buttongroup: (d) => ({ buttons: splitList(d.buttons).map((lab) => ({ label: lab })) }),
    separator: () => ({}),
    number: (d) => ({ value: num(d.value), min: num(d.min), max: num(d.max), step: num(d.step), unit: d.unit }),
    text: (d) => ({ value: d.value ?? "", placeholder: d.placeholder, rows: num(d.rows) }),
    fpsgraph: (d) => ({ label: d.label ?? "FPS" }),
    interval: (d) => ({
      value: d.value ? d.value.split(",").map(Number) : undefined,
      min: num(d.min),
      max: num(d.max),
      step: num(d.step),
      unit: d.unit,
    }),
    // "8px 16px", or data-top / -right / -bottom / -left
    sides: (d) => ({
      value: d.value ?? d,
      corners: flag(d.corners),
      unit: d.unit,
      step: num(d.step),
      min: num(d.min),
      max: num(d.max),
    }),
    // a box-shadow string, or data-x / -y / -blur / -color; data-size="440" or "440,275"
    shadow: (d) => ({ value: d.value ?? { ...d, inset: flag(d.inset) }, size: d.size }),
    spring: springData,
    // plus data-curve and data-duration
    motion: (d) => ({
      ...springData(d),
      curve: curveOf(d.curve),
      duration: num(d.duration),
    }),
    cubicbezier: (d) => ({ value: curveOf(d.value) }),
    progress: (d) => ({ value: num(d.value), duration: num(d.duration), loop: flag(d.loop) }),
    point: (d) => {
      const vals = (d.value || "").split(",").map((s) => parseFloat(s));
      return {
        // no step: the control derives a continuous one
        components: splitList(d.components || "X,Y").map((lab, i) => ({
          key: lab.toLowerCase(),
          label: lab,
          value: isNaN(vals[i]) ? 0 : vals[i],
          step: num(d.step),
          min: num(d.min),
          max: num(d.max),
        })),
        pad: d.pad == null ? undefined : flag(d.pad), // absent: the schema's default, a pad
        invertY: flag(d.invertY),
        linked: d.linked == null ? undefined : d.linked !== "false",
      };
    },
    plot: (d) => ({
      expr: d.expr,
      // data-x-min, as every option flattens; data-xmin as it was first read
      xMin: num(d.xMin ?? d.xmin),
      xMax: num(d.xMax ?? d.xmax),
      yMin: num(d.yMin ?? d.ymin),
      yMax: num(d.yMax ?? d.ymax),
      samples: num(d.samples),
      editable: d.editable !== "false",
    }),
  };
// non-numeric → undefined, so the default applies
const num = (s: string | undefined) => {
  if (s == null || s === "") return undefined;
  const n = +s;
  return Number.isFinite(n) ? n : undefined;
};
// A curve: four numbers ("0.4,0,0.2,1") as an array; a keyword or a cubic-bezier(…) as written, as the schema takes it.
const curveOf = (s: string | undefined) =>
  !s ? undefined : /^[\s\d.eE+,-]+$/.test(s) ? s.split(",").map(Number) : s.trim();
const flag = (s: string | undefined) => s === "true" || s === ""; // boolean attributes: data-x / data-x="true"
const splitList = (s: string | undefined) =>
  (s || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
const dataMeta = (kit: MarkupKit, host: HTMLElement) => {
  const d = host.dataset,
    type = d.twk;
  // Tabs are panel-only, so a tabs host is left untouched, as the markup page says; built, it fell through to a folder
  // whose missing get() threw out of enhance() and left every later host claimed but empty.
  if (type === "tabs") return null;
  const label = d.label ?? titleCase(d.key || type); // data-label="" means no label, like `label: ""`
  // A lazy type with no parser takes the dataset as its fields.
  const v = hasOwn(DATA_VALUE, type)
    ? DATA_VALUE[type]!(d, host, label)
    : kit.LAZY_IMPORT[type] || getControl(type)
      ? { ...d }
      : null;
  // A typo (`data-twk="slidr"`) rendered nothing and said nothing. The list names what markup builds, so not tabs.
  if (!v) {
    // after the scan, as the schema's: a console that throws can't cost the hosts that follow
    Promise.resolve().then(() =>
      notice(
        "unknownType",
        `data-twk="${type}"`,
        String(type),
        [...Object.keys(DATA_VALUE), ...Object.keys(kit.LAZY_IMPORT), ...controlTypes()].filter((t) => t !== "tabs"),
        "markup",
      ),
    );
    return null;
  }
  // The label rides the verbose value; v spreads after, so a parser's own type or label wins. A form that comes back a
  // folder (a lazy type's verbose form missing the field it hinges on) is no control either.
  const m = kit.metaFor("v", { type, label, ...v });
  return m && m.type !== "folder" ? m : null;
};

/** The handle enhance() hangs on a bound [data-twk] host: its control, the reset pair and its key. */
interface HostHandle {
  ctrl: Control;
  raw: unknown;
  def: unknown;
  key: string;
  host: HTMLElement;
  reset: () => void;
}
interface HostEl extends HTMLElement {
  _tw?: HostHandle;
}

// Echo a control's value onto its host's data-value, in the comma form the parsers above read back. A plain
// object (a point, a spring) would stringify as "[object Object]", so take its values in order.
const writeDataValue = (host: HTMLElement, v: unknown) => {
  host.dataset.value =
    v == null ? "" : Array.isArray(v) ? v.join(",") : typeof v === "object" ? Object.values(v).join(",") : String(v);
};
// One change path for a markup host: echo onto data-value, then a bubbling twk:change with { key, value }.
const announce = (host: HTMLElement, key: string, v: unknown) => {
  writeDataValue(host, v);
  host.dispatchEvent(new CustomEvent("twk:change", { bubbles: true, detail: { key, value: v } }));
};
// querySelectorAll sees descendants only — a root that is itself a host counts too (a Document has no matches()).
const select = <T extends Element = HTMLElement>(root: Document | Element, sel: string): T[] => [
  ...(typeof (root as Element).matches === "function" && (root as Element).matches(sel) ? [root as T] : []),
  ...root.querySelectorAll<T>(sel),
];
/** Bind every unbound [data-twk] host under `root`, in `strings` (enhance()'s option) over the English defaults. */
async function enhance(root: Document | Element, kit: MarkupKit, strings?: Words): Promise<void> {
  const { createFolder, createControl, makeCopyBtn, makeResetBtn, addHintMarker, ensureForMetas } = kit,
    tr = words(strings);
  // Static showcase panels collapse like the real one: wrap the controls in a .twk-body, make the title the toggle.
  select(root, '.twk-panel[data-mode="inline"]:not([data-twk-panel-bound])').forEach((panel) => {
    const header = panel.querySelector(":scope > .twk-header");
    const controls = panel.querySelector(":scope > .twk-controls");
    if (!header || !controls) return;
    panel.setAttribute("data-twk-panel-bound", "");
    const body = el("div", "twk-body");
    panel.insertBefore(body, controls);
    body.append(controls);
    let toggle = header.querySelector<HTMLButtonElement>(".twk-header-toggle");
    const title = header.querySelector(".twk-title");
    if (!toggle && title) {
      toggle = btn("twk-header-toggle");
      title.replaceWith(toggle);
      toggle.append(title);
    }
    if (!toggle) return;
    toggle.setAttribute("aria-expanded", "true");
    toggle.addEventListener("click", () => foldBody(panel, toggle, body, !panel.classList.contains("is-collapsed")));
    // The same toolbar tweaks() builds, over this panel's own [data-twk] controls (gathered at click time).
    if (!header.querySelector(".twk-toolbar")) {
      const live = () =>
        [...panel.querySelectorAll<HostEl>("[data-twk]")]
          .map((h) => h._tw)
          .filter((t) => t && t.ctrl.get() !== undefined);
      // Two hosts can share a key (a repeated data-key, or the same label): suffix the duplicates.
      const values = () => {
        // null-proto: a "__proto__" data-key is an ordinary key
        const vals: Record<string, unknown> = Object.create(null);
        for (const t of live()) {
          let k = t.key,
            n = 2;
          while (hasOwn(vals, k)) k = `${t.key}-${n++}`;
          vals[k] = t.ctrl.get();
        }
        return JSON.stringify(vals, null, 2);
      };
      const reset = () => {
        for (const t of live()) t.reset();
      };
      const toolbar = el("div", "twk-toolbar");
      // no defaults to diff against: the copy is every value
      toolbar.append(
        makeCopyBtn(() => [values(), -1], tr),
        makeResetBtn(reset, tr),
      );
      header.append(toolbar);
    }
  });
  // Folders first: move child hosts into the collapsible chrome.
  select(root, '[data-twk="folder"]:not([data-twk-bound])').forEach((host) => {
    host.setAttribute("data-twk-bound", "");
    const f = createFolder({ label: host.dataset.label || tr("folder", "Folder") });
    [...host.children].forEach((c) => f.body.append(c));
    host.append(f.el);
  });
  // Claim each host synchronously, so a re-entrant enhance can't double-bind; then load and build.
  const hosts = select<HostEl>(root, "[data-twk]:not([data-twk-bound])")
    .map((h) => ({ host: h, meta: dataMeta(kit, h) }))
    .filter((x) => x.meta);
  hosts.forEach(({ host }) => host.setAttribute("data-twk-bound", ""));
  const pend = ensureForMetas(hosts.map((x) => x.meta));
  if (pend) await pend.catch(() => {}); // a failed chunk skips its controls instead of rejecting
  // One host that fails to build costs only itself: the rest still bind.
  for (const { host, meta } of hosts)
    try {
      const key = host.dataset.key || meta.label;
      // Gated the way the panel gates notify(): a same-value emit announces nothing.
      let last: unknown;
      const emit = (v: unknown) => {
        if (!valueChanged(last, v)) return;
        last = v;
        announce(host, key, v);
      };
      const ctrl = using(strings, () => createControl(meta, emit));
      // A chunk that didn't load lets go of its host, for the next enhance() to try again; one that threw keeps it.
      if (!ctrl) {
        if (!getControl(meta.type)) host.removeAttribute("data-twk-bound");
        continue;
      }
      if (!host.closest(".twk-panel, .twk-portal")) host.classList.add("twk-portal"); // a bare host gets the token scope
      host.append(ctrl.el);
      if (host.dataset.hint) addHintMarker(ctrl.el, host.dataset.hint);
      // raw = the markup's value, def = the form the control opened on: the panel's reset pair.
      const def = ctrl.get();
      last = def;
      // The handle's set() runs the change path too, where the bare control's set() is silent.
      const handle = {
        ...ctrl,
        set: (v: unknown) => {
          ctrl.set(v);
          emit(ctrl.get());
        },
      };
      host._tw = {
        ctrl: handle,
        raw: meta.value,
        def,
        key,
        host,
        reset: () => {
          restoreDefault(ctrl, meta.value, def);
          emit(ctrl.get());
        },
      };
    } catch (err) {
      console.error(`[tweaks] data-twk="${host.dataset.twk}" could not be built — skipped:`, err);
    }
}

setMarkup(enhance);

export { DATA_VALUE }; // for the registry sync test
