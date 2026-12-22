/** Formatting applied while typing, so numbers always look the Brazilian way. */

export const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");

/** 12345678909 -> 123.456.789-09 (partial input is formatted as far as it goes). */
export function maskCpf(value: string): string {
  const d = onlyDigits(value).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** 11912345678 -> (11) 91234-5678; landlines (10 digits) -> (11) 1234-5678. A +55 in front is dropped. */
export function maskPhone(value: string): string {
  let d = onlyDigits(value);
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const rest = d.slice(2);
  if (rest.length <= 4) return `(${ddd}) ${rest}`;
  const split = d.length === 11 ? 5 : 4;
  return `(${ddd}) ${rest.slice(0, split)}-${rest.slice(split)}`;
}

/** Shows a saved phone formatted, when it has the digits of a Brazilian number; else as it is. */
export function formatPhone(value?: string | null): string {
  const d = onlyDigits(value || "");
  const local = d.length > 11 && d.startsWith("55") ? d.slice(2) : d;
  return local.length === 10 || local.length === 11 ? maskPhone(local) : (value || "");
}

/** 09001500 -> 09:00 - 15:00 */
export function maskHours(value: string): string {
  const d = onlyDigits(value).slice(0, 8);
  const parts = [d.slice(0, 2), d.slice(2, 4), d.slice(4, 6), d.slice(6, 8)];
  let out = parts[0];
  if (d.length > 2) out += `:${parts[1]}`;
  if (d.length > 4) out += ` - ${parts[2]}`;
  if (d.length > 6) out += `:${parts[3]}`;
  return out;
}

/** Reais while typing: 1500 -> 1.500, 1500,5 -> 1.500,5. A "." typed at the end (number pads
 *  without a comma) starts the cents, since the thousands dots are put in by the mask. */
export function maskMoney(next: string, prev = ""): string {
  let text = next.replace(/[^\d.,]/g, "");
  const typedSeparator = text.length > prev.length && /[.,]$/.test(text) && !prev.includes(",");
  if (typedSeparator) text = text.slice(0, -1) + ",";
  const comma = text.indexOf(",");
  const intDigits = onlyDigits(comma >= 0 ? text.slice(0, comma) : text).replace(/^0+(?=\d)/, "").slice(0, 7);
  const cents = comma >= 0 ? onlyDigits(text.slice(comma + 1)).slice(0, 2) : null;
  const grouped = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  if (cents === null) return grouped;
  return `${grouped || "0"},${cents}`;
}
