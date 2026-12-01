// Fixed-point decimals on bigint so 0.1 + 0.2 never becomes 0.30000000000000004 on an invoice.
const SCALE_DIGITS = 8;
const SCALE = 10n ** BigInt(SCALE_DIGITS);

/** A decimal stored as an integer number of 1e-8 units. */
export type Dec = bigint;

export function dec(value: number | string): Dec {
  const s = typeof value === "number" ? numberToPlain(value) : value.trim();
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new TypeError(`Not a decimal: ${JSON.stringify(value)}`);
  const frac = (m[3] ?? "").padEnd(SCALE_DIGITS + 1, "0");
  let v = BigInt(m[2]) * SCALE + BigInt(frac.slice(0, SCALE_DIGITS));
  if (Number(frac[SCALE_DIGITS]) >= 5) v += 1n; // half-up beyond 8 digits
  return m[1] ? -v : v;
}

function numberToPlain(n: number): string {
  if (!Number.isFinite(n)) throw new TypeError(`Not a finite number: ${n}`);
  return n.toFixed(SCALE_DIGITS + 1);
}

/** Rounds to `digits` decimals, half away from zero (the usual commercial rounding). */
export function round(a: Dec, digits = 2): Dec {
  const unit = 10n ** BigInt(SCALE_DIGITS - digits);
  const half = unit / 2n;
  const q = (a < 0n ? -a : a) + half;
  const r = (q / unit) * unit;
  return a < 0n ? -r : r;
}

export function mul(a: Dec, b: Dec): Dec {
  const p = a * b;
  const half = SCALE / 2n;
  return p < 0n ? -((-p + half) / SCALE) : (p + half) / SCALE;
}

/** a * percent / 100 */
export function pct(a: Dec, percent: Dec): Dec {
  return mul(a, percent / 100n); // exact while percent has <= 6 decimals
}

export function sum(xs: Dec[]): Dec {
  return xs.reduce((s, x) => s + x, 0n);
}

/** Plain decimal string; `digits` fixes the decimals, otherwise trailing zeros are trimmed. */
export function fmt(a: Dec, digits?: number): string {
  const neg = a < 0n;
  const abs = neg ? -a : a;
  const int = (abs / SCALE).toString();
  let frac = (abs % SCALE).toString().padStart(SCALE_DIGITS, "0");
  frac = digits === undefined ? frac.replace(/0+$/, "") : frac.slice(0, digits);
  return (neg ? "-" : "") + int + (frac ? "." + frac : "");
}

export function toNumber(a: Dec): number {
  return Number(fmt(a));
}
