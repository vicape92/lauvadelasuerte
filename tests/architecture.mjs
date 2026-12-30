import ts from "typescript";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname, relative, sep } from "node:path";
test("El dominio y la aplicación solo importan hacia el interior", () => {
  for (const layer of ["domain", "application"]) {
    const base = resolve("src", layer);
    for (const path of readdirSync(base, { recursive: true }).filter((p) =>
      p.endsWith(".ts"),
    )) {
      const file = resolve(base, path);
      const imports = ts.preProcessFile(
        readFileSync(file, "utf8"),
        true,
        true,
      ).importedFiles;
      for (const { fileName } of imports) {
        const target = relative(
          resolve("src"),
          resolve(dirname(file), fileName),
        )
          .split(sep)
          .join("/");
        assert.ok(
          fileName.startsWith(".") &&
            (target.startsWith("domain/") ||
              (layer === "application" && target.startsWith("application/"))),
          path + " → " + fileName,
        );
      }
    }
  }
});
