# ubl-tr

**e-Fatura ve e-Arşiv için UBL-TR 1.2 XML üretici ve doğrulayıcı.** TypeScript, bağımlılıksız.

Fatura bilgisini nesne olarak verirsiniz. KDV, iskonto, tevkifat ve istisna hesabını paket yapar, GİB kurallarına göre kontrol eder ve entegratörünüze gönderilmeye hazır XML'i üretir. Örneklerdeki her fatura, CI'da **GİB'in kendi XSD ve Şematron dosyalarından** geçirilir.

```bash
npm install ubl-tr
```

```ts
import { toXML, totals, validate } from "ubl-tr";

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

validate(fatura); // [] veya [{ severity, path: "lines[0].vatRate", message: "..." }]
totals(fatura);   // { taxExclusive: "5375.00", vat: "1075.00", payable: "6450.00", ... }
toXML(fatura);    // '<?xml version="1.0" encoding="UTF-8"?><Invoice ...'
```

## Neden

Türkiye'de fatura kesen her yazılım bu XML'i üretmek zorunda. Çoğu ekip bunu string birleştirerek yapıyor ve hatalarını ancak entegratör faturayı reddettiğinde öğreniyor. En sık görülen sorunlar:

- **Kuruş farkı.** JavaScript'te `0.1 + 0.2 = 0.30000000000000004`, `1.005` de `1.00`'a yuvarlanıyor. ubl-tr tüm hesabı bigint tabanlı ondalıkla yapar ve KDV'yi satır satır yuvarlar; GİB portalı ve entegratörler de böyle hesaplıyor.
- **Tutmayan toplamlar.** GİB Şematronu yalnızca biçimi kontrol eder; satır toplamının, KDV'nin ya da ödenecek tutarın doğru olup olmadığına bakmaz. ubl-tr toplamları sizin yerinize hesaplar, yani tutarsız fatura üretemezsiniz.
- **Tevkifat ve istisna kodları.** Kod listeleri ve her tevkifat kodunun izinli oranları GİB'in `UBL-TR_Codelist.xml` dosyasından üretilir. `{ code: "602" }` yazarsanız 9/10 oranı otomatik gelir; `601` için 3/10 mu 4/10 mu olduğunu sormadan geçmez.
- **Anlaşılır hata mesajları.** `"lines[2].exemption: KDV oranı 0 olan satırda istisna kodu ve açıklaması zorunlu."` Hatayı faturayı göndermeden önce görürsünüz.

## Neler destekleniyor

| | |
|---|---|
| Profiller | `TEMELFATURA`, `TICARIFATURA`, `EARSIVFATURA` ve GİB listesindeki diğerleri (`codes.PROFILES`) |
| Tipler | `SATIS`, `IADE`, `TEVKIFAT`, `ISTISNA`, … (`codes.INVOICE_TYPES`) |
| Hesap | Satır iskontosu (yüzde veya tutar), çoklu KDV oranı, tevkifat, istisna, döviz + kur |
| Taraflar | VKN'li şirket (unvan) veya TCKN'li kişi (`cac:Person`) |
| Doğrulama | Fatura no biçimi, ETTN, tarih (ileri tarih yasak), VKN/TCKN kontrol hanesi, birim/para/istisna/tevkifat kodları, tip–profil uyumu, iade referansı |

**Henüz yok** (katkıya açık): ÖTV ve diğer vergiler (yalnız KDV yazılıyor), belge geneli iskonto/artırım, e-Arşiv gönderim şekli (`ELEKTRONIK`/`KAGIT`) bilgisi, e-İrsaliye, ihracat (`IHRACAT` profilinin gümrük alanları), XML'den nesneye okuma.

## Ne yapmaz

- **İmza atmaz, göndermez.** Çıktı imzasızdır. `ext:UBLExtensions` içinde imza için boş bir yer bırakılır; XAdES imzasını özel entegratörünüz (veya GİB portalı) atar. ubl-tr herhangi bir entegratöre bağlı değildir ve hepsiyle kullanılabilir.
- **Mali müşavirin yerine geçmez.** Hangi istisna veya tevkifat kodunun sizin işleminize uyduğuna siz karar verirsiniz. Paket yalnızca kodun geçerli olduğunu ve hesabın tutarlı olduğunu kontrol eder.

## API

### `toXML(input): string`
UBL-TR 1.2 fatura XML'i üretir. `validate` hata bulursa `InvoiceValidationError` fırlatır; hata listesine `err.issues` ile ulaşırsınız.

### `validate(input): Issue[]`
`{ severity: "error" | "warning", path, message }` listesi döner. Uyarılar XML üretimini engellemez. Örneğin VKN kontrol hanesi tutmuyorsa uyarı verilir, çünkü GİB test numaraları da bu kontrolü geçmez.

### `totals(input): Totals`
Satır ve fatura toplamlarını, KDV ve tevkifat dökümünü iki haneli metin olarak verir. Ekranda veya PDF'te göstermek için kullanabilirsiniz.

### `codes`
GİB kod listeleri: `PROFILES`, `INVOICE_TYPES`, `UNIT_CODES`, `CURRENCIES`, `EXEMPTION_CODES`, `WITHHOLDING_CODES`, `WITHHOLDING_PERCENTS`, …

### Alanlar
Tüm alanlar [`src/types.ts`](src/types.ts) dosyasında açıklamalı olarak listelenir. Kısaca:

- `issueDate`: `"YYYY-MM-DD"` veya `Date`. `Date` verilirse İstanbul saatine çevrilir: `2026-11-27T21:15Z` → `2026-11-28 00:15:00`.
- `quantity`, `unitPrice`, `vatRate`: sayı veya metin. Kuruş hassasiyeti için metin önerilir (`"1250.00"`).
- `unitCode`: varsayılan `C62` (adet). Diğer örnekler: `KGM` kg, `LTR` litre, `MTR` metre, `HUR` saat, `MON` ay.
- `exemption`: KDV'si 0 olan satırda zorunlu, örneğin `{ code: "335", reason: "KDV 13/n Basılı Kitap ve Süreli Yayınların Teslimleri" }`.
- `withholding`: `{ code: "602" }`. Kodun tek bir izinli oranı varsa oran otomatik doldurulur.

Toplamlar Türkiye'deki yaygın uygulamaya göre yazılır: `LineExtensionAmount` iskonto öncesi mal/hizmet toplamı, `AllowanceTotalAmount` toplam iskonto, `TaxExclusiveAmount` matrah, `PayableAmount` ise vergiler dahil tutardan tevkifatın düşülmüş hali.

## GİB uyum testi

[`examples/scenarios.ts`](examples/scenarios.ts) dosyasındaki faturalar (temel satış, tevkifat, istisna, iade, bireysel e-Arşiv, döviz) her push'ta XML'e çevrilir. Ardından GİB'in resmi paketlerindeki XSD ve Şematron ile doğrulanır:

```bash
pip install -r conformance/requirements.txt
python conformance/fetch.py            # GİB paketlerini indirir (sha256 sabit)
npm run examples
python conformance/check.py conformance/gib conformance/out/*.xml
```

GİB dosyaları bu depoda bulunmaz; `fetch.py` onları GİB'in sitesinden indirir. Şematron XPath 2 kullandığı için Saxon-HE ile çalıştırılır. e-Arşiv faturaları GİB'in tarif ettiği `type=earchive` parametresiyle denetlenir.

## English

`ubl-tr` builds and validates **UBL-TR 1.2** invoices for Turkey's e-Fatura / e-Arşiv systems. It computes VAT, discounts, withholding (tevkifat) and exemptions with exact decimal arithmetic and checks the input against GİB's rules and code lists. It outputs unsigned XML for your e-invoice integrator to sign and send. The example invoices are validated in CI against GİB's official XSD and Schematron. Zero runtime dependencies, Node 18+.

## Lisans

MIT. GİB'in yayımladığı kod listeleri `scripts/gen-codes.mjs` ile `UBL-TR_Codelist.xml` dosyasından üretilir. Bu proje resmi değildir ve Gelir İdaresi Başkanlığı ile bir bağlantısı yoktur.
