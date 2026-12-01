import assert from "node:assert/strict";
import { test } from "node:test";
import { scenarios } from "../examples/scenarios.ts";
import { dec, fmt, round } from "../src/decimal.ts";
import { totals } from "../src/index.ts";

test("decimals do not drift like floats", () => {
  assert.equal(fmt(dec(0.1) + dec(0.2)), "0.3");
  assert.equal(fmt(round(dec("1.005"))), "1.01"); // float would give 1.00
  assert.equal(fmt(round(dec("-1.005"))), "-1.01");
  assert.equal(fmt(dec("1250.00"), 2), "1250.00");
  assert.throws(() => dec("12,5"));
});

test("temel satış: discount, mixed VAT rates, per-line rounding", () => {
  const t = totals(scenarios["temel-satis"]);
  assert.deepEqual(t.lines.map((l) => [l.gross, l.discount, l.net, l.vat]), [
    ["3750.00", "375.00", "3375.00", "675.00"],
    ["2000.00", "0.00", "2000.00", "400.00"],
    ["199.90", "0.00", "199.90", "19.99"],
  ]);
  assert.equal(t.lineExtension, "5949.90");
  assert.equal(t.allowance, "375.00");
  assert.equal(t.taxExclusive, "5574.90");
  assert.equal(t.vat, "1094.99");
  assert.equal(t.payable, "6669.89");
  assert.deepEqual(t.vatBreakdown, [
    { rate: "20", taxable: "5375.00", amount: "1075.00" },
    { rate: "10", taxable: "199.90", amount: "19.99" },
  ]);
});

test("tevkifat: 602 fills 9/10 and payable drops by the withheld VAT", () => {
  const t = totals(scenarios["ticari-tevkifat"]);
  assert.equal(t.vat, "10000.00");
  assert.equal(t.withholding, "9000.00");
  assert.equal(t.payable, "51000.00");
  assert.deepEqual(t.withholdingBreakdown, [{ code: "602", percent: "90", amount: "9000.00" }]);
});

test("istisna: zero VAT keeps its exemption code in the breakdown", () => {
  const t = totals(scenarios["istisna"]);
  assert.equal(t.vat, "0.00");
  assert.equal(t.payable, "6000.00");
  assert.equal(t.vatBreakdown[0].exemptionCode, "335");
});

test("fixed-amount discount", () => {
  const t = totals({ ...scenarios["temel-satis"], lines: [{ name: "x", quantity: 1, unitPrice: 100, vatRate: 20, discount: { amount: "12.50" } }] });
  assert.equal(t.taxExclusive, "87.50");
  assert.equal(t.vat, "17.50");
});

test("ÖTV (nispi) is added to the KDV base", () => {
  const t = totals(scenarios["otv-arac"]);
  assert.equal(t.taxExclusive, "1000000.00");
  assert.equal(t.excise, "800000.00");
  assert.equal(t.vat, "360000.00"); // %20 × (1.000.000 + 800.000)
  assert.equal(t.taxInclusive, "2160000.00");
  assert.equal(t.payable, "2160000.00");
  assert.deepEqual(t.exciseBreakdown, [{ code: "9077", percent: "80", taxable: "1000000.00", amount: "800000.00" }]);
  assert.deepEqual(t.vatBreakdown, [{ rate: "20", taxable: "1800000.00", amount: "360000.00" }]);
});

test("ÖTV (maktu) amount, mixed with a line without ÖTV", () => {
  const t = totals(scenarios["otv-akaryakit"]);
  assert.equal(t.taxExclusive, "2200.00");
  assert.equal(t.excise, "1500.00");
  assert.equal(t.vat, "740.00"); // %20 × (2000 + 1500) + %20 × 200
  assert.equal(t.taxInclusive, "4440.00");
  assert.deepEqual(t.exciseBreakdown, [{ code: "0071", taxable: "2000.00", amount: "1500.00" }]);
});
