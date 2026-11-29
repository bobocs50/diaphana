import { describe, expect, it } from "vitest";
import { micTap } from "./useTakeHomeVoice";

describe("a tap on the take-home mic", () => {
  it("opens it at rest and sends what it heard while recording", () => {
    expect(micTap("idle")).toBe("open");
    expect(micTap("recording")).toBe("send");
  });
  it("stops the answer while it is fetched or read aloud", () => {
    expect(micTap("thinking")).toBe("stop");
    expect(micTap("speaking")).toBe("stop");
    expect(micTap("opening")).toBe("stop");
  });
});
