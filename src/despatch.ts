import { randomUUID } from "node:crypto";
import { UNIT_CODES } from "./codes.ts";
import { dec, fmt } from "./decimal.ts";
import { istanbulParts } from "./time.ts";
import type { Address, Amount, Issue, Party } from "./types.ts";
import { isValidTckn, party as checkParty } from "./validate.ts";
import { el, party, partyContent, signature, t } from "./xml.ts";

export interface DespatchLine {
  name: string;
  quantity: Amount;
  /** UN/ECE unit code. Defaults to "C62" (adet). */
  unitCode?: string;
  sellerItemId?: string;
}

export interface Driver {
  firstName: string;
  lastName: string;
  /** TC kimlik no (cbc:NationalityID) */
  tckn: string;
}

export interface DespatchInput {
  /** Only TEMELIRSALIYE is supported (HKS and İDİS need sector-specific fields). */
  profile?: "TEMELIRSALIYE";
  /** SEVK (default) or MATBUDAN (a paper despatch note re-issued electronically). */
  type?: "SEVK" | "MATBUDAN";
  /** 16 characters: 3-letter series + year + 9-digit sequence. */
  id: string;
  uuid?: string;
  issueDate: string | Date;
  issueTime?: string;
  /** Actual despatch moment. Defaults to the issue date and time. */
  despatchDate?: string;
  despatchTime?: string;
  supplier: Party;
  /** Receiver of the goods (DeliveryCustomerParty). */
  customer: Party;
  /** Where the goods go. Defaults to the customer's address. GİB requires a postal code here. */
  deliveryAddress?: Address;
  /** Give a carrier company, drivers, or both: GİB requires at least one. */
  carrier?: Party;
  drivers?: readonly Driver[];
  /** Turkish plate, e.g. "34ABC123". Required when drivers are given. */
  plate?: string;
  notes?: readonly string[];
  order?: { id: string; issueDate: string };
  /** Required for MATBUDAN: the paper despatch note's number and date. */
  printedDocument?: { id: string; issueDate: string };
  lines: readonly DespatchLine[];
}

const ID = /^[A-Z0-9]{3}20\d{2}\d{9}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;
// GİB DespatchAddressCheck and LicensePlateIDSchemeIDCheck.
const POSTAL = /^((0[1-9])|([1-7][0-9])|(8[0-1]))[0-9]{3}$/;
const PLATE = /^(0[1-9]|[1-7][0-9]|8[01])[A-Z]+[0-9]+$/;

/** Checks an e-İrsaliye before it is built, following GİB's DespatchAdvice schematron rules. */
export function validateDespatch(input: DespatchInput): Issue[] {
  const issues: Issue[] = [];
  const err = (path: string, message: string) => issues.push({ severity: "error", path, message });
  const warn = (path: string, message: string) => issues.push({ severity: "warning", path, message });

  if ((input.profile ?? "TEMELIRSALIYE") !== "TEMELIRSALIYE") err("profile", "Yalnız TEMELIRSALIYE destekleniyor.");
  const type = input.type ?? "SEVK";
  if (type !== "SEVK" && type !== "MATBUDAN") err("type", `Geçersiz irsaliye tipi: ${type} (SEVK, MATBUDAN)`);
  if (!ID.test(input.id ?? "")) err("id", `İrsaliye numarası 16 karakter olmalı, ör. IRS2026000000001. Gelen: ${input.id}`);
  if (input.uuid !== undefined && !/^[0-9A-Fa-f]{8}-([0-9A-Fa-f]{4}-){3}[0-9A-Fa-f]{12}$/.test(input.uuid)) err("uuid", `ETTN UUID biçiminde olmalı: ${input.uuid}`);
  if (typeof input.issueDate === "string" && !DATE.test(input.issueDate)) err("issueDate", `Tarih YYYY-MM-DD olmalı: ${input.issueDate}`);
  if (input.issueDate instanceof Date && Number.isNaN(input.issueDate.getTime())) err("issueDate", "Geçersiz tarih.");
  if (input.issueTime !== undefined && !TIME.test(input.issueTime)) err("issueTime", `Saat HH:MM:SS olmalı: ${input.issueTime}`);
  if (input.despatchDate !== undefined && !DATE.test(input.despatchDate)) err("despatchDate", `Tarih YYYY-MM-DD olmalı: ${input.despatchDate}`);
  if (input.despatchTime !== undefined && !TIME.test(input.despatchTime)) err("despatchTime", `Saat HH:MM:SS olmalı: ${input.despatchTime}`);
  if (input.despatchTime === undefined && input.issueTime === undefined && !(input.issueDate instanceof Date))
    err("despatchTime", "Sevk saati zorunlu (GİB kuralı): despatchTime, issueTime ya da Date türünde issueDate verin.");

  checkParty("supplier", input.supplier, err, warn);
  checkParty("customer", input.customer, err, warn);
  if (input.carrier) checkParty("carrier", input.carrier, err, warn);

  const addr = input.deliveryAddress ?? input.customer?.address;
  const addrPath = input.deliveryAddress ? "deliveryAddress" : "customer.address";
  if (!addr?.district?.trim()) err(`${addrPath}.district`, "Teslim adresinde ilçe zorunlu.");
  if (!addr?.city?.trim()) err(`${addrPath}.city`, "Teslim adresinde il zorunlu.");
  if (!POSTAL.test(addr?.postalZone ?? "")) err(`${addrPath}.postalZone`, `Teslim adresinde geçerli posta kodu zorunlu (GİB kuralı): ${addr?.postalZone ?? "yok"}`);

  if (!input.carrier && !input.drivers?.length) err("drivers", "Taşıyıcı firma (carrier) ya da en az bir şoför (drivers) zorunlu.");
  input.drivers?.forEach((d, i) => {
    if (!d.firstName?.trim() || !d.lastName?.trim()) err(`drivers[${i}]`, "Şoför adı ve soyadı zorunlu.");
    if (!/^\d{11}$/.test(d.tckn ?? "")) err(`drivers[${i}].tckn`, `Şoför TCKN 11 haneli olmalı: ${d.tckn}`);
    else if (!isValidTckn(d.tckn)) warn(`drivers[${i}].tckn`, `TCKN kontrol haneleri tutmuyor: ${d.tckn}`);
  });
  if (input.drivers?.length && !input.plate) err("plate", "Şoför bilgisi varsa plaka zorunlu (GİB kuralı).");
  if (input.plate !== undefined && !PLATE.test(input.plate)) err("plate", `Plaka boşluksuz ve büyük harfle yazılmalı, ör. 34ABC123: ${input.plate}`);

  if (type === "MATBUDAN" && !(input.printedDocument?.id && input.printedDocument?.issueDate))
    err("printedDocument", "MATBUDAN irsaliyede matbu irsaliyenin numarası ve tarihi zorunlu.");
  if (input.order && (!input.order.id || !DATE.test(input.order.issueDate))) err("order", "Sipariş numarası ve YYYY-MM-DD tarihi gerekli.");

  if (!input.lines?.length) err("lines", "En az bir satır gerekli.");
  input.lines?.forEach((l, i) => {
    const p = `lines[${i}]`;
    if (!l.name?.trim()) err(`${p}.name`, "Ürün adı boş olamaz.");
    try {
      if (dec(l.quantity) <= 0n) err(`${p}.quantity`, "Miktar sıfırdan büyük olmalı.");
    } catch {
      err(`${p}.quantity`, `Sayı değil: ${JSON.stringify(l.quantity)}`);
    }
    if (l.unitCode !== undefined && !UNIT_CODES.includes(l.unitCode as never)) err(`${p}.unitCode`, `Geçersiz birim kodu: ${l.unitCode}`);
  });
  return issues;
}

export class DespatchValidationError extends Error {
  readonly issues: Issue[];
  constructor(issues: Issue[]) {
    super("İrsaliye geçersiz:\n" + issues.map((i) => `- ${i.path}: ${i.message}`).join("\n"));
    this.name = "DespatchValidationError";
    this.issues = issues;
  }
}

function address(name: string, a: Address) {
  return el(name, null,
    t("cbc:StreetName", a.street),
    t("cbc:BuildingNumber", a.buildingNumber),
    t("cbc:CitySubdivisionName", a.district),
    t("cbc:CityName", a.city),
    t("cbc:PostalZone", a.postalZone),
    el("cac:Country", null, t("cbc:Name", a.country ?? "Türkiye")),
  );
}

/**
 * Builds a UBL-TR 1.2 e-İrsaliye (DespatchAdvice) XML. Throws DespatchValidationError on errors.
 * Unsigned, like toXML: the integrator signs and sends it.
 */
export function despatchToXML(input: DespatchInput): string {
  const errors = validateDespatch(input).filter((i) => i.severity === "error");
  if (errors.length) throw new DespatchValidationError(errors);

  const { date, time } =
    input.issueDate instanceof Date ? istanbulParts(input.issueDate) : { date: input.issueDate, time: input.issueTime };
  const issueTime = input.issueTime ?? time;

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    el(
      "DespatchAdvice",
      {
        xmlns: "urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2",
        "xmlns:cac": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
        "xmlns:cbc": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
        "xmlns:ext": "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2",
      },
      el("ext:UBLExtensions", null, el("ext:UBLExtension", null, el("ext:ExtensionContent", null))),
      t("cbc:UBLVersionID", "2.1"),
      t("cbc:CustomizationID", "TR1.2.1"),
      t("cbc:ProfileID", input.profile ?? "TEMELIRSALIYE"),
      t("cbc:ID", input.id),
      t("cbc:CopyIndicator", "false"),
      t("cbc:UUID", (input.uuid ?? randomUUID()).toUpperCase()),
      t("cbc:IssueDate", date),
      t("cbc:IssueTime", issueTime),
      t("cbc:DespatchAdviceTypeCode", input.type ?? "SEVK"),
      (input.notes ?? []).map((n) => t("cbc:Note", n)),
      t("cbc:LineCountNumeric", String(input.lines.length)),
      input.order && el("cac:OrderReference", null, t("cbc:ID", input.order.id), t("cbc:IssueDate", input.order.issueDate)),
      input.printedDocument &&
        el("cac:AdditionalDocumentReference", null,
          t("cbc:ID", input.printedDocument.id), t("cbc:IssueDate", input.printedDocument.issueDate), t("cbc:DocumentType", "MATBU")),
      signature(input.supplier),
      el("cac:DespatchSupplierParty", null, party(input.supplier)),
      el("cac:DeliveryCustomerParty", null, party(input.customer)),
      el("cac:Shipment", null,
        t("cbc:ID", "1"),
        (!!input.plate || !!input.drivers?.length) && el("cac:ShipmentStage", null,
          input.plate && el("cac:TransportMeans", null, el("cac:RoadTransport", null, t("cbc:LicensePlateID", input.plate, { schemeID: "PLAKA" }))),
          (input.drivers ?? []).map((d) =>
            el("cac:DriverPerson", null, t("cbc:FirstName", d.firstName), t("cbc:FamilyName", d.lastName), t("cbc:NationalityID", d.tckn)),
          ),
        ),
        el("cac:Delivery", null,
          address("cac:DeliveryAddress", input.deliveryAddress ?? input.customer.address),
          input.carrier && el("cac:CarrierParty", null, partyContent(input.carrier)),
          el("cac:Despatch", null,
            t("cbc:ActualDespatchDate", input.despatchDate ?? date),
            t("cbc:ActualDespatchTime", input.despatchTime ?? issueTime),
          ),
        ),
      ),
      input.lines.map((l, i) =>
        el("cac:DespatchLine", null,
          t("cbc:ID", String(i + 1)),
          t("cbc:DeliveredQuantity", fmt(dec(l.quantity)), { unitCode: l.unitCode ?? "C62" }),
          el("cac:OrderLineReference", null, t("cbc:LineID", String(i + 1))),
          el("cac:Item", null,
            t("cbc:Name", l.name),
            l.sellerItemId && el("cac:SellersItemIdentification", null, t("cbc:ID", l.sellerItemId)),
          ),
        ),
      ),
    )
  );
}
