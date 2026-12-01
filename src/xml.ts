import { randomUUID } from "node:crypto";
import { type Calc, EXCISE_NAMES, calculate } from "./calc.ts";
import { type Dec, dec, fmt } from "./decimal.ts";
import type { InvoiceInput, Issue, Party } from "./types.ts";
import { validate } from "./validate.ts";
import { istanbulParts } from "./time.ts";

export class InvoiceValidationError extends Error {
  readonly issues: Issue[];
  constructor(issues: Issue[]) {
    super("Fatura geçersiz:\n" + issues.map((i) => `- ${i.path}: ${i.message}`).join("\n"));
    this.name = "InvoiceValidationError";
    this.issues = issues;
  }
}

export type Node = string | false | undefined | null | Node[];

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function el(name: string, attrs: Record<string, string | undefined> | null, ...children: Node[]): string {
  const a = Object.entries(attrs ?? {})
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => ` ${k}="${esc(v!)}"`)
    .join("");
  const inner = children.flat(Infinity as 1).filter((c): c is string => typeof c === "string").join("");
  return `<${name}${a}>${inner}</${name}>`;
}
/** Text element; skipped when value is empty. */
export const t = (name: string, value: string | undefined, attrs?: Record<string, string | undefined>) =>
  value === undefined || value === "" ? undefined : el(name, attrs ?? null, esc(value));

/**
 * Builds UBL-TR 1.2 invoice XML. Throws InvoiceValidationError when validate() finds errors.
 * The result is unsigned: your e-Fatura / e-Arşiv integrator (özel entegratör) signs and sends it.
 */
export function toXML(input: InvoiceInput): string {
  const errors = validate(input).filter((i) => i.severity === "error");
  if (errors.length) throw new InvoiceValidationError(errors);

  const c = calculate(input);
  const cur = c.currency;
  const amt = (name: string, v: Dec) => t(name, fmt(v, 2), { currencyID: cur });
  const { date, time } =
    input.issueDate instanceof Date ? istanbulParts(input.issueDate) : { date: input.issueDate, time: input.issueTime };

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    el(
      "Invoice",
      {
        xmlns: "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2",
        "xmlns:cac": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
        "xmlns:cbc": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
        "xmlns:ext": "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2",
      },
      // Placeholder the integrator fills with the XAdES signature; GİB's XSD requires it.
      el("ext:UBLExtensions", null, el("ext:UBLExtension", null, el("ext:ExtensionContent", null))),
      t("cbc:UBLVersionID", "2.1"),
      t("cbc:CustomizationID", "TR1.2"),
      t("cbc:ProfileID", input.profile),
      t("cbc:ID", input.id),
      t("cbc:CopyIndicator", "false"),
      t("cbc:UUID", (input.uuid ?? randomUUID()).toUpperCase()),
      t("cbc:IssueDate", date),
      t("cbc:IssueTime", input.issueTime ?? time),
      t("cbc:InvoiceTypeCode", input.type),
      (input.notes ?? []).map((n) => t("cbc:Note", n)),
      t("cbc:DocumentCurrencyCode", cur),
      t("cbc:LineCountNumeric", String(c.lines.length)),
      input.order && el("cac:OrderReference", null, t("cbc:ID", input.order.id), t("cbc:IssueDate", input.order.issueDate)),
      (input.billingReferences ?? []).map((r) =>
        el("cac:BillingReference", null,
          el("cac:InvoiceDocumentReference", null, t("cbc:ID", r.id), t("cbc:IssueDate", r.issueDate), t("cbc:DocumentTypeCode", "IADE")),
        ),
      ),
      signature(input.supplier),
      el("cac:AccountingSupplierParty", null, party(input.supplier)),
      el("cac:AccountingCustomerParty", null, party(input.customer)),
      cur !== "TRY" &&
        el("cac:PricingExchangeRate", null,
          t("cbc:SourceCurrencyCode", cur),
          t("cbc:TargetCurrencyCode", "TRY"),
          t("cbc:CalculationRate", fmt(dec(input.exchangeRate!))),
          t("cbc:Date", date),
        ),
      taxTotal(c, amt),
      withholdingTotal(c.withholdingGroups, amt),
      el("cac:LegalMonetaryTotal", null,
        amt("cbc:LineExtensionAmount", c.lineExtension),
        amt("cbc:TaxExclusiveAmount", c.taxExclusive),
        amt("cbc:TaxInclusiveAmount", c.taxInclusive),
        amt("cbc:AllowanceTotalAmount", c.allowance),
        amt("cbc:PayableAmount", c.payable),
      ),
      c.lines.map((l, i) =>
        el("cac:InvoiceLine", null,
          t("cbc:ID", String(i + 1)),
          t("cbc:InvoicedQuantity", fmt(l.quantity), { unitCode: l.line.unitCode ?? "C62" }),
          amt("cbc:LineExtensionAmount", l.net),
          l.discount > 0n &&
            el("cac:AllowanceCharge", null,
              t("cbc:ChargeIndicator", "false"),
              t("cbc:AllowanceChargeReason", l.line.discount?.reason),
              l.discountPercent !== undefined && t("cbc:MultiplierFactorNumeric", fmt(l.discountPercent / 100n)),
              amt("cbc:Amount", l.discount),
              amt("cbc:BaseAmount", l.gross),
            ),
          taxTotal({
            vat: l.vat,
            excise: l.excise,
            vatGroups: [{ rate: l.vatRate, taxable: l.net + l.excise, amount: l.vat, exemption: l.line.exemption }],
            exciseGroups: l.line.excise ? [{ code: l.line.excise.code, percent: l.excisePercent, taxable: l.net, amount: l.excise }] : [],
          }, amt),
          l.line.withholding &&
            withholdingTotal([{ code: l.line.withholding.code, percent: l.withholdingPercent!, taxable: l.vat, amount: l.withholding }], amt),
          el("cac:Item", null,
            t("cbc:Name", l.line.name),
            l.line.sellerItemId && el("cac:SellersItemIdentification", null, t("cbc:ID", l.line.sellerItemId)),
          ),
          el("cac:Price", null, amt("cbc:PriceAmount", l.unitPrice)),
        ),
      ),
    )
  );
}

function taxTotal(c: Pick<Calc, "vat" | "vatGroups" | "excise" | "exciseGroups">, amt: (n: string, v: Dec) => string | undefined) {
  return el("cac:TaxTotal", null,
    amt("cbc:TaxAmount", c.vat + c.excise),
    c.exciseGroups.map((g) =>
      el("cac:TaxSubtotal", null,
        amt("cbc:TaxableAmount", g.taxable),
        amt("cbc:TaxAmount", g.amount),
        g.percent !== undefined && t("cbc:Percent", fmt(g.percent)),
        el("cac:TaxCategory", null, el("cac:TaxScheme", null, t("cbc:Name", EXCISE_NAMES[g.code]), t("cbc:TaxTypeCode", g.code))),
      ),
    ),
    c.vatGroups.map((g) =>
      el("cac:TaxSubtotal", null,
        amt("cbc:TaxableAmount", g.taxable),
        amt("cbc:TaxAmount", g.amount),
        t("cbc:Percent", fmt(g.rate)),
        el("cac:TaxCategory", null,
          t("cbc:TaxExemptionReasonCode", g.exemption?.code),
          t("cbc:TaxExemptionReason", g.exemption?.reason),
          el("cac:TaxScheme", null, t("cbc:Name", "KDV"), t("cbc:TaxTypeCode", "0015")),
        ),
      ),
    ),
  );
}

function withholdingTotal(groups: Calc["withholdingGroups"], amt: (n: string, v: Dec) => string | undefined) {
  if (!groups.length) return undefined;
  return el("cac:WithholdingTaxTotal", null,
    amt("cbc:TaxAmount", groups.reduce((s, g) => s + g.amount, 0n)),
    groups.map((g) =>
      el("cac:TaxSubtotal", null,
        amt("cbc:TaxableAmount", g.taxable),
        amt("cbc:TaxAmount", g.amount),
        t("cbc:Percent", fmt(g.percent)),
        el("cac:TaxCategory", null, el("cac:TaxScheme", null, t("cbc:TaxTypeCode", g.code))),
      ),
    ),
  );
}

// cac:Signature names who signs (the supplier); the XAdES signature itself goes into UBLExtensions.
export function signature(p: Party) {
  const a = p.address;
  return el("cac:Signature", null,
    t("cbc:ID", p.vkn ?? p.tckn, { schemeID: "VKN_TCKN" }),
    el("cac:SignatoryParty", null,
      el("cac:PartyIdentification", null, p.vkn ? t("cbc:ID", p.vkn, { schemeID: "VKN" }) : t("cbc:ID", p.tckn, { schemeID: "TCKN" })),
      el("cac:PostalAddress", null,
        t("cbc:StreetName", a.street),
        t("cbc:BuildingNumber", a.buildingNumber),
        t("cbc:CitySubdivisionName", a.district),
        t("cbc:CityName", a.city),
        t("cbc:PostalZone", a.postalZone),
        el("cac:Country", null, t("cbc:Name", a.country ?? "Türkiye")),
      ),
    ),
    el("cac:DigitalSignatureAttachment", null, el("cac:ExternalReference", null, t("cbc:URI", "#Signature"))),
  );
}

export function party(p: Party) {
  return el("cac:Party", null, partyContent(p));
}

/** Children of a PartyType element (cac:Party, cac:CarrierParty…). */
export function partyContent(p: Party): Node[] {
  const a = p.address;
  return [
    t("cbc:WebsiteURI", p.website),
    el("cac:PartyIdentification", null, p.vkn ? t("cbc:ID", p.vkn, { schemeID: "VKN" }) : t("cbc:ID", p.tckn, { schemeID: "TCKN" })),
    p.vkn && el("cac:PartyName", null, t("cbc:Name", p.name)),
    el("cac:PostalAddress", null,
      t("cbc:StreetName", a.street),
      t("cbc:BuildingNumber", a.buildingNumber),
      t("cbc:CitySubdivisionName", a.district),
      t("cbc:CityName", a.city),
      t("cbc:PostalZone", a.postalZone),
      el("cac:Country", null, t("cbc:Name", a.country ?? "Türkiye")),
    ),
    p.taxOffice && el("cac:PartyTaxScheme", null, el("cac:TaxScheme", null, t("cbc:Name", p.taxOffice))),
    (p.phone || p.email) && el("cac:Contact", null, t("cbc:Telephone", p.phone), t("cbc:ElectronicMail", p.email)),
    p.tckn && el("cac:Person", null, t("cbc:FirstName", p.firstName), t("cbc:FamilyName", p.lastName)),
  ];
}
