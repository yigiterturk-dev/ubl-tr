import type { INVOICE_TYPES, PROFILES } from "./codes.ts";

export type Profile = (typeof PROFILES)[number];
export type InvoiceType = (typeof INVOICE_TYPES)[number];
export type Amount = number | string;

export interface Address {
  street?: string;
  buildingNumber?: string;
  /** İlçe (cbc:CitySubdivisionName) */
  district: string;
  /** İl (cbc:CityName) */
  city: string;
  postalZone?: string;
  /** Defaults to "Türkiye". */
  country?: string;
}

export interface Party {
  /** 10-digit tax number for companies. Give either vkn or tckn. */
  vkn?: string;
  /** 11-digit national ID for individuals. Requires firstName and lastName. */
  tckn?: string;
  /** Company title (unvan). Required with vkn. */
  name?: string;
  firstName?: string;
  lastName?: string;
  /** Vergi dairesi */
  taxOffice?: string;
  address: Address;
  phone?: string;
  email?: string;
  website?: string;
}

export interface Line {
  name: string;
  quantity: Amount;
  /** UN/ECE unit code. Defaults to "C62" (adet). KGM = kg, LTR = litre, MTR = metre, HUR = saat. */
  unitCode?: string;
  /** Unit price excluding VAT. */
  unitPrice: Amount;
  /** VAT (KDV) percent, e.g. 20, 10, 1, 0. */
  vatRate: Amount;
  /** Line discount (iskonto): a percent of quantity × unitPrice, or a fixed amount. */
  discount?: { percent: Amount; reason?: string } | { amount: Amount; reason?: string };
  /** Required when vatRate is 0: GİB exemption code and its wording, e.g. { code: "301", reason: "11/1-a Mal İhracatı" }. */
  exemption?: { code: string; reason: string };
  /** Tevkifat. percent is filled from the code when GİB allows only one value. */
  withholding?: { code: string; percent?: Amount };
  /** Seller's item code (cac:SellersItemIdentification). */
  sellerItemId?: string;
}

export interface BillingReference {
  /** 16-character ID of the invoice being returned. */
  id: string;
  issueDate: string;
}

export interface InvoiceInput {
  profile: Profile;
  type: InvoiceType;
  /** 16 characters: 3-letter series + year + 9-digit sequence, e.g. "ABC2026000000001". */
  id: string;
  /** ETTN. Generated when omitted. */
  uuid?: string;
  /** "YYYY-MM-DD", or a Date (read in Europe/Istanbul). */
  issueDate: string | Date;
  /** "HH:MM:SS". Taken from issueDate when it is a Date. */
  issueTime?: string;
  /** ISO 4217. Defaults to TRY. */
  currency?: string;
  /** TRY per 1 unit of currency. Required when currency is not TRY. */
  exchangeRate?: Amount;
  supplier: Party;
  customer: Party;
  lines: readonly Line[];
  notes?: readonly string[];
  /** Required for IADE / TEVKIFATIADE: the invoices being returned. */
  billingReferences?: readonly BillingReference[];
  order?: { id: string; issueDate: string };
}

export interface LineTotals {
  gross: string;
  discount: string;
  net: string;
  vat: string;
  withholding: string;
}

export interface Totals {
  currency: string;
  lines: LineTotals[];
  /** Σ quantity × unitPrice */
  lineExtension: string;
  /** Σ line discounts */
  allowance: string;
  /** Matrah: lineExtension − allowance */
  taxExclusive: string;
  vat: string;
  taxInclusive: string;
  withholding: string;
  /** Ödenecek: taxInclusive − withholding */
  payable: string;
  vatBreakdown: { rate: string; taxable: string; amount: string; exemptionCode?: string }[];
  withholdingBreakdown: { code: string; percent: string; amount: string }[];
}

export interface Issue {
  severity: "error" | "warning";
  /** Where in the input, e.g. "lines[2].vatRate". */
  path: string;
  message: string;
}
