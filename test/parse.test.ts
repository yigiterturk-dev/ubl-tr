import assert from "node:assert/strict";
import { test } from "node:test";
import { scenarios } from "../examples/scenarios.ts";
import { fromXML, toXML, totals } from "../src/index.ts";

for (const [name, input] of Object.entries(scenarios)) {
  test(`round-trip: ${name}`, () => {
    const xml = toXML(input);
    const { input: parsed, declared } = fromXML(xml);
    assert.equal(toXML(parsed), xml);
    const t = totals(input);
    assert.deepEqual(totals(parsed), t);
    assert.equal(declared.payable, t.payable);
    assert.equal(declared.taxInclusive, t.taxInclusive);
    assert.equal(declared.withholding ?? "0.00", t.withholding);
  });
}

test("declared totals expose a tampered document", () => {
  const xml = toXML(scenarios["temel-satis"]).replace(/(<cbc:PayableAmount currencyID="TRY">)[^<]+/, "$1999.99");
  const { input, declared } = fromXML(xml);
  assert.notEqual(declared.payable, totals(input).payable);
});

test("rejects non-invoice XML", () => {
  assert.throws(() => fromXML("<DespatchAdvice/>"), /Invoice/);
});

test("reads GİB's own sample invoice", async () => {
  const { readFileSync, existsSync } = await import("node:fs");
  const f = "conformance/gib/efatura/e-FaturaPaketi/xml/1_TEMEL_FATURA.xml";
  if (!existsSync(f)) return; // GİB package is downloaded by conformance/fetch.py
  const { input, declared } = fromXML(readFileSync(f, "utf8"));
  assert.equal(input.profile, "TEMELFATURA");
  assert.ok(input.lines.length > 0);
  assert.ok(declared.payable);
});
