import { describe, expect, it } from "vitest";
import { REST } from "./drag";
import { POSE_EVERY, REPLAY_LEAD, REPLAY_MAX_GAP, addPose, pinnedByPart, replayAt, replayPlan, replaySeconds, type SessionEvent } from "./session";

const moved = { slide: 0.02, twist: 0, bend: 0.1 };

describe("addPose", () => {
  it("keeps nothing while the shin rests, then samples it at most every POSE_EVERY", () => {
    let ev: SessionEvent[] = addPose([], 0, REST);
    expect(ev).toHaveLength(0);
    ev = addPose(ev, 1, moved);
    ev = addPose(ev, 1 + POSE_EVERY / 2, { ...moved, slide: 0.03 });
    expect(ev).toHaveLength(1);
    ev = addPose(ev, 1 + POSE_EVERY, { ...moved, slide: 0.03 });
    expect(ev).toHaveLength(2);
  });

  it("always keeps the moment the shin comes back to rest, once", () => {
    let ev = addPose([], 1, moved);
    ev = addPose(ev, 1.001, REST);
    ev = addPose(ev, 1.5, REST);
    expect(ev.map((e) => e.kind === "pose" && e.pose)).toEqual([moved, REST]);
  });
});

describe("pinnedByPart", () => {
  it("groups each sentence under the part current when it was said, parts in first-talked order", () => {
    const ev: SessionEvent[] = [
      { at: 0, kind: "say", part: null, text: "Hello." },
      { at: 1, kind: "select", part: "acl" },
      { at: 2, kind: "say", part: "acl", text: "This is the ACL." },
      { at: 3, kind: "say", part: "tibia", text: "The shin bone." },
      { at: 4, kind: "say", part: "acl", text: "It is torn." },
    ];
    expect(pinnedByPart(ev)).toEqual([
      { part: null, sentences: [{ at: 0, text: "Hello." }] },
      { part: "acl", sentences: [{ at: 2, text: "This is the ACL." }, { at: 4, text: "It is torn." }] },
      { part: "tibia", sentences: [{ at: 3, text: "The shin bone." }] },
    ]);
  });
});

describe("replay", () => {
  const ev: SessionEvent[] = [
    { at: 10, kind: "select", part: "acl" },
    { at: 11, kind: "say", part: "acl", text: "This band holds the shin." },
    { at: 40, kind: "mode", mode: "torn" },
    { at: 41, kind: "pose", pose: { slide: 0.02, twist: 0, bend: 0 } },
    { at: 42, kind: "pose", pose: { slide: 0.04, twist: 0.02, bend: 0 } },
    { at: 43, kind: "pose", pose: REST },
  ];
  const plan = replayPlan(ev);

  it("keeps the order, starts just after zero and cuts long pauses short", () => {
    expect(plan.map((e) => e.kind)).toEqual(ev.map((e) => e.kind));
    expect(plan[0].at).toBe(REPLAY_LEAD);
    expect(plan[2].at - plan[1].at).toBeCloseTo(REPLAY_MAX_GAP, 9);
    expect(plan[4].at - plan[3].at).toBeCloseTo(1, 9);
    expect(replaySeconds(plan)).toBeGreaterThan(plan[plan.length - 1].at);
  });

  it("plays back the part, the sentences, the mode and the pose between its samples", () => {
    const start = { part: null, mode: "healthy" as const };
    expect(replayAt(plan, 0, start)).toEqual({ part: null, mode: "healthy", pose: REST, said: 0 });
    const mid = replayAt(plan, (plan[3].at + plan[4].at) / 2, start);
    expect(mid.part).toBe("acl");
    expect(mid.mode).toBe("torn");
    expect(mid.said).toBe(1);
    expect(mid.pose.slide).toBeCloseTo(0.03, 9);
    expect(replayAt(plan, 999, start).pose).toEqual(REST);
  });
});
