/** Common email-domain typos -> the intended domain. Keep in step with
 * backend/src/modules/leads/lead.email-check.ts, which re-checks on submit. */
const EMAIL_DOMAIN_TYPOS: Readonly<Record<string, string>> = {
  "gmial.com": "gmail.com", "gamil.com": "gmail.com", "gmai.com": "gmail.com", "gmal.com": "gmail.com",
  "gmil.com": "gmail.com", "gnail.com": "gmail.com", "gmaill.com": "gmail.com", "gmali.com": "gmail.com",
  "gimail.com": "gmail.com", "gmail.co": "gmail.com", "gmail.cm": "gmail.com", "gmail.con": "gmail.com",
  "gmail.om": "gmail.com", "gmail.comm": "gmail.com", "gmail.cmo": "gmail.com", "gmail.coom": "gmail.com",
  "gmail.in": "gmail.com", "googlemail.co": "googlemail.com",
  "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yhoo.com": "yahoo.com", "yahoo.con": "yahoo.com",
  "yahoo.cm": "yahoo.com", "hotmial.com": "hotmail.com", "hotmal.com": "hotmail.com", "hotmai.com": "hotmail.com",
  "hotmail.con": "hotmail.com", "hotmail.co": "hotmail.com", "outlok.com": "outlook.com", "outllok.com": "outlook.com",
  "outlook.con": "outlook.com", "iclod.com": "icloud.com", "icloud.con": "icloud.com",
};

/** The corrected address when the domain is a known typo, else null. */
export function suggestEmailFix(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const fixed = EMAIL_DOMAIN_TYPOS[email.slice(at + 1).toLowerCase()];
  return fixed ? `${email.slice(0, at)}@${fixed}` : null;
}
