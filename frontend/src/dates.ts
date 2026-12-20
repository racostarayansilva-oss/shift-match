/** Datas das vagas: a API guarda AAAA-MM-DD; o app mostra e recebe DD/MM/AAAA. */

const pad = (n: number) => String(n).padStart(2, "0");

/** Plain dates are local calendar days; parsing them as UTC would show the previous day in Brazil. */
function parse(iso?: string | null): Date | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

/** "2026-06-15" -> "15/06/2026". */
export function formatDateBR(iso?: string | null): string {
  const d = parse(iso);
  if (!d) return iso ?? "";
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** "2026-06-15" -> "seg., 15/06/2026". */
export function formatDateBRWeekday(iso?: string | null): string {
  const d = parse(iso);
  if (!d) return iso ?? "";
  return `${d.toLocaleDateString("pt-BR", { weekday: "short" })}, ${formatDateBR(iso)}`;
}

/** Puts the slashes in while the user types: "15062026" -> "15/06/2026". */
export function maskDateInput(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** "15/06/2026" -> "2026-06-15"; null when it is not a real calendar day. */
export function brToIso(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** Today as AAAA-MM-DD, on the phone's calendar. */
export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
