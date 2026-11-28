import { describe, expect, it } from "vitest";
import { addressWith, visitInAddress } from "./takeHome";

const ID = "stage-a22c71e0-6f67-46bc-9dce-1b0bb6b648c4";

describe("the patient's address of a visit", () => {
  it("names the visit, and nothing that is not one", () => {
    expect(visitInAddress(`?visit=${ID}`)).toBe(ID);
    expect(visitInAddress(`?demo&visit=${ID}`)).toBe(ID);
    expect(visitInAddress("?visit=../../etc/passwd")).toBeNull();
    expect(visitInAddress("")).toBeNull();
  });

  it("puts the visit in and takes it out, keeping every other parameter", () => {
    expect(addressWith("http://x/?demo", ID)).toBe(`/?demo=&visit=${ID}`);
    expect(addressWith(`http://x/?demo&visit=${ID}`, null)).toBe("/?demo=");
    expect(addressWith("http://x/", null)).toBe("/");
  });
});
