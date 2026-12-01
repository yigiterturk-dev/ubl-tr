import { XMLParser } from "fast-xml-parser";
import { dec, fmt } from "./decimal.ts";
import type { ExciseCode, InvoiceInput, Line, Party } from "./types.ts";

/** Amounts as written in the document's cac:LegalMonetaryTotal / cac:TaxTotal. */
export interface DeclaredTotals {
  lineExtension?: string;
  taxExclusive?: string;
  taxInclusive?: string;
  allowance?: string;
  payable?: string;
  /** Σ cac:TaxTotal/cbc:TaxAmount (KDV + ÖTV) */
  tax?: string;
  /** Σ cac:WithholdingTaxTotal/cbc:TaxAmount */
  withholding?: string;
}

export interface ParsedInvoice {
  input: InvoiceInput;
  declared: DeclaredTotals;
}

type X = Record<string, any>;

const ARRAYS = new Set([
  "Note", "BillingReference", "InvoiceLine", "TaxTotal", "TaxSubtotal", "WithholdingTaxTotal", "AllowanceCharge", "PartyIdentification",
]);

const parser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  parseTagValue: false, // keep "0012" and "1250.00" as written
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  isArray: (name) => ARRAYS.has(name),
});

/** Text of an element that may carry attributes ({ "#text": ..., "@x": ... }). */
const txt = (v: unknown): string | undefined =>
  v === undefined || v === null ? undefined : typeof v === "object" ? (v as X)["#text"] : String(v);

const arr = <T>(v: T[] | T | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

function party(p: X | undefined): Party {
  if (!p) throw new Error("Party is missing");
  const ids = arr<X>(p.PartyIdentification).map((i) => i.ID);
  const id = (scheme: string) => txt(ids.find((i) => i?.["@schemeID"] === scheme));
  const a = p.PostalAddress ?? {};
  const out: Party = {
    address: {
      ...(a.StreetName !== undefined && { street: txt(a.StreetName) }),
      ...(a.BuildingNumber !== undefined && { buildingNumber: txt(a.BuildingNumber) }),
      district: txt(a.CitySubdivisionName) ?? "",
      city: txt(a.CityName) ?? "",
      ...(a.PostalZone !== undefined && { postalZone: txt(a.PostalZone) }),
      ...(a.Country?.Name !== undefined && { country: txt(a.Country.Name) }),
    },
  };
  const vkn = id("VKN"), tckn = id("TCKN");
  if (vkn) out.vkn = vkn;
  if (tckn) out.tckn = tckn;
  if (p.PartyName?.Name !== undefined) out.name = txt(p.PartyName.Name);
  if (p.Person) {
    out.firstName = txt(p.Person.FirstName);
    out.lastName = txt(p.Person.FamilyName);
  }
  if (p.PartyTaxScheme?.TaxScheme?.Name !== undefined) out.taxOffice = txt(p.PartyTaxScheme.TaxScheme.Name);
  if (p.Contact?.Telephone !== undefined) out.phone = txt(p.Contact.Telephone);
  if (p.Contact?.ElectronicMail !== undefined) out.email = txt(p.Contact.ElectronicMail);
  if (p.WebsiteURI !== undefined) out.website = txt(p.WebsiteURI);
  return out;
}

const EXCISE = new Set(["0071", "9077", "0073", "0074", "0075", "0076", "0077"]);

function line(l: X): Line {
  const qty = l.InvoicedQuantity;
  const out: Line = {
    name: txt(l.Item?.Name) ?? "",
    quantity: txt(qty) ?? "",
    unitPrice: txt(l.Price?.PriceAmount) ?? "",
    vatRate: "0",
  };
  const unit = qty?.["@unitCode"];
  if (unit && unit !== "C62") out.unitCode = unit;

  const discount = arr<X>(l.AllowanceCharge).find((c) => txt(c.ChargeIndicator) === "false");
  if (discount) {
    const reason = txt(discount.AllowanceChargeReason);
    const factor = txt(discount.MultiplierFactorNumeric);
    out.discount = factor !== undefined
      ? { percent: fmt(dec(factor) * 100n), ...(reason && { reason }) }
      : { amount: txt(discount.Amount) ?? "0", ...(reason && { reason }) };
  }

  for (const s of arr<X>(l.TaxTotal).flatMap((t) => arr<X>(t.TaxSubtotal))) {
    const code = txt(s.TaxCategory?.TaxScheme?.TaxTypeCode);
    if (code === "0015") {
      out.vatRate = txt(s.Percent) ?? "0";
      const exCode = txt(s.TaxCategory?.TaxExemptionReasonCode);
      if (exCode) out.exemption = { code: exCode, reason: txt(s.TaxCategory?.TaxExemptionReason) ?? "" };
    } else if (code && EXCISE.has(code)) {
      const p = txt(s.Percent);
      out.excise = p !== undefined ? { code: code as ExciseCode, percent: p } : { code: code as ExciseCode, amount: txt(s.TaxAmount) ?? "0" };
    }
  }
  const wh = arr<X>(l.WithholdingTaxTotal).flatMap((t) => arr<X>(t.TaxSubtotal))[0];
  if (wh) out.withholding = { code: txt(wh.TaxCategory?.TaxScheme?.TaxTypeCode) ?? "", percent: txt(wh.Percent) ?? "" };
  if (l.Item?.SellersItemIdentification?.ID !== undefined) out.sellerItemId = txt(l.Item.SellersItemIdentification.ID);
  return out;
}

/**
 * Reads a UBL-TR invoice XML (e-Fatura / e-Arşiv) back into the same shape toXML() takes,
 * plus the totals the document declares. Signature and envelope are ignored.
 * Throws when the document is not a UBL Invoice.
 */
export function fromXML(xml: string): ParsedInvoice {
  const doc = parser.parse(xml) as X;
  const inv = doc.Invoice as X | undefined;
  if (!inv) throw new Error("Not a UBL Invoice document (root element must be Invoice).");

  const currency = txt(inv.DocumentCurrencyCode) ?? "TRY";
  const input: InvoiceInput = {
    profile: txt(inv.ProfileID) as InvoiceInput["profile"],
    type: txt(inv.InvoiceTypeCode) as InvoiceInput["type"],
    id: txt(inv.ID) ?? "",
    uuid: txt(inv.UUID),
    issueDate: txt(inv.IssueDate) ?? "",
    supplier: party(inv.AccountingSupplierParty?.Party),
    customer: party(inv.AccountingCustomerParty?.Party),
    lines: arr<X>(inv.InvoiceLine).map(line),
  };
  if (inv.IssueTime !== undefined) input.issueTime = txt(inv.IssueTime);
  if (currency !== "TRY") {
    input.currency = currency;
    input.exchangeRate = txt(inv.PricingExchangeRate?.CalculationRate);
  }
  const notes = arr<unknown>(inv.Note).map(txt).filter((n): n is string => !!n);
  if (notes.length) input.notes = notes;
  const refs = arr<X>(inv.BillingReference).map((r) => r.InvoiceDocumentReference).filter(Boolean);
  if (refs.length) input.billingReferences = refs.map((r: X) => ({ id: txt(r.ID) ?? "", issueDate: txt(r.IssueDate) ?? "" }));
  if (inv.OrderReference) input.order = { id: txt(inv.OrderReference.ID) ?? "", issueDate: txt(inv.OrderReference.IssueDate) ?? "" };

  const m = inv.LegalMonetaryTotal ?? {};
  const sumOf = (xs: X[]) => (xs.length ? xs.map((x) => txt(x.TaxAmount) ?? "0") : undefined);
  const add = (xs?: string[]) => xs && fmt(xs.reduce((a, b) => a + dec(b), 0n), 2);
  const declared: DeclaredTotals = {
    lineExtension: txt(m.LineExtensionAmount),
    taxExclusive: txt(m.TaxExclusiveAmount),
    taxInclusive: txt(m.TaxInclusiveAmount),
    allowance: txt(m.AllowanceTotalAmount),
    payable: txt(m.PayableAmount),
    tax: add(sumOf(arr<X>(inv.TaxTotal))),
    withholding: add(sumOf(arr<X>(inv.WithholdingTaxTotal))),
  };
  return { input, declared };
}
