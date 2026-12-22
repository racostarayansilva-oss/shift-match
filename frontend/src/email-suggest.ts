/** Common Brazilian e-mail providers: a domain one or two letters away from these is almost
 *  always a typo ("gmail.conc", "gmial.com", "hotmail.con"). */
const DOMAINS = [
  "gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "yahoo.com.br", "icloud.com",
  "live.com", "msn.com", "uol.com.br", "bol.com.br", "terra.com.br", "hotmail.com.br", "outlook.com.br",
];

/** Real providers that are one or two letters away from the list above: never "correct" them. */
const ALSO_REAL = new Set([
  "mail.com", "ymail.com", "me.com", "mac.com", "aol.com", "gmx.com", "zoho.com", "proton.me",
  "protonmail.com", "yandex.com", "oi.com.br", "ig.com.br", "globo.com", "globomail.com", "r7.com",
  "zipmail.com.br", "live.com.br", "yahoo.com.ar", "hotmail.es", "outlook.es", "email.com",
]);

function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length];
}

/** The corrected address when the domain looks like a typo of a common provider, else null. */
export function suggestEmail(email: string): string | null {
  const at = email.trim().lastIndexOf("@");
  if (at < 1) return null;
  const user = email.trim().slice(0, at);
  const domain = email.trim().slice(at + 1).toLowerCase();
  if (!domain || DOMAINS.includes(domain) || ALSO_REAL.has(domain)) return null;
  let best: string | null = null;
  // Short domains are only one letter off when it is really a typo ("gmal.com"), longer ones up to two.
  let bestDist = domain.length < 9 ? 2 : 3;
  for (const d of DOMAINS) {
    const dist = distance(domain, d);
    if (dist < bestDist) { best = d; bestDist = dist; }
  }
  return best ? `${user}@${best}` : null;
}

/** Shape check before calling the server: something@something.tld, no spaces. */
export function looksLikeEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email.trim());
}
