import { describe, expect, it } from "vitest";
import { followLight, LIGHT, lightProps } from "./light";

const panel = () => {
  const set = new Map<string, string>();
  const el = { getBoundingClientRect: () => ({ left: 100, top: 40 }), style: { setProperty: (k: string, v: string) => void set.set(k, v) } } as unknown as HTMLElement;
  return { el, set };
};

describe("followLight", () => {
  it("follows the pointer on a panel that is drawn at half its size", () => {
    const set = new Map<string, string>();
    const el = { offsetWidth: 760, offsetHeight: 540, getBoundingClientRect: () => ({ left: 100, top: 40, width: 380, height: 270 }), style: { setProperty: (k: string, v: string) => void set.set(k, v) } } as unknown as HTMLElement;
    followLight({ pointerType: "mouse", clientX: 290, clientY: 175, currentTarget: el });
    expect(set.get("--light-x")).toBe("380px");
    expect(set.get("--light-y")).toBe("270px");
  });

  it("writes the pointer's place in the panel's own pixels", () => {
    const { el, set } = panel();
    followLight({ pointerType: "mouse", clientX: 151.4, clientY: 62.6, currentTarget: el });
    expect(set.get("--light-x")).toBe("51px");
    expect(set.get("--light-y")).toBe("23px");
  });

  it("leaves the light where it is for a finger or a pen", () => {
    const { el, set } = panel();
    followLight({ pointerType: "touch", clientX: 150, clientY: 60, currentTarget: el });
    followLight({ pointerType: "pen", clientX: 150, clientY: 60, currentTarget: el });
    expect(set.size).toBe(0);
  });

  it("is what a panel is given, under one class name", () => {
    expect(LIGHT).toBe("glass-light");
    expect(lightProps.onPointerMove).toBe(followLight);
    expect(lightProps.onPointerEnter).toBe(followLight);
  });
});
