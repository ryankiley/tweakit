/* Standalone controls — the kit's controls without the panel: mountControl() builds one control
 * into a host of your own, createColorPicker() hands out the color editor surface alone. */
import { el, getControl, onReady, setDisabled, valueChanged, isolate, using } from "./shared.js";
import { metaFor, VALUELESS } from "./schema.js";
import { ensureForMetas } from "./lazy.js";
import { createControl } from "./controls/basic.js";
import { addHintMarker } from "./feedback.js";
import type {
  SchemaValue,
  HeldValue,
  KnownType,
  MountOptions,
  MountedControl,
  ColorPickerOptions,
  ColorPicker,
  ColorMode,
  Control,
  Get,
} from "./types.js";
import type { Meta } from "./schema.js";
import type { PickerBody, PickerOptions } from "./controls/color.js";

// Outside a .twk-panel the cascade delivers none of the kit's tokens, so the wrapper carries .twk-portal.
const scope = (cls: string) => el("div", `${cls} twk-standalone twk-portal`);
// Run `build` once the lazy module has landed (synchronously when none is missing), or `fail` if it doesn't or the
// build throws, and settle `ready` once a shadow host's dressing (isolate) has too; the handled fork keeps a failed
// chunk out of the unhandled-rejection channel.
const whenLoaded = <H>(
  metas: Array<Pick<Meta, "type">>,
  build: () => void,
  fail: () => void,
  handle: H,
  dressed?: Promise<unknown>,
): Promise<H> => {
  const pend = ensureForMetas(metas);
  const built = pend
    ? pend.then(build).catch((e) => {
        fail();
        throw e;
      })
    : (build(), null);
  const all = dressed ? Promise.all([built, dressed]) : built;
  if (!all) return Promise.resolve(handle);
  const ready = all.then(() => handle);
  ready.catch(() => {});
  return ready;
};

/** One control from a schema value, into `host`; a folder or tabs set is tweaks()'s to build. */
export function mountControl<const V extends HeldValue>(
  host: Element,
  value: V & KnownType<V>,
  opts?: MountOptions,
): MountedControl;
export function mountControl(host: Element, value: SchemaValue, opts: MountOptions = {}): MountedControl {
  const key = opts.key ?? "value";
  const meta = metaFor(key, value);
  if (!meta || meta.type === "folder" || meta.type === "tabs")
    throw new TypeError(`[tweaks] mountControl: "${key}" is not a single-control schema value`);
  if (opts.label != null) meta.label = String(opts.label); // the option wins over the derived label; "" = no label
  const valued = !VALUELESS.has(meta.type); // display/action controls carry no value: set/get are inert
  const root = scope("twk-control"); // the control fills it in on ready
  const iso = isolate(root, opts.shadow);
  host.append(iso.box);
  // Its life: loading (a set() waits in `parked` for the build), live (`ctrl` holds the value), failed (its chunk didn't
  // load or the control didn't build: inert, as a panel is then, so a set() isn't taken in and lost), or destroyed.
  let phase: "loading" | "live" | "failed" | "destroyed" = "loading",
    ctrl: Control | null = null,
    last: unknown = meta.value,
    parked: [unknown] | null = null;
  // Gated the way the panel gates notify(): a same-value set() stays silent instead of echoing.
  const emit = (v: unknown) => {
    if (!valueChanged(last, v)) return;
    last = v;
    opts.onChange && opts.onChange(v, key);
  };
  const fail = () => {
    if (phase === "loading") phase = "failed";
    parked = null;
  };
  const build = () => {
    if (phase !== "loading") return; // destroy() before the chunk landed — nothing to mount
    ctrl = using(opts.strings, () => createControl(meta, valued ? emit : () => {}));
    if (!ctrl) return fail(); // an empty wrapper
    if (meta.hint) addHintMarker(ctrl.el, meta.hint);
    // Resolved once at mount: with no siblings for a predicate to read, `get` answers undefined.
    const none: Get = () => undefined;
    try {
      if (meta.render && !meta.render(none)) ctrl.el.classList.add("twk-cond-hidden");
    } catch {}
    // each predicate fails on its own
    try {
      const d = typeof meta.disabled === "function" ? meta.disabled(none) : meta.disabled;
      if (d) setDisabled(ctrl.el, true);
    } catch {}
    root.append(ctrl.el);
    phase = "live";
    if (!valued) return;
    last = ctrl.get(); // the form the control opened on
    // a set() from the lazy window applies and announces now
    if (parked) {
      ctrl.set(parked[0]);
      parked = null;
      emit(ctrl.get());
    }
  };
  const handle: MountedControl = {
    el: iso.box,
    set: (v) => {
      if (!valued) return;
      if (phase === "live") {
        ctrl!.set(v);
        emit(ctrl!.get());
      } else if (phase === "loading") parked = [v];
    },
    get: () => (!valued ? undefined : ctrl ? ctrl.get() : parked ? parked[0] : meta.value),
    // onLive listeners release on their next event by this mark
    destroy: () => {
      if (phase === "live" && typeof ctrl!.destroy === "function") ctrl!.destroy();
      phase = "destroyed";
      root.dataset.twkDestroyed = "";
      root.remove();
      iso.end();
    },
    ready: null,
  };
  handle.ready = whenLoaded([meta], build, fail, handle, iso.dressed);
  return handle;
}

/** The color editor surface alone, for a host page that brings its own swatch. */
export function createColorPicker(opts: ColorPickerOptions = {}): ColorPicker {
  const root = scope("twk-color-picker"),
    iso = isolate(root, opts.shadow);
  // As mountControl's: loading (`parked`, `parkedMode`), live (`body`), failed (inert), destroyed.
  let phase: "loading" | "live" | "failed" | "destroyed" = "loading",
    body: PickerBody | null = null,
    last = opts.value,
    parked: [string] | null = null,
    parkedMode: ColorMode = null;
  const emit = (v: string) => {
    if (!valueChanged(last, v)) return;
    last = v;
    opts.onChange && opts.onChange(v);
  };
  const fail = () => {
    if (phase === "loading") phase = "failed";
    parked = parkedMode = null;
  };
  const build = () => {
    if (phase !== "loading") return;
    // registered by the color module beside its control
    const make = getControl<PickerBody, PickerOptions>("colorpicker");
    if (!make) return fail();
    body = using(opts.strings, () => make({ value: opts.value, mode: opts.mode }, emit));
    phase = "live";
    last = body.get();
    root.append(body.el);
    if (parkedMode) body.setMode(parkedMode);
    if (parked) {
      body.set(parked[0]);
      parked = null;
      emit(body.get());
    }
    onReady(body.reflow); // next frame: the thumbs need a real box
  };
  const picker: ColorPicker = {
    el: iso.box,
    set: (v) => {
      if (phase === "live") {
        body!.set(v);
        emit(body!.get());
      } else if (phase === "loading") parked = [v];
    },
    get: () => (body ? body.get() : parked ? parked[0] : opts.value),
    mode: () => (body ? body.mode() : parkedMode || opts.mode || "oklch"),
    setMode: (m) => {
      if (body) body.setMode(m);
      else if (phase === "loading") parkedMode = m;
    },
    reflow: () => {
      if (body) body.reflow();
    },
    destroy: () => {
      phase = "destroyed";
      root.remove();
      iso.end();
    },
    ready: null,
  };
  picker.ready = whenLoaded([{ type: "colorpicker" }], build, fail, picker, iso.dressed);
  return picker;
}
