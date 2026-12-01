import assert from "node:assert/strict";
import { test } from "node:test";
import { despatches } from "../examples/despatch.ts";
import { despatchToXML, DespatchValidationError, validateDespatch, type DespatchInput } from "../src/index.ts";

const base = despatches["irsaliye-sofor"];
const errors = (i: DespatchInput) => validateDespatch(i).filter((x) => x.severity === "error").map((x) => x.path);

test("sample despatch notes are valid", () => {
  for (const d of Object.values(despatches)) assert.deepEqual(errors(d), []);
});

test("GİB rules: carrier or driver, driver needs a plate, plate format", () => {
  assert.deepEqual(errors({ ...base, drivers: [], plate: undefined }), ["drivers"]);
  assert.deepEqual(errors({ ...base, plate: undefined }), ["plate"]);
  assert.deepEqual(errors({ ...base, plate: "34 ABC 123" }), ["plate"]);
  assert.deepEqual(errors({ ...base, plate: "99ABC123" }), ["plate"]);
});

test("delivery address needs a valid postal code", () => {
  const customer = { ...base.customer, address: { ...base.customer.address, postalZone: undefined } };
  assert.deepEqual(errors({ ...base, customer }), ["customer.address.postalZone"]);
  assert.deepEqual(errors({ ...base, customer, deliveryAddress: { district: "Sincan", city: "Ankara", postalZone: "06930" } }), []);
});

test("MATBUDAN needs the printed document; despatch time is required", () => {
  assert.deepEqual(errors({ ...base, type: "MATBUDAN" }), ["printedDocument"]);
  assert.deepEqual(errors({ ...base, issueTime: undefined }), ["despatchTime"]);
});

test("XML carries plate, driver, delivery address and lines", () => {
  const xml = despatchToXML(base);
  assert.match(xml, /<cbc:LicensePlateID schemeID="PLAKA">34ABC123<\/cbc:LicensePlateID>/);
  assert.match(xml, /<cbc:NationalityID>11111111110<\/cbc:NationalityID>/);
  assert.match(xml, /<cac:DeliveryAddress>.*<cbc:PostalZone>06420<\/cbc:PostalZone>/s);
  assert.match(xml, /<cbc:DeliveredQuantity unitCode="MTR">25.5<\/cbc:DeliveredQuantity>/);
  assert.match(xml, /<cbc:ActualDespatchTime>08:30:00<\/cbc:ActualDespatchTime>/);
});

test("invalid input throws with every issue", () => {
  assert.throws(() => despatchToXML({ ...base, id: "X", lines: [] }), (e: unknown) => e instanceof DespatchValidationError && e.issues.length === 2);
});
