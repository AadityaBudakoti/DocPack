// Copy @lib/core and @lib/react sources from a local checkout of
// github.com/AadityaBudakoti/react into ui/vendor/lib, and record the commit.
//   node scripts/sync-lib.mjs ../../react
import { cpSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const lib = resolve(process.argv[2] ?? join(here, "../../../react"));
const dest = join(here, "../vendor/lib");

for (const pkg of ["core", "react"]) {
  rmSync(join(dest, pkg), { recursive: true, force: true });
  cpSync(join(lib, "packages", pkg, "src"), join(dest, pkg), { recursive: true });
}
const commit = execFileSync("git", ["-C", lib, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
writeFileSync(join(dest, "SOURCE_COMMIT"), commit + "\n");
console.log(`Synced @lib/core + @lib/react from ${lib} @ ${commit}`);
