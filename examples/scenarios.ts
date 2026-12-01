// Sample invoices used by the README, the tests and the GİB conformance check.
// IDs are test or obviously synthetic numbers (VKN 1234567801 / 1111111114, TCKN 11111111110), not real taxpayers.
import type { InvoiceInput, Party } from "../src/index.ts";

const supplier: Party = {
  vkn: "1234567801",
  name: "Örnek Yazılım A.Ş.",
  taxOffice: "Kadıköy",
  address: { street: "Moda Cad.", buildingNumber: "12", district: "Kadıköy", city: "İstanbul", postalZone: "34710" },
  email: "fatura@example.com",
};
const company: Party = {
  vkn: "1111111114",
  name: "Alıcı Ticaret Ltd. Şti.",
  taxOffice: "Çankaya",
  address: { street: "Atatürk Blv.", buildingNumber: "5", district: "Çankaya", city: "Ankara" },
};
const person: Party = {
  tckn: "11111111110",
  firstName: "Ayşe",
  lastName: "Yılmaz",
  address: { district: "Atakum", city: "Samsun" },
};

export const scenarios: Record<string, InvoiceInput> = {
  "temel-satis": {
    profile: "TEMELFATURA", type: "SATIS", id: "ABC2026000000001", uuid: "8F2D1C4E-6B7A-4E1F-9C3D-2A5B6C7D8E9F",
    issueDate: "2026-11-15", issueTime: "10:30:00", supplier, customer: company,
    lines: [
      { name: "Yazılım lisansı (yıllık)", quantity: 3, unitPrice: "1250.00", vatRate: 20, discount: { percent: 10, reason: "Kampanya" } },
      { name: "Kurulum desteği", quantity: 2.5, unitCode: "HUR", unitPrice: 800, vatRate: 20 },
      { name: "Kitap: UBL-TR rehberi", quantity: 1, unitPrice: 199.9, vatRate: 10 },
    ],
    notes: ["Ödeme 30 gün içinde yapılacaktır."],
  },
  "ticari-tevkifat": {
    profile: "TICARIFATURA", type: "TEVKIFAT", id: "ABC2026000000002", uuid: "1B2C3D4E-5F60-4718-8293-A4B5C6D7E8F9",
    issueDate: "2026-11-15", issueTime: "11:00:00", supplier, customer: company,
    lines: [{ name: "Yazılım danışmanlık hizmeti", quantity: 1, unitPrice: 50000, vatRate: 20, withholding: { code: "602" } }],
  },
  "istisna": {
    profile: "TEMELFATURA", type: "ISTISNA", id: "ABC2026000000003", uuid: "2C3D4E5F-6071-4829-93A4-B5C6D7E8F901",
    issueDate: "2026-11-15", issueTime: "12:00:00", supplier, customer: company,
    lines: [{ name: "Basılı kitap", quantity: 40, unitPrice: 150, vatRate: 0, exemption: { code: "335", reason: "KDV 13/n Basılı Kitap ve Süreli Yayınların Teslimleri" } }],
  },
  "iade": {
    profile: "TEMELFATURA", type: "IADE", id: "IAD2026000000001", uuid: "3D4E5F60-7182-4930-A4B5-C6D7E8F90112",
    issueDate: "2026-11-20", issueTime: "09:00:00", supplier: company, customer: supplier,
    billingReferences: [{ id: "ABC2026000000001", issueDate: "2026-11-15" }],
    lines: [{ name: "Yazılım lisansı (yıllık) iadesi", quantity: 1, unitPrice: 1125, vatRate: 20 }],
  },
  "earsiv-bireysel": {
    profile: "EARSIVFATURA", type: "SATIS", id: "EAR2026000000001", uuid: "4E5F6071-8293-4A41-B5C6-D7E8F9011223",
    issueDate: new Date("2026-11-27T21:15:00Z"), supplier, customer: person,
    lines: [
      { name: "Kablosuz kulaklık", quantity: 1, unitPrice: "2499.17", vatRate: 20, sellerItemId: "KLK-01" },
      { name: "Kargo", quantity: 1, unitPrice: 49.99, vatRate: 20 },
    ],
  },
  "doviz": {
    profile: "TICARIFATURA", type: "SATIS", id: "EXP2026000000001", uuid: "5F607182-93A4-4B52-86D7-E8F901122334",
    issueDate: "2026-11-15", issueTime: "15:45:00", currency: "USD", exchangeRate: "34.8765", supplier, customer: company,
    lines: [{ name: "SaaS abonelik (aylık)", quantity: 12, unitCode: "MON", unitPrice: "49.99", vatRate: 20 }],
  },
  "otv-arac": {
    profile: "TICARIFATURA", type: "SATIS", id: "ABC2026000000007", uuid: "5C1E7A2B-3D4F-4A6B-8C9D-0E1F2A3B4C5D",
    issueDate: "2026-11-15", issueTime: "16:00:00", supplier, customer: company,
    lines: [
      // ÖTV II (motorlu taşıt), nispi: KDV matrahı = net + ÖTV
      { name: "Binek otomobil", quantity: 1, unitPrice: "1000000.00", vatRate: 20, excise: { code: "9077", percent: 80 } },
    ],
  },
  "otv-akaryakit": {
    profile: "TEMELFATURA", type: "SATIS", id: "ABC2026000000008", uuid: "6D2F8B3C-4E5A-4B7C-9DAE-1F2A3B4C5D6E",
    issueDate: "2026-11-15", issueTime: "16:30:00", supplier, customer: company,
    lines: [
      // ÖTV I (akaryakıt), maktu: satırın toplam ÖTV tutarı verilir
      { name: "Motorin", quantity: "100", unitCode: "LTR", unitPrice: "20.00", vatRate: 20, excise: { code: "0071", amount: "1500.00" } },
      { name: "Yıkama hizmeti", quantity: 1, unitPrice: "200", vatRate: 20 },
    ],
  },
};
