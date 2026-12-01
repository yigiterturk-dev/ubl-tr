// Sample e-İrsaliye documents, checked against GİB's XSD and Schematron in CI. Synthetic IDs only.
import type { DespatchInput, Party } from "../src/index.ts";

const supplier: Party = {
  vkn: "1234567801",
  name: "Örnek Yazılım A.Ş.",
  taxOffice: "Kadıköy",
  address: { street: "Moda Cad.", buildingNumber: "12", district: "Kadıköy", city: "İstanbul", postalZone: "34710" },
};
const customer: Party = {
  vkn: "1111111114",
  name: "Alıcı Ticaret Ltd. Şti.",
  address: { street: "Atatürk Blv.", buildingNumber: "5", district: "Çankaya", city: "Ankara", postalZone: "06420" },
};

export const despatches: Record<string, DespatchInput> = {
  "irsaliye-sofor": {
    id: "IRS2026000000001", uuid: "1A2B3C4D-5E6F-4A7B-8C9D-0E1F2A3B4C5D",
    issueDate: "2026-11-15", issueTime: "08:30:00", supplier, customer,
    plate: "34ABC123",
    drivers: [{ firstName: "Mehmet", lastName: "Kaya", tckn: "11111111110" }],
    order: { id: "SIP-2026-0042", issueDate: "2026-11-10" },
    lines: [
      { name: "Sunucu kasası", quantity: 2, sellerItemId: "SK-01" },
      { name: "Kablo", quantity: "25.5", unitCode: "MTR" },
    ],
  },
  "irsaliye-tasiyici": {
    id: "IRS2026000000002", uuid: "2B3C4D5E-6F7A-4B8C-9DAE-1F2A3B4C5D6E",
    issueDate: "2026-11-15", issueTime: "14:00:00", despatchDate: "2026-11-16", despatchTime: "09:00:00",
    supplier, customer,
    deliveryAddress: { street: "Depo Sok.", buildingNumber: "3", district: "Sincan", city: "Ankara", postalZone: "06930" },
    carrier: { vkn: "1234567801", name: "Örnek Lojistik A.Ş.", address: { district: "Tuzla", city: "İstanbul" } },
    lines: [{ name: "Palet (karışık ürün)", quantity: 4 }],
  },
  "irsaliye-matbudan": {
    type: "MATBUDAN", id: "IRS2026000000003", uuid: "3C4D5E6F-7A8B-4C9D-AEBF-2A3B4C5D6E7F",
    issueDate: "2026-11-15", issueTime: "17:00:00", supplier, customer,
    printedDocument: { id: "A-004512", issueDate: "2026-11-14" },
    plate: "06DR4077",
    drivers: [{ firstName: "Ali", lastName: "Demir", tckn: "11111111110" }],
    lines: [{ name: "Koli", quantity: 10 }],
  },
};
