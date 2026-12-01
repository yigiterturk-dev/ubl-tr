import assert from "node:assert/strict";
import { test } from "node:test";
import { scenarios } from "../examples/scenarios.ts";
import { type InvoiceInput, isValidTckn, isValidVkn, validate } from "../src/index.ts";

const errors = (i: InvoiceInput) => validate(i).filter((x) => x.severity === "error").map((x) => x.path);
const base = scenarios["temel-satis"];

test("every example scenario is valid", () => {
  for (const [name, s] of Object.entries(scenarios)) assert.deepEqual(errors(s), [], name);
});

test("TCKN and VKN checksums", () => {
  assert.equal(isValidTckn("11111111110"), true);
  assert.equal(isValidTckn("11111111111"), false);
  assert.equal(isValidTckn("01111111110"), false);
  assert.equal(isValidVkn("1111111114"), true);
  assert.equal(isValidVkn("1111111115"), false);
});

test("a bad VKN checksum is only a warning (GİB test numbers fail it)", () => {
  const w = validate(base).filter((x) => x.severity === "warning").map((x) => x.path);
  assert.deepEqual(w, ["supplier.vkn"]);
});

test("invoice number format", () => {
  assert.deepEqual(errors({ ...base, id: "AB2026000000001" }), ["id"]);
  assert.deepEqual(errors({ ...base, id: "abc2026000000001" }), ["id"]);
});

test("future issue date is rejected like GİB does", () => {
  assert.deepEqual(errors({ ...base, issueDate: "2999-01-01" }), ["issueDate"]);
});

test("zero VAT needs an exemption, and an exemption needs zero VAT", () => {
  assert.deepEqual(errors({ ...base, lines: [{ name: "x", quantity: 1, unitPrice: 1, vatRate: 0 }] }), ["lines[0].exemption"]);
  assert.deepEqual(errors({ ...base, lines: [{ name: "x", quantity: 1, unitPrice: 1, vatRate: 20, exemption: { code: "335", reason: "r" } }] }), ["lines[0].exemption"]);
  assert.deepEqual(errors({ ...base, lines: [{ name: "x", quantity: 1, unitPrice: 1, vatRate: 0, exemption: { code: "999", reason: "r" } }] }), ["lines[0].exemption.code"]);
});

test("withholding rules", () => {
  const line = { name: "x", quantity: 1, unitPrice: 100, vatRate: 20 };
  assert.deepEqual(errors({ ...base, lines: [{ ...line, withholding: { code: "602" } }] }), ["type"]); // SATIS can't withhold
  const tev = scenarios["ticari-tevkifat"];
  assert.deepEqual(errors({ ...tev, lines: [line] }), ["lines"]); // TEVKIFAT without withholding
  assert.deepEqual(errors({ ...tev, lines: [{ ...line, withholding: { code: "601" } }] }), ["lines[0].withholding.percent"]); // 601 is 3/10 or 4/10
  assert.deepEqual(errors({ ...tev, lines: [{ ...line, withholding: { code: "601", percent: 40 } }] }), []);
  assert.deepEqual(errors({ ...tev, lines: [{ ...line, withholding: { code: "601", percent: 50 } }] }), ["lines[0].withholding.percent"]);
});

test("IADE needs references and an allowed profile", () => {
  const iade = scenarios["iade"];
  assert.deepEqual(errors({ ...iade, billingReferences: [] }), ["billingReferences"]);
  assert.deepEqual(errors({ ...iade, profile: "TICARIFATURA" }), ["type"]);
});

test("foreign currency needs a rate", () => {
  assert.deepEqual(errors({ ...scenarios["doviz"], exchangeRate: undefined }), ["exchangeRate"]);
});

test("parties: exactly one of vkn/tckn, names, address", () => {
  assert.deepEqual(errors({ ...base, customer: { ...base.customer, tckn: "11111111110" } }), ["customer", "customer"]);
  assert.deepEqual(errors({ ...base, customer: { tckn: "11111111110", address: { district: "", city: "Samsun" } } }), ["customer", "customer.address.district"]);
});

test("amounts that are not numbers", () => {
  assert.deepEqual(errors({ ...base, lines: [{ name: "x", quantity: "1,5", unitPrice: 1, vatRate: 20 }] }), ["lines[0].quantity"]);
  assert.deepEqual(errors({ ...base, lines: [{ name: "x", quantity: 0, unitPrice: 1, vatRate: 20 }] }), ["lines[0].quantity"]);
});

test("ÖTV code and amount are checked", () => {
  const line = base.lines[0];
  assert.deepEqual(errors({ ...base, lines: [{ ...line, excise: { code: "0015" as never, percent: 10 } }] }), ["lines[0].excise.code"]);
  assert.deepEqual(errors({ ...base, lines: [{ ...line, excise: { code: "0071", amount: -5 } }] }), ["lines[0].excise.amount"]);
  assert.deepEqual(errors({ ...base, lines: [{ ...line, excise: { code: "9077", percent: 45 } }] }), []);
});
