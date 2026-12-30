import { mkdir, opendir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Margen de una hora para la purga periódica.
const ageLimit = (30 * 24 - 1) * 3600000;
const version = "ranking-es-v1";

export async function storage(root) {
  const folder = join(root, version);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  return {
    async put(key, text) {
      try {
        await writeFile(join(root, key), text, { flag: "wx", mode: 0o600 });
        return true;
      } catch (error) {
        if (error.code === "EEXIST") return false;
        throw error;
      }
    },
    delete: (key) => rm(join(root, key), { force: true }),
    async purge(now = Date.now()) {
      for await (const entry of await opendir(folder)) {
        if (!entry.isFile() || !/^[a-f0-9]{64}\.txt$/.test(entry.name)) continue;
        const path = join(folder, entry.name);
        const info = await stat(path, { throwIfNoEntry: false });
        if (info && now - info.mtimeMs >= ageLimit) await rm(path, { force: true });
      }
    },
  };
}
