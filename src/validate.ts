import {
  CURRENCIES,
  EXEMPTION_CODES,
  INVOICE_TYPES,
  PROFILES,
  UNIT_CODES,
  WITHHOLDING_CODES,
  WITHHOLDING_PERCENTS,
} from "./codes.ts";
import { EXCISE_NAMES, withholdingPercent } from "./calc.ts";
import { dec, fmt } from "./decimal.ts";
import { istanbulParts } from "./time.ts";
import type { InvoiceInput, Issue, Party } from "./types.ts";

const has = (list: readonly string[], v: string) => list.includes(v);

/** TC kimlik no checksum (digits 10 and 11). */
export function isValidTckn(v: string): boolean {
  if (!/^[1-9]\d{10}$/.test(v)) return false;
  const d = [...v].map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  const d10 = (((odd * 7 - even) % 10) + 10) % 10;
  const d11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return d[9] === d10 && d[10] === d11;
}

/** Vergi kimlik no checksum (digit 10). */
export function isValidVkn(v: string): boolean {
  if (!/^\d{10}$/.test(v)) return false;
  const d = [...v].map(Number);
  let s = 0;
  for (let i = 0; i < 9; i++) {
    const t = (d[i] + 9 - i) % 10;
    let t2 = (t * 2 ** (9 - i)) % 9;
    if (t !== 0 && t2 === 0) t2 = 9;
    s += t2;
  }
  return (10 - (s % 10)) % 10 === d[9];
}

const RETURN_TYPES = ["IADE", "TEVKIFATIADE", "YTBIADE", "YTBTEVKIFATIADE"];
// Types that may carry a WithholdingTaxTotal (GİB GeneralWithholdingTaxTotalCheck).
const WITHHOLDING_TYPES = ["TEVKIFAT", "YTBTEVKIFAT", "IADE", "YTBIADE", "SGK", "SARJ", "SARJANLIK"];
// Profiles an IADE invoice may use (GİB InvoiceTypeCodeCheck).
const IADE_PROFILES = ["TEMELFATURA", "EARSIVFATURA", "ILAC_TIBBICIHAZ", "YATIRIMTESVIK", "IDIS", "KAMU"];
// Types where a 0 VAT line is allowed without an exemption code (GİB TaxExemptionReasonCheck).
const ZERO_VAT_WITHOUT_CODE = ["IADE", "YTBIADE", "SGK", "KONAKLAMAVERGISI"];

/**
 * Checks an invoice before it is built. Errors make toXML throw; warnings do not.
 * Covers GİB's schematron rules for the fields this package writes, plus checks GİB does not do
 * (VKN/TCKN checksums, amounts that parse).
 */
export function validate(input: InvoiceInput): Issue[] {
  const issues: Issue[] = [];
  const err = (path: string, message: string) => issues.push({ severity: "error", path, message });
  const warn = (path: string, message: string) => issues.push({ severity: "warning", path, message });
  const num = (path: string, v: unknown, opts: { min?: number; positive?: boolean } = {}) => {
    try {
      const n = dec(v as string);
      if (opts.positive && n <= 0n) err(path, `${fmt(n)} sıfırdan büyük olmalı.`);
      else if (opts.min !== undefined && n < dec(opts.min)) err(path, `${fmt(n)} en az ${opts.min} olmalı.`);
      return n;
    } catch {
      err(path, `Sayı değil: ${JSON.stringify(v)}`);
      return undefined;
    }
  };

  if (!has(PROFILES, input.profile)) err("profile", `Geçersiz profil: ${input.profile}. Geçerli: ${PROFILES.join(", ")}`);
  if (!has(INVOICE_TYPES, input.type)) err("type", `Geçersiz fatura tipi: ${input.type}. Geçerli: ${INVOICE_TYPES.join(", ")}`);
  if (!/^[A-Z0-9]{3}20\d{2}\d{9}$/.test(input.id ?? ""))
    err("id", `Fatura numarası 16 karakter olmalı: 3 harf/rakam seri + yıl + 9 hane sıra, ör. ABC2026000000001. Gelen: ${input.id}`);
  if (input.uuid !== undefined && !/^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/.test(input.uuid))
    err("uuid", `ETTN UUID biçiminde olmalı: ${input.uuid}`);
  if (typeof input.issueDate === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(input.issueDate))
    err("issueDate", `Tarih YYYY-MM-DD olmalı: ${input.issueDate}`);
  if (input.issueDate instanceof Date && Number.isNaN(input.issueDate.getTime())) err("issueDate", "Geçersiz tarih.");
  else {
    const date = input.issueDate instanceof Date ? istanbulParts(input.issueDate).date : input.issueDate;
    if (date > istanbulParts(new Date()).date) err("issueDate", `Fatura tarihi bugünden ileri olamaz (GİB kuralı): ${date}`);
  }
  if (input.issueTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(input.issueTime))
    err("issueTime", `Saat HH:MM:SS olmalı: ${input.issueTime}`);

  const currency = input.currency ?? "TRY";
  if (!has(CURRENCIES, currency)) err("currency", `Geçersiz para birimi: ${currency}`);
  if (currency !== "TRY") {
    if (input.exchangeRate === undefined) err("exchangeRate", "Para birimi TRY değilse kur zorunlu.");
    else num("exchangeRate", input.exchangeRate, { positive: true });
  }

  if (input.type === "IADE" && !IADE_PROFILES.includes(input.profile))
    err("type", `IADE faturasının profili ${IADE_PROFILES.join(", ")} olabilir.`);
  if (input.type === "TEKNOLOJIDESTEK" && input.profile !== "EARSIVFATURA") err("type", "TEKNOLOJIDESTEK yalnız EARSIVFATURA profiliyle kesilir.");
  if (input.profile !== "EARSIVFATURA" && (input.profile === "ENERJI") !== ["SARJ", "SARJANLIK"].includes(input.type))
    err("type", "SARJ / SARJANLIK tipleri yalnız ENERJI profiliyle, ENERJI profili de yalnız bu tiplerle kullanılır.");
  if (RETURN_TYPES.includes(input.type)) {
    if (!input.billingReferences?.length) err("billingReferences", `${input.type} faturasında iade edilen faturalar (billingReferences) zorunlu.`);
    input.billingReferences?.forEach((r, i) => {
      if (!/^[A-Z0-9]{3}20\d{2}\d{9}$/.test(r.id)) err(`billingReferences[${i}].id`, `İade edilen fatura numarası 16 karakter olmalı: ${r.id}`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.issueDate)) err(`billingReferences[${i}].issueDate`, `Tarih YYYY-MM-DD olmalı: ${r.issueDate}`);
    });
  }

  party("supplier", input.supplier, err, warn);
  party("customer", input.customer, err, warn);

  if (!input.lines?.length) err("lines", "En az bir satır gerekli.");
  let anyWithholding = false;
  input.lines?.forEach((l, i) => {
    const p = `lines[${i}]`;
    if (!l.name?.trim()) err(`${p}.name`, "Ürün/hizmet adı boş olamaz.");
    num(`${p}.quantity`, l.quantity, { positive: true });
    num(`${p}.unitPrice`, l.unitPrice, { min: 0 });
    const rate = num(`${p}.vatRate`, l.vatRate, { min: 0 });
    if (rate !== undefined && rate > dec(100)) err(`${p}.vatRate`, "KDV oranı 100'ü geçemez.");
    if (l.unitCode !== undefined && !has(UNIT_CODES, l.unitCode)) err(`${p}.unitCode`, `Geçersiz birim kodu: ${l.unitCode}`);
    if (l.discount) {
      if ("percent" in l.discount) {
        const d = num(`${p}.discount.percent`, l.discount.percent, { min: 0 });
        if (d !== undefined && d > dec(100)) err(`${p}.discount.percent`, "İskonto yüzdesi 100'ü geçemez.");
      } else num(`${p}.discount.amount`, l.discount.amount, { min: 0 });
    }
    if (l.exemption) {
      if (!has(EXEMPTION_CODES, l.exemption.code)) err(`${p}.exemption.code`, `Geçersiz istisna kodu: ${l.exemption.code}`);
      if (!l.exemption.reason?.trim()) err(`${p}.exemption.reason`, "İstisna açıklaması boş olamaz (GİB kod listesindeki metin).");
      if (rate !== undefined && rate !== 0n) err(`${p}.exemption`, "İstisna kodu yalnız KDV oranı 0 olan satırda kullanılır.");
    } else if (rate === 0n && !ZERO_VAT_WITHOUT_CODE.includes(input.type)) {
      err(`${p}.exemption`, "KDV oranı 0 olan satırda istisna kodu ve açıklaması zorunlu.");
    }
    if (l.excise) {
      if (!(l.excise.code in EXCISE_NAMES)) err(`${p}.excise.code`, `Geçersiz ÖTV kodu: ${l.excise.code} (${Object.keys(EXCISE_NAMES).join(", ")})`);
      if ("percent" in l.excise) {
        const e = num(`${p}.excise.percent`, l.excise.percent, { min: 0 });
        if (e !== undefined && e > dec(1000)) err(`${p}.excise.percent`, "ÖTV oranı makul değil (yüzde olarak verin, ör. 25).");
      } else num(`${p}.excise.amount`, l.excise.amount, { min: 0 });
    }
    if (l.withholding) {
      anyWithholding = true;
      const w = l.withholding;
      if (!has(WITHHOLDING_CODES, w.code)) err(`${p}.withholding.code`, `Geçersiz tevkifat kodu: ${w.code}`);
      const allowed = WITHHOLDING_PERCENTS[w.code] ?? [];
      if (w.percent !== undefined) num(`${p}.withholding.percent`, w.percent, { positive: true });
      const wp = (() => { try { return withholdingPercent(w); } catch { return undefined; } })();
      if (wp === undefined && w.percent === undefined)
        err(`${p}.withholding.percent`, `${w.code} kodu için oran belirtin: ${allowed.join(", ")}`);
      else if (wp !== undefined && allowed.length && !allowed.some((a) => dec(a) === wp))
        err(`${p}.withholding.percent`, `${w.code} kodu için geçerli oranlar: ${allowed.join(", ")}`);
      if (rate === 0n) err(`${p}.withholding`, "KDV'si 0 olan satırda tevkifat olmaz.");
    }
  });
  if (anyWithholding && !WITHHOLDING_TYPES.includes(input.type))
    err("type", `Tevkifatlı satır varsa fatura tipi ${WITHHOLDING_TYPES.join(", ")} olmalı.`);
  if (["TEVKIFAT", "YTBTEVKIFAT"].includes(input.type) && !anyWithholding)
    err("lines", `${input.type} faturasında en az bir satırda tevkifat olmalı.`);
  if (input.type === "ISTISNA" && input.lines?.some((l) => !l.exemption))
    err("lines", "ISTISNA faturasında her satırda istisna kodu olmalı.");

  return issues;
}

export function party(path: string, p: Party | undefined, err: (p: string, m: string) => void, warn: (p: string, m: string) => void) {
  if (!p) return err(path, "Taraf bilgisi eksik.");
  if (!!p.vkn === !!p.tckn) err(path, "vkn veya tckn'den tam olarak biri verilmeli.");
  if (p.vkn !== undefined) {
    if (!/^\d{10}$/.test(p.vkn)) err(`${path}.vkn`, `VKN 10 haneli olmalı: ${p.vkn}`);
    else if (!isValidVkn(p.vkn)) warn(`${path}.vkn`, `VKN kontrol hanesi tutmuyor: ${p.vkn}. GİB test numaralarında bu normaldir.`);
    if (!p.name?.trim()) err(`${path}.name`, "VKN'li tarafta unvan (name) zorunlu.");
  }
  if (p.tckn !== undefined) {
    if (!/^\d{11}$/.test(p.tckn)) err(`${path}.tckn`, `TCKN 11 haneli olmalı: ${p.tckn}`);
    else if (!isValidTckn(p.tckn)) warn(`${path}.tckn`, `TCKN kontrol haneleri tutmuyor: ${p.tckn}`);
    if (!p.firstName?.trim() || !p.lastName?.trim()) err(path, "TCKN'li tarafta firstName ve lastName zorunlu.");
  }
  if (!p.address?.city?.trim()) err(`${path}.address.city`, "İl (city) zorunlu.");
  if (!p.address?.district?.trim()) err(`${path}.address.district`, "İlçe (district) zorunlu.");
}
