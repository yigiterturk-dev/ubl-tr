// Writes every sample invoice and despatch note as XML into the given folder.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { despatches } from "../examples/despatch.ts";
import { scenarios } from "../examples/scenarios.ts";
import { despatchToXML, toXML } from "../src/index.ts";

const dir = process.argv[2] ?? "conformance/out";
mkdirSync(dir, { recursive: true });
for (const [name, input] of Object.entries(scenarios)) {
  writeFileSync(join(dir, `${name}.xml`), toXML(input));
  console.log(`${name}.xml (${input.profile})`);
}
for (const [name, input] of Object.entries(despatches)) {
  writeFileSync(join(dir, `${name}.xml`), despatchToXML(input));
  console.log(`${name}.xml (e-İrsaliye)`);
}
