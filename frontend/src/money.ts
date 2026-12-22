/** R$ amounts the Brazilian way: 1500 -> "1.500", 99.5 -> "99,50". */
export function formatMoney(value: number | string | null | undefined): string {
  const n = Number(value);
  if (!isFinite(n)) return "";
  const [int, cents] = Math.abs(n).toFixed(2).split(".");
  const withDots = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${n < 0 ? "-" : ""}${withDots}${cents === "00" ? "" : `,${cents}`}`;
}

/** "1.500" and "1.500,00" are R$ 1.500 in Brazil; "220,5" and "220.50" are cents. */
export function parsePay(text: string): number {
  // "220," (still typing the cents) is 220.
  let t = text.trim().replace(/^R\$\s*/, "").replace(/\s/g, "").replace(/[,.]$/, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  return /^\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN;
}
