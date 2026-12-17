# Tweakit

[![npm](https://img.shields.io/npm/v/tweakit)](https://www.npmjs.com/package/tweakit)

Tweakit is a panel for tuning values in a running page. Pass it a plain object and it builds a control for
each value: sliders, toggles, lists, a wide-gamut color picker, and editors for gradients, shadows,
easing and springs, with no dependencies.

**[Docs & live examples →](https://ryankiley.github.io/tweakit/)**

## Install

```
npm install tweakit
```

## Use

```js
import { tweaks } from "tweakit";
import "tweakit/css";

const panel = tweaks("Card", {
  blur: [24, 0, 100, 1],          // slider
  visible: true,                   // checkbox
  blend: ["normal", "multiply"],   // list
  tint: "#7C5CFF",                 // color picker
});
document.body.append(panel.el);
panel.on((values) => { /* values.blur, values.tint, … */ });
```

Tweakit has no production switch, so show the panel only in development (`import.meta.env.DEV`).
Every control, the panel API and theming are on the [docs site](https://ryankiley.github.io/tweakit/).

## In React (or Vue, Svelte, Solid)

The panel isn’t a component. Create it once when yours mounts, copy its values into state, and
destroy it on unmount:

```jsx
import { useEffect, useRef, useState } from "react";
import { tweaks } from "tweakit";
import "tweakit/css";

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

## Coding agents

Or have a coding agent set it up:

```text
Install tweakit in this repo. Read https://ryankiley.github.io/tweakit/AGENTS.md first.
Install it with this project's package manager, import "tweakit/css", and add one panel with
a few controls to an existing component so I can tune it live. Bind the values to its styles.
Verify the build.
```

The guide it reads also ships in the package, at `node_modules/tweakit/AGENTS.md`, so it always
matches the installed version. To keep it in reach, add this to your project’s `AGENTS.md` or
`CLAUDE.md`:

```md
This project uses tweakit. Explore the code first, then read node_modules/tweakit/AGENTS.md
before writing tweakit code; prefer it over what you remember. Values tuned in a panel arrive
as JSON from its copy button; apply them to the schema defaults in source, not to the panel.
```

## CommonJS

Tweakit is an ES module only. In a CommonJS project, set `"type": "module"` in package.json or load
it with `await import("tweakit")`. TypeScript under `moduleResolution: node16` needs the same, and
a `.cts` file there imports the types as
`import type { Schema } from "tweakit" with { "resolution-mode": "import" }`.

## Develop

```
npm install
npm run build
npm test
```

The build runs on Node 20 or newer; the tests need Node 22.22, 24.15 or newer. Contributions are
welcome: see [CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md) for security issues.

## Credits

Inspired by Tweakpane and dialkit. Toolbar and control icons from Hugeicons; see
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
