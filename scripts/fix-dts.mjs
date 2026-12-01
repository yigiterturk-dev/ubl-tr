// tsc rewrites ".ts" imports to ".js" in emitted JS but not in .d.ts files; do the same there.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
for (const f of readdirSync("dist").filter((f) => f.endsWith(".d.ts"))) {
  const p = `dist/${f}`;
  writeFileSync(p, readFileSync(p, "utf8").replace(/(from\s+"\.\/[^"]+)\.ts"/g, '$1.js"'));
}
