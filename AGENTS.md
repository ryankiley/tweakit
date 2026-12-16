# Tweakit for coding agents

Tweakit is a dependency-free, code-split, real-time parameter panel for the browser. Hand `tweaks(name, schema)` a plain object and it builds a live control for each value. This file ships inside the npm package, so `node_modules/tweakit/AGENTS.md` always matches the installed version; prefer it over anything you remember about tweakit. The same guide, stamped with its version, is at https://ryankiley.github.io/tweakit/AGENTS.md, and the docs as Markdown start at https://ryankiley.github.io/tweakit/llms.txt.

- Package `tweakit` on npm. Source: https://github.com/ryankiley/tweakit. Docs: https://ryankiley.github.io/tweakit/
- Every option is documented in `node_modules/tweakit/dist/types/tweaks/types.d.ts`.

## What it is for

Tuning by eye, in the running page, values a person would otherwise edit in source and reload to see:

- Layout: padding and radii (`sides`), sizes and gaps (sliders), offsets (`point`).
- Appearance: colors and gradients (`color`), shadows (`shadow`), images, text.
- Motion: easings and springs (`motion`, `spring`), with a button to replay.

Tweakit supplies the controls and the live values; your code applies them.

## Workflow

1. Look at the project first: its bundler (or none), its package manager, and the component to tune.
2. Install, then import one build and the stylesheet (below).
3. Build one panel from the component's current values, with sensible ranges; four to eight controls is plenty. Put related ones in a folder, and add a button that replays an animation being tuned.
4. Bind the live values to the component's styles or animation in `panel.on()`, and apply `panel.params` once after `panel.ready`.
5. Append `panel.el` somewhere visible. Gate the panel behind a development flag (below).
6. Run the project's build or checks (see "Checks").
7. When the person pastes values copied from the panel, change the schema's defaults in source (see "Copy and paste"). Leave the panel in place unless asked to remove it; to remove it, keep the tuned values as constants in the component, then delete the panel, its import and the stylesheet's.

## Install and import

```sh
npm install tweakit
```

```js
import { tweaks } from "tweakit";          // code-split build: heavy controls load on first use
import { tweaks } from "tweakit/single";   // single-file build: every control inlined, synchronous
import "tweakit/css";                      // the stylesheet, needed by either build
```

Without a bundler, copy `dist/tweaks.js` and `dist/tweaks.css` out of the package; the script is an ES module, so load it with `<script type="module">`. Both builds share one API. On the code-split build a panel whose schema needs a lazy control (color, motion and others) fills in when `panel.ready` resolves; on the single-file build it is ready at once.

## A first panel

```js
import { tweaks } from "tweakit";
import "tweakit/css";

const panel = tweaks("Card", {
  radius: [18, 0, 60, 1],          // [value, min, max, step] → slider
  visible: true,                   // → checkbox
  blend: ["normal", "multiply"],   // → list
  tint: "#7C5CFF",                 // → wide-gamut color picker
});
document.body.append(panel.el);

const apply = (p) => {
  card.style.borderRadius = `${p.radius}px`;
  card.style.background = p.tint;
  card.style.mixBlendMode = p.blend;
  card.style.opacity = p.visible ? 1 : 0.1;
};
panel.on(apply);
panel.ready.then(() => apply(panel.params));
```

## In React, Vue, Svelte or Solid

The panel is not a component. Create it once in a mount effect, append `panel.el` to a ref, copy its values into state (`params` is updated in place), and destroy it on unmount:

```jsx
function Card() {
  const host = useRef(null);
  const [p, setP] = useState({ radius: 18, tint: "#7C5CFF" });
  useEffect(() => {
    const panel = tweaks("Card", { radius: [18, 0, 60, 1], tint: "#7C5CFF" });
    host.current.append(panel.el);
    panel.on((values) => setP({ ...values }));
    return () => panel.destroy();
  }, []);
  return (<><div ref={host} /><div style={{ borderRadius: p.radius, background: p.tint }} /></>);
}
```

## Shorthands: what a value's shape builds

| You write | Control | `params` value |
| --- | --- | --- |
| `24` | slider; range 0 to 1 for a value up to 1, else 0 to 3 times the value; a negative value spans that either side of 0 (`-45` gives −135 to 135) | number |
| `[1.2, 0, 3, 0.1]` | slider with min, max, step; `[v]`, `[v, min]` and `[v, min, max]` fill in the rest; up to four numbers are always this tuple, never a list | number |
| `[[20, 80], 0, 100]` | interval, two handles; missing bounds widen as for a bare number (`[[20, 80]]` spans 0 to 240) | `[lo, hi]` |
| `true` | checkbox | boolean |
| `"Hello"` | text input | string |
| `"#7C5CFF"` | color picker, for hex, a color function (`oklch(…)`, `rgb(…)`, `hsl(…)`, `color(…)`) or a CSS gradient (`"linear-gradient(…)"`); a named color such as `"red"` or `"transparent"` builds a text input, so write it as hex | CSS string |
| `["a", "b"]` | list (dropdown); an option may be `{ value, label }`; numeric choices need `{ type: "list", options }` | string |
| `{ options: ["a", "b"], value: "b" }` | list with a chosen default | string |
| `{ action: fn }` | button | none |
| `{ x: 0, y: 10 }` | folder of controls | nested object |
| `{ type: "…", … }` | that control, verbatim (next table) | per control |

A missing step is 0.01 for a range up to 1, 0.1 up to 10, 1 up to 100, else 10, and finer when the default or a bound would fall between steps; a `number` or `point` fits its default. A default stays as written, off the grid too, until an edit moves it. Keys become labels, humanised (`fontSize` reads "Font Size"). `label` overrides on a `{ type }` form and on `{ action }`, not on the `{ options, value }` shorthand.

In TypeScript, a schema written inline types `params` from its shape: `blend: ["normal", "multiply"]` is `"normal" | "multiply"`, and a typo such as `params.raduis` is an error. A schema held in a variable widens list options to `string` and leaves a `{ type }` form's value `any`; write it `as const`, or `satisfies Schema` to keep the `{ type }` forms. A `type` that names no control (`{ type: "slidr" }`) is a compile error, in `mountControl()` too.

## Every control, as `{ type, … }`, and what it returns

Every `{ type }` form also takes `label`, `hint` (a tooltip), `render: (get) => boolean` (show by another value, `get("key")`), `disabled: boolean | (get) => boolean`, and `persist: false`. In a plain folder object those names are children, not options. Nested values read as `params.folder.key`. Use the `type` names below; `bezier` or `toggle` warns, and with a `value` is skipped.

| `type` | Options | `params` value |
| --- | --- | --- |
| `slider` | `value, min, max, step, unit, soft, format, parse` | number |
| `number` | `value, min, max, step, unit, soft` | number |
| `interval` | `value: [lo, hi], min, max, step, unit` | `[lo, hi]` |
| `sides` | `value` (one number, a CSS-order array, or `"8px 16px"`), `unit, step, min, max, corners` | `{ top, right, bottom, left, css }`; `css` is ready for `padding`, `margin` or `border-radius` |
| `point` | `components: [{ key, label, value, min, max, step }]`, or `value: { x: 0, y: 10 }` alone, which names them; `pad, invertY`, and `linked` for a link that keeps their proportion | an object keyed by component, such as `{ x, y }` |
| `checkbox` | `value` | boolean |
| `text` | `value, rows, placeholder` | string |
| `list` | `options, value` | the option's value |
| `segmented` | `options, value, cols` | the option's value |
| `radiogrid` | `options, value, cols` | the option's value |
| `color` | `value`, a color or a CSS `linear-`, `radial-` or `conic-gradient(…)`; `mode`; `gradient: false` for one color only. Its picker switches between Solid and a gradient made from the color; there is no `gradient` type | a CSS string, ready for `background`: the color exactly as you wrote it until it's edited, then in the same notation, or the gradient, which `value.includes("gradient(")` tells apart |
| `shadow` | `x, y, blur, spread, color, inset`, or `value` as a `box-shadow` string; `size`, the px width or `[w, h]` of what it shadows, scales the preview | `{ x, y, blur, spread, color, inset, css }`; `css` is ready for `box-shadow` |
| `image` | `value`; `options` (URLs or `{ value, label }`) opens a gallery pane, with `cols` (1 to 6), `maxSize, upload`, and `clear: false` to keep a value chosen; a large upload is redrawn smaller (`fit`, `quality`: https://ryankiley.github.io/tweakit/color-and-gradient.md) | the chosen URL, the upload's data URL, or `""` |
| `motion` | `mode: "easing"` with `curve` and `duration` (ms), or `mode: "spring"` with `stiffness, damping, mass` or `visualDuration, bounce` | `{ mode, …, duration, easing }`; `easing` is a `cubic-bezier(…)` or sampled `linear(…)` string for a CSS transition; a spring's `duration` is its settle time |
| `spring` | `mode: "time"` or `"physics"`, `visualDuration, bounce, stiffness, damping, mass` | `{ stiffness, damping, mass }`, plus the time pair when tuned by feel; that pair resolves exactly as Motion's `{ visualDuration, bounce }` does, bounce −1 to 1 |
| `cubicbezier` | `value: [x1, y1, x2, y2]` | `[x1, y1, x2, y2]`, x 0 to 1, y −1 to 2 |
| `progress` | `value`, `duration` (ms a play takes), `loop` | number, 0 to 1; its button plays it, and `loop` wraps |
| `plot` | `expr` or `fn`, `xMin, xMax, yMin, yMax, samples, editable` | the expression string, `""` when drawn from `fn` |
| `monitor` | `get: () => number` (or a string), or `value`, `graph, view, min, max, interval, rows, decimals` | none; it watches |
| `fpsgraph` | none | none; a frame-rate graph |
| `button` | `action, label` | none |
| `buttongroup` | `buttons: { Label: fn }` or `[{ label, action }]` | none |
| `separator` | none | none |
| `tabs` | `pages: { Title: schema }`, keyed by the tab's title | nested under each title's slug, lower-case with other characters as `-`: `pages: { Layout: { gap } }` reads as `params.tabs.layout.gap` |

## The less obvious forms, written out

An object-valued control hands back its fields and, where CSS has a shorthand, a ready `css` string:

```js
const panel = tweaks("Card", {
  pad: { type: "sides", value: "12px 16px" },
  corner: { type: "sides", value: 12, corners: true },
  offset: { type: "point", value: { x: 0, y: 8 } },
  fill: "linear-gradient(135deg, #f97316, #7c3aed)",
  shadow: { type: "shadow", x: 0, y: 8, blur: 24, spread: 0, color: "#0000004d" },
  hover: { type: "motion", mode: "spring", visualDuration: 0.3, bounce: 0.2 },
  more: { type: "tabs", pages: { Layout: { gap: [8, 0, 40, 1] }, Type: { weight: [500, 100, 900, 100] } } },
  replay: { action: () => { card.animate({ scale: [0.9, 1] }, panel.params.hover.duration); } },
});
const apply = (p) => {
  card.style.padding = p.pad.css;
  card.style.borderRadius = p.corner.css;
  card.style.translate = `${p.offset.x}px ${p.offset.y}px`;
  card.style.background = p.fill;
  card.style.boxShadow = p.shadow.css;
  card.style.transition = `scale ${p.hover.duration}ms ${p.hover.easing}`;
  card.style.gap = `${p.more.layout.gap}px`;
};
panel.on(apply);
panel.ready.then(() => apply(panel.params));
```

## The panel

`tweaks(name, schema, options?)` returns synchronously.

- `panel.el`: append it. `panel.params`: live values only, nested like the schema, updated in place.
- `panel.on((params, changedKey) => …)`: fires on every change; returns an unsubscribe function. `changedKey` is the control's dotted path, as `set()` and `changes()` name it (`size` at the top, `card.size` in a folder), or `undefined` when many changed at once (a reset, a restore, `setMany`).
- `panel.ready`: resolves once lazy controls have built and, for a panel persisting an image control, its stored images are back; when they arrive, `on()` fires once more with no changed key.
- `panel.set("folder.key", value)` and `panel.setMany({ "folder.key": v, other: w })`: write from code; dotted paths reach nested controls; a key no control has is refused with a console warning, and a number past a hard range clamps; `{ silent: true }` skips your listeners.
- `panel.changes()`: the values that differ from their defaults, keyed by dotted path. `panel.reset(path?)` restores defaults, or a folder's; `panel.randomize(path?)` rolls each value within its range.
- `panel.toJSON()` and `panel.fromJSON(state)`: every value, nested, plus folder and tab UI state, JSON-safe; `JSON.stringify(panel)` uses it.
- `panel.setTheme(theme)`, `panel.setName(name)`; `panel.undo()` and `panel.redo()` with `undo: true`; `savePreset`, `loadPreset`, `deletePreset` and `presets()` with `persist`.
- `panel.destroy()`: removes it and releases every listener.

Options, the third argument: `theme` (token overrides), `persist` (a localStorage key, or `true` to key by name; turns presets on; one key per live panel), `presets: false`, `floating: true` or `{ x, y }`, `draggable: false` to pin, `toolbar: false`, `undo: true`, `onReset`, `strings` (its words, by key), and `shadow: true` (a shadow root the page's own rules can't reach; `el` is its host, themed by `--twk-*` there).

Every panel drags by its header and lifts into a floating layer on the first drag; `floating` starts it there. Its placement is plain `.twk-panel` CSS, so a class of yours loaded after `tweakit/css` overrides it.

An Escape the panel handles (closing a pane, restoring a field, undoing a drag) stops at the document.

## Copy and paste: how tuned values come back to you

The panel's toolbar copy button puts JSON on the clipboard. A click copies the full values snapshot, nested like the schema. Shift-click copies only what changed, as a flat map keyed by dotted path, the shape `setMany()` takes:

```json
{ "radius": 22, "shadow.blur": 28, "tint": "oklch(72% 0.14 290)" }
```

The person pastes that JSON to you; then:

1. Find the `tweaks(name, …)` call whose schema holds those keys. The panel's title is its name.
2. For each key, change the default in the schema: the first element of a slider tuple, the bare value, or `value:` in a `{ type }` form. A key like `shadow.blur` is `blur` inside the `shadow` folder. A control whose value is an object (shadow, sides, motion, spring, point) comes back whole under its own key: copy its fields onto the `{ type }` form, less the derived `css`, a motion's `easing` and spring `duration`.
3. Leave the panel code in place and run the build.

## Markup instead of a schema

`enhance(root = document)` upgrades the `[data-twk]` elements under it in place: `<div data-twk="slider" data-label="Blur" data-value="12" data-max="40"></div>`, a control's options as `data-*` attributes, inside a `.twk-panel` shell or bare. Importing the kit binds nothing; `import "tweakit/auto"` runs `enhance()` once the page has parsed. Each host dispatches a bubbling `twk:change` event with `{ key, value }`. Details: https://ryankiley.github.io/tweakit/markup.md

## One control without a panel

`mountControl(host, value, { key, label, onChange })` builds one control from any single-control schema value (not a folder or tabs) into your element and returns `{ el, set, get, destroy, ready }`. `createColorPicker({ value, mode, onChange })` is the color editor alone.

## Theming

The panel is dark by default and follows the system scheme; `data-twk-scheme="light"` or `"dark"` on any ancestor pins it. `theme` takes `--twk-*` tokens (`"--twk-accent"`, `"--twk-radius"`, `"--twk-width"` and more) as CSS values; any other key is skipped with a console warning. Details: https://ryankiley.github.io/tweakit/theming.md

## What tweakit does not do

- It never edits source files, and it persists only when `persist` is set: values to localStorage, as `{ v: 1, values, defaults }`, and uploaded images to IndexedDB. Values leave through the clipboard, `panel.changes()` or `panel.toJSON()`.
- It has no production switch. Gate the panel in your code, for example behind `import.meta.env.DEV`.
- `params` is a plain object, updated in place: subscribe with `on()`.

## Checks

The build passes. The stylesheet is imported once. After `panel.ready`, `panel.params` has the keys the schema declares, and moving a control changes the component.
