// Writes every scenario in examples/scenarios.ts as XML into the given folder.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scenarios } from "../examples/scenarios.ts";
import { toXML } from "../src/index.ts";

const dir = process.argv[2] ?? "conformance/out";
mkdirSync(dir, { recursive: true });
for (const [name, input] of Object.entries(scenarios)) {
  writeFileSync(join(dir, `${name}.xml`), toXML(input));
  console.log(`${name}.xml (${input.profile})`);
}
