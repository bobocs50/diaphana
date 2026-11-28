import { describe, expect, it } from "vitest";
import { LANGUAGES, languageName, nextLanguage, type LanguageCode } from "./languages";

describe("languages", () => {
  it("lists the seven of docs/FRONTEND.md 7a, each once", () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(["de", "en", "tr", "ar", "uk", "ru", "pl"]);
  });

  it("shows a language under its own name", () => {
    expect(languageName("pl")).toBe("Polski");
    expect(languageName("en")).toBe("English");
  });

  it("goes round the list and comes back", () => {
    expect(nextLanguage("en")).toBe("tr");
    expect(nextLanguage("pl")).toBe("de");
    let code: LanguageCode = LANGUAGES[0].code;
    for (let i = 0; i < LANGUAGES.length; i++) code = nextLanguage(code);
    expect(code).toBe(LANGUAGES[0].code);
  });
});
