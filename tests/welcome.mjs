import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  createWelcomeTracker,
  WELCOME_STORAGE_KEY,
} from "../src/ui/welcome.ts";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, String(v));
    },
  };
}

test("El modal de bienvenida se muestra solo la primera vez y no interrumpe una uva recibida", () => {
  const storage = memoryStorage();
  const firstVisit = createWelcomeTracker(storage);

  assert.equal(firstVisit.shouldShow(true), false);
  assert.equal(firstVisit.hasSeen(), false);

  assert.equal(firstVisit.shouldShow(false), true);
  firstVisit.markSeen();

  assert.equal(storage.getItem(WELCOME_STORAGE_KEY), "1");
  assert.equal(firstVisit.shouldShow(false), false);

  const secondVisit = createWelcomeTracker(storage);
  assert.equal(secondVisit.hasSeen(), true);
  assert.equal(secondVisit.shouldShow(false), false);
});

test("El rastreador de bienvenida tolera almacenamiento bloqueado o inaccesible", () => {
  const broken = {
    getItem() {
      throw new Error("SecurityError");
    },
    setItem() {
      throw new Error("QuotaExceededError");
    },
  };
  const tracker = createWelcomeTracker(broken);

  assert.equal(tracker.shouldShow(false), true);
  assert.doesNotThrow(() => tracker.markSeen());
  assert.equal(tracker.shouldShow(false), false);
});

test("index.html define el diálogo nativo #welcome accesible y sin scripts inline", () => {
  const html = readFileSync(resolve("index.html"), "utf8");
  const match = html.match(/<dialog id="welcome"[\s\S]*?<\/dialog>/);
  assert.ok(match, "Debe existir <dialog id=\"welcome\">");

  const dialog = match[0];
  assert.match(dialog, /closedby="any"/);
  assert.match(dialog, /aria-labelledby="welcome-title"/);
  assert.match(dialog, /<h1 id="welcome-title">/);
  assert.match(dialog, /<form method="dialog"/);
  assert.doesNotMatch(dialog, /\brole="dialog"/);
  assert.doesNotMatch(dialog, /\baria-modal=/);
  assert.doesNotMatch(dialog, /\bon\w+=/i);
  assert.equal((dialog.match(/<li>/g) ?? []).length, 3);
});
