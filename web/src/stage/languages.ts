// The languages a visit can run in (docs/FRONTEND.md 7a), each under its own name so a patient finds theirs.
export const LANGUAGES = [
  { code: "de", name: "Deutsch" },
  { code: "en", name: "English" },
  { code: "tr", name: "Türkçe" },
  { code: "ar", name: "العربية" },
  { code: "uk", name: "Українська" },
  { code: "ru", name: "Русский" },
  { code: "pl", name: "Polski" },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["code"];

export function languageName(code: LanguageCode): string {
  return LANGUAGES.find((l) => l.code === code)?.name ?? code;
}

/** The language after this one, round the list: one tap on a menu row changes it. */
export function nextLanguage(code: LanguageCode): LanguageCode {
  const at = LANGUAGES.findIndex((l) => l.code === code);
  return LANGUAGES[(at + 1) % LANGUAGES.length].code;
}
