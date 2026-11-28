import { describe, expect, it } from "vitest";
import { patientRoute } from "./route";

describe("patient route", () => {
  it("opens the sample visit on /patient", () => {
    expect(patientRoute("/patient")).toEqual({ visitId: null });
    expect(patientRoute("/patient/")).toEqual({ visitId: null });
  });
  it("reads the visit id the server hands out (24 hex)", () => {
    expect(patientRoute("/visit/0123456789abcdef01234567")).toEqual({ visitId: "0123456789abcdef01234567" });
  });
  it("ignores anything else", () => {
    expect(patientRoute("/")).toBeNull();
    expect(patientRoute("/visit/../etc")).toBeNull();
    expect(patientRoute("/kit")).toBeNull();
  });
});
