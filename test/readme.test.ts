// Keeps the README example compiling and correct.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toXML, totals, validate } from "../src/index.ts";

const fatura = {
  profile: "TEMELFATURA",
  type: "SATIS",
  id: "ABC2026000000001",
  issueDate: "2026-11-15",
  supplier: {
    vkn: "1234567801",
    name: "Örnek Yazılım A.Ş.",
    taxOffice: "Kadıköy",
    address: { street: "Moda Cad.", buildingNumber: "12", district: "Kadıköy", city: "İstanbul" },
  },
  customer: {
    tckn: "11111111110",
    firstName: "Ayşe",
    lastName: "Yılmaz",
    address: { district: "Atakum", city: "Samsun" },
  },
  lines: [
    { name: "Yazılım lisansı", quantity: 3, unitPrice: "1250.00", vatRate: 20, discount: { percent: 10 } },
    { name: "Kurulum", quantity: 2.5, unitCode: "HUR", unitPrice: 800, vatRate: 20 },
  ],
} as const;

const issues = validate(fatura); // [] veya [{ severity, path: "lines[0].vatRate", message: "..." }]
const t = totals(fatura); // { taxExclusive: "5375.00", vat: "1075.00", payable: "6450.00", ... }
const xml = toXML(fatura); // '<?xml version="1.0" encoding="UTF-8"?><Invoice ...'

test("README example", () => {
  assert.deepEqual(issues.filter((i) => i.severity === "error"), []);
  assert.equal(t.taxExclusive, "5375.00");
  assert.equal(t.vat, "1075.00");
  assert.equal(t.payable, "6450.00");
  assert.match(xml, /^<\?xml/);
});
