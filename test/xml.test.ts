import assert from "node:assert/strict";
import { test } from "node:test";
import { scenarios } from "../examples/scenarios.ts";
import { InvoiceValidationError, toXML } from "../src/index.ts";

test("throws with the issues instead of writing a bad invoice", () => {
  assert.throws(() => toXML({ ...scenarios["temel-satis"], id: "x" }), (e: unknown) => {
    assert.ok(e instanceof InvoiceValidationError);
    assert.equal(e.issues[0].path, "id");
    return true;
  });
});

test("escapes text", () => {
  const xml = toXML({ ...scenarios["temel-satis"], notes: [`<b>"A & B"</b>`] });
  assert.match(xml, /<cbc:Note>&lt;b&gt;&quot;A &amp; B&quot;&lt;\/b&gt;<\/cbc:Note>/);
});

test("Date input is read in Istanbul time", () => {
  const xml = toXML({ ...scenarios["earsiv-bireysel"], issueDate: new Date("2026-11-27T21:15:00Z") });
  assert.match(xml, /<cbc:IssueDate>2026-11-28<\/cbc:IssueDate>/);
  assert.match(xml, /<cbc:IssueTime>00:15:00<\/cbc:IssueTime>/);
});

test("individual customer is written as cac:Person", () => {
  const xml = toXML(scenarios["earsiv-bireysel"]);
  assert.match(xml, /<cbc:ID schemeID="TCKN">11111111110<\/cbc:ID>/);
  assert.match(xml, /<cac:Person><cbc:FirstName>Ayşe<\/cbc:FirstName><cbc:FamilyName>Yılmaz<\/cbc:FamilyName><\/cac:Person>/);
});

test("generates an upper-case ETTN when none is given", () => {
  const { uuid, ...rest } = scenarios["temel-satis"];
  assert.match(toXML(rest), /<cbc:UUID>[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}<\/cbc:UUID>/);
});
