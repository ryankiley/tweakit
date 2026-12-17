/* image-store.ts on its own, against a stub IndexedDB whose opens settle when the test says: its one connection slot. */
import test from "node:test";
import assert from "node:assert/strict";
import { bundle } from "./_bundle.mjs";

// An open that never settles reads as unavailable after 3 s, and a later call opens afresh. If the stuck open then
// errors, its handler mustn't clear the slot the fresh one holds: that left a live connection behind and opened a third.
test("an open that timed out and errors late leaves the open after it in the slot", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const opens = [],
    saved = [globalThis.indexedDB, globalThis.IDBKeyRange];
  globalThis.indexedDB = { open: () => (opens.push({}), opens.at(-1)) };
  globalThis.IDBKeyRange = { bound: () => ({}) };
  try {
    const store = await bundle("src/tweaks/image-store.ts");
    const s = store.bind(
      "k",
      new Map(),
      () => {},
      () => null,
      () => true,
    );
    const conn = {
      transaction: () => {
        const tx = { objectStore: () => ({ get: () => ({ result: "data:x" }) }) };
        queueMicrotask(() => tx.oncomplete?.());
        return tx;
      },
      close() {},
    };
    const first = s.fetch("tw-image:a");
    t.mock.timers.tick(3000);
    assert.equal(await first, null, "the stuck open reads as unavailable");
    const second = s.fetch("tw-image:a");
    opens[1].result = conn;
    opens[1].onsuccess();
    await second;
    opens[0].onerror(); // the first open, long after its timeout
    const third = s.fetch("tw-image:a");
    await new Promise((r) => setImmediate(r));
    assert.equal(opens.length, 2, "the second connection is still the one in use");
    assert.equal(await third, "data:x");
  } finally {
    [globalThis.indexedDB, globalThis.IDBKeyRange] = saved;
  }
});
