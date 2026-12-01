import { WITHHOLDING_PERCENTS } from "./codes.ts";
import { type Dec, dec, fmt, mul, pct, round, sum } from "./decimal.ts";
import type { InvoiceInput, Line, Totals } from "./types.ts";

export interface CalcLine {
  line: Line;
  quantity: Dec;
  unitPrice: Dec;
  vatRate: Dec;
  gross: Dec;
  discount: Dec;
  discountPercent?: Dec;
  net: Dec;
  vat: Dec;
  withholdingPercent?: Dec;
  withholding: Dec;
}

export interface Calc {
  currency: string;
  lines: CalcLine[];
  lineExtension: Dec;
  allowance: Dec;
  taxExclusive: Dec;
  vat: Dec;
  taxInclusive: Dec;
  withholding: Dec;
  payable: Dec;
  vatGroups: { rate: Dec; taxable: Dec; amount: Dec; exemption?: Line["exemption"] }[];
  withholdingGroups: { code: string; percent: Dec; taxable: Dec; amount: Dec }[];
}

/** The withholding percent for a line: explicit, or the only one GİB allows for the code. */
export function withholdingPercent(w: NonNullable<Line["withholding"]>): Dec | undefined {
  if (w.percent !== undefined) return dec(w.percent);
  const allowed = WITHHOLDING_PERCENTS[w.code];
  return allowed?.length === 1 ? dec(allowed[0]) : undefined;
}

// Tax is rounded per line, then summed: what Turkish integrators and the GİB portal do.
export function calculate(input: InvoiceInput): Calc {
  const lines: CalcLine[] = input.lines.map((line) => {
    const quantity = dec(line.quantity);
    const unitPrice = dec(line.unitPrice);
    const vatRate = dec(line.vatRate);
    const gross = round(mul(quantity, unitPrice));
    let discount = 0n;
    let discountPercent: Dec | undefined;
    if (line.discount && "percent" in line.discount) {
      discountPercent = dec(line.discount.percent);
      discount = round(pct(gross, discountPercent));
    } else if (line.discount) {
      discount = round(dec(line.discount.amount));
    }
    const net = gross - discount;
    const vat = round(pct(net, vatRate));
    const wp = line.withholding ? withholdingPercent(line.withholding) : undefined;
    const withholding = wp === undefined ? 0n : round(pct(vat, wp));
    return { line, quantity, unitPrice, vatRate, gross, discount, discountPercent, net, vat, withholdingPercent: wp, withholding };
  });

  const vatGroups = new Map<string, Calc["vatGroups"][number]>();
  for (const l of lines) {
    const key = `${l.vatRate}|${l.line.exemption?.code ?? ""}|${l.line.exemption?.reason ?? ""}`;
    const g = vatGroups.get(key) ?? { rate: l.vatRate, taxable: 0n, amount: 0n, exemption: l.line.exemption };
    g.taxable += l.net;
    g.amount += l.vat;
    vatGroups.set(key, g);
  }
  const whGroups = new Map<string, Calc["withholdingGroups"][number]>();
  for (const l of lines) {
    if (!l.line.withholding || l.withholdingPercent === undefined) continue;
    const key = `${l.line.withholding.code}|${l.withholdingPercent}`;
    const g = whGroups.get(key) ?? { code: l.line.withholding.code, percent: l.withholdingPercent, taxable: 0n, amount: 0n };
    g.taxable += l.vat;
    g.amount += l.withholding;
    whGroups.set(key, g);
  }

  const lineExtension = sum(lines.map((l) => l.gross));
  const allowance = sum(lines.map((l) => l.discount));
  const taxExclusive = lineExtension - allowance;
  const vat = sum(lines.map((l) => l.vat));
  const withholding = sum(lines.map((l) => l.withholding));
  const taxInclusive = taxExclusive + vat;
  return {
    currency: input.currency ?? "TRY",
    lines,
    lineExtension,
    allowance,
    taxExclusive,
    vat,
    taxInclusive,
    withholding,
    payable: taxInclusive - withholding,
    vatGroups: [...vatGroups.values()],
    withholdingGroups: [...whGroups.values()],
  };
}

/** Invoice totals as decimal strings with two digits. */
export function totals(input: InvoiceInput): Totals {
  const c = calculate(input);
  const m = (d: Dec) => fmt(d, 2);
  return {
    currency: c.currency,
    lines: c.lines.map((l) => ({ gross: m(l.gross), discount: m(l.discount), net: m(l.net), vat: m(l.vat), withholding: m(l.withholding) })),
    lineExtension: m(c.lineExtension),
    allowance: m(c.allowance),
    taxExclusive: m(c.taxExclusive),
    vat: m(c.vat),
    taxInclusive: m(c.taxInclusive),
    withholding: m(c.withholding),
    payable: m(c.payable),
    vatBreakdown: c.vatGroups.map((g) => ({ rate: fmt(g.rate), taxable: m(g.taxable), amount: m(g.amount), ...(g.exemption && { exemptionCode: g.exemption.code }) })),
    withholdingBreakdown: c.withholdingGroups.map((g) => ({ code: g.code, percent: fmt(g.percent), amount: m(g.amount) })),
  };
}
