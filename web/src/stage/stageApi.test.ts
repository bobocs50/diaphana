import { describe, expect, it } from "vitest";
import { createTapHub } from "./stageApi";

describe("createTapHub", () => {
  it("tells every listener which structure was tapped", () => {
    const hub = createTapHub(), heard: string[] = [];
    hub.listen((id, label) => heard.push(`a:${id}:${label}`));
    hub.listen((id) => heard.push(`b:${id}`));
    hub.emit("anterior_cruciate_ligament", "Anterior cruciate ligament");
    expect(heard).toEqual(["a:anterior_cruciate_ligament:Anterior cruciate ligament", "b:anterior_cruciate_ligament"]);
  });

  it("stops telling a listener that has left", () => {
    const hub = createTapHub(), heard: string[] = [];
    const off = hub.listen((id) => heard.push(id));
    hub.emit("femur", "Femur");
    off();
    hub.emit("tibia", "Tibia");
    expect(heard).toEqual(["femur"]);
  });

  it("still tells the others when one listener fails", () => {
    const hub = createTapHub(), heard: string[] = [];
    hub.listen(() => { throw new Error("broken listener"); });
    hub.listen((id) => heard.push(id));
    hub.emit("patella", "Patella");
    expect(heard).toEqual(["patella"]);
  });
});
