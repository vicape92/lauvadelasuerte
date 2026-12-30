import { opendir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { ageLimit, consent, storage } from "./storage.js";
import { validateWish } from "../src/domain/wish.ts";

export async function importFiles(root, db) {
  const counts = { imported: 0, expired: 0, duplicates: 0 };
  const folder = join(root, consent);
  for await (const file of await opendir(folder)) {
    if (!file.isFile() || !/^[a-f0-9]{64}\.txt$/.test(file.name)) continue;
    const path = join(folder, file.name);
    const { mtime } = await stat(path);
    if (Date.now() - mtime >= ageLimit) {
      counts.expired++;
      continue;
    }
    const message = (await readFile(path, "utf8")).trimEnd();
    const wish = validateWish({ message, material: 0, from: "", to: "" });
    const saved = await db.put(file.name.slice(0, -4), wish.message, mtime.toISOString());
    counts[saved ? "imported" : "duplicates"]++;
  }
  return counts;
}

if (import.meta.main)
  console.log(await importFiles(process.env.WISH_DIR || "/var/lib/lauva", storage()));
