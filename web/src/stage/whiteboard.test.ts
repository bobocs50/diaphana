import { describe, expect, it } from "vitest";
import { mirrors, sketchTopic } from "./whiteboard";

// Sentences as the knee's treatment script and the live visit say them (server/treatments/knee.json).
describe("the sketch a slide shows", () => {
  it.each([
    ["The ACL runs diagonally through the middle of the knee, from the thigh bone to the shin bone.", "acl-healthy"],
    ["This band in the middle is the ACL, and on your scan it is torn.", "acl-torn"],
    ["Most ACL injuries happen without a blow to the knee.", "acl-torn"],
    ["Without the ACL the shin bone can slide forward under the thigh bone.", "acl-torn"],
    ["That slip and twist of the shin bone is what a person feels as the knee giving way.", "acl-torn"],
    ["Other injuries in the knee, to a ligament, a meniscus or the cartilage, are usually treated in the same operation.", "menisci"],
    ["A tunnel is drilled in the thigh bone and one in the shin bone, so the graft can sit in the same place as the damaged ACL.", "tunnels"],
    ["The graft is pulled through the tunnel in the shin bone first and then up into the tunnel in the thigh bone.", "graft"],
    ["The graft is fixed at both ends, commonly with screws in the bone or with stitches tied to a small metal button on the outside of the bone.", "fixation"],
    ["Getting the strength of the front thigh muscle back is an essential goal. It is done with heavy strength training.", "rehab"],
    ["Balance, agility and jumping exercises train the muscles to hold the knee steady while it moves.", "rehab"],
  ])("%s", (sentence, topic) => {
    expect(sketchTopic(sentence)).toBe(topic);
  });

  it("is none when the words are about none of them", () => {
    expect(sketchTopic("The operation is usually keyhole surgery. Through small cuts the surgeon puts in a thin tube with a light and a camera.")).toBeNull();
    expect(sketchTopic("The cuts are closed with stitches or clips and covered with a dressing.")).toBeNull();
  });

  it("keeps a timeline running left to right for a left knee", () => {
    expect(mirrors("rehab")).toBe(false);
    expect(mirrors("graft")).toBe(true);
  });
});
