import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialProjectState } from "../src/data/robot";
import { parseDraft } from "../src/lib/capture";
import { llmParseChange, type ChangeParser } from "../src/lib/capture/llm";
import { extractReason, matchChangeType, matchComponent, matchDraft } from "../src/lib/capture/matcher";

const { components } = createInitialProjectState();
const sentence = "I replaced the front left motor because the bearings were damaged";
const noModel: ChangeParser = async () => null;

describe("deterministic matcher", () => {
  it("reads the demo sentence", () => {
    const draft = matchDraft(sentence, components, { engineerId: "engineer-alex", source: "voice" });
    expect(draft).toMatchObject({
      componentId: "front-left-motor", changeType: "replaced", reason: "The bearings were damaged",
      message: "Replaced front-left motor", fromVersion: 1, toVersion: 2,
      engineerId: "engineer-alex", source: "voice", transcript: sentence, parser: "matcher",
    });
    expect(draft.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it.each([
    ["swapped the FL motor", "front-left-motor"],
    ["Replaced the front-right motor.", "front-right-motor"],
    ["new right front motor went in", "front-right-motor"],
    ["tightened the lidar mount", "lidar"],
    ["reflashed the motor controller", "motor-controller"],
    ["replaced the e-stop relay", "safety-controller"],
    ["adjusted the arm", "robotic-arm"],
    ["replaced the batteries", "battery"],
  ])("matches %s", (text, id) => {
    expect(matchComponent(text, components).componentId).toBe(id);
  });

  it("never matches the opposite side", () => {
    expect(matchComponent("replaced the rear left motor", components).componentId).not.toBe("front-right-motor");
    expect(matchComponent("replaced the front left motor", components).componentId).toBe("front-left-motor");
  });

  it("does not guess when the words are ambiguous or unknown", () => {
    expect(matchComponent("replaced the motor", components).componentId).toBeNull();
    expect(matchComponent("replaced the flux capacitor", components).componentId).toBeNull();
    expect(matchDraft("something feels off", components)).toMatchObject({ componentId: null, confidence: 0, message: "Hardware change" });
  });

  it.each([
    "swapped the wheel encoder on the front-left motor",
    "replaced the camera, it sits next to the front right motor",
    "replaced the gripper pads, arm controller untouched",
    "re-seated the battery connector on the motor controller",
  ])("does not pick one of two named parts: %s", (text) => {
    expect(matchComponent(text, components)).toEqual({ componentId: null, confidence: 0.2 });
  });

  it("treats a name inside a longer name as one mention", () => {
    expect(matchComponent("replaced the arm controller", components)).toEqual({ componentId: "arm-controller", confidence: 0.9 });
    expect(matchComponent("checked the navigation subsystem", components).componentId).toBe("navigation");
    expect(matchComponent("replaced the e-stop relay", components).componentId).toBe("safety-controller");
  });

  it("ignores parts that only appear in the reason", () => {
    const draft = matchDraft("replaced the motor controller because the front left motor stalled", components);
    expect(draft.componentId).toBe("motor-controller");
    expect(draft.reason).toBe("The front left motor stalled");
  });

  it("classifies the change and extracts the reason", () => {
    expect(matchChangeType("flashed new firmware")).toBe("firmware");
    expect(matchChangeType("took off the gripper")).toBe("removed");
    expect(matchChangeType("installed a camera")).toBe("added");
    expect(matchChangeType("re-seated the connector")).toBe("adjusted");
    expect(matchChangeType("looked at it")).toBeNull();
    expect(extractReason("replaced it due to a cracked housing.")).toBe("A cracked housing");
    expect(extractReason("replaced it")).toBeUndefined();
  });

  it("lets the selected component override the words", () => {
    const draft = matchDraft(sentence, components, { selectedComponentId: "imu" });
    expect(draft).toMatchObject({ componentId: "imu", message: "Replaced IMU", changeType: "replaced" });
    // Words that clearly name another part keep the selection but flag it for a check.
    expect(matchDraft(sentence, components, { selectedComponentId: "imu" }).confidence).toBeLessThan(0.6);
    expect(matchDraft("swapped it out", components, { selectedComponentId: "imu" }).confidence).toBe(1);
    // An unknown selection is ignored instead of producing a draft for a part that does not exist.
    expect(matchDraft(sentence, components, { selectedComponentId: "warp-drive" }).componentId).toBe("front-left-motor");
  });
});

describe("parseDraft", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the matcher when no API key is configured", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    // The real model parser: without a key it must return null without any network call.
    expect(await llmParseChange(sentence, components)).toBeNull();
    const draft = await parseDraft(sentence, components, { source: "typed" });
    expect(draft).toMatchObject({ componentId: "front-left-motor", changeType: "replaced", parser: "matcher" });
  });

  it("falls back to the matcher when the model call fails", async () => {
    const failing: ChangeParser = async () => {
      throw new Error("timeout");
    };
    expect(await parseDraft(sentence, components, {}, failing)).toMatchObject({ componentId: "front-left-motor", parser: "matcher" });
    expect(await parseDraft(sentence, components, {}, noModel)).toMatchObject({ componentId: "front-left-motor", parser: "matcher" });
  });

  it("uses the model's reading when it is usable", async () => {
    const model: ChangeParser = async () => ({ componentId: "wheel-encoder", changeType: "adjusted", reason: "Slipping on the shaft", confidence: 0.9 });
    expect(await parseDraft("the odometry thing was slipping so I snugged it", components, { engineerId: "engineer-sam" }, model)).toMatchObject({
      componentId: "wheel-encoder", changeType: "adjusted", reason: "Slipping on the shaft", parser: "llm", message: "Adjusted wheel encoder", engineerId: "engineer-sam",
    });
  });

  it("rejects a component the project does not have", async () => {
    const hallucinating: ChangeParser = async () => ({ componentId: "rear-left-motor", changeType: "replaced", confidence: 0.9 });
    expect(await parseDraft(sentence, components, {}, hallucinating)).toMatchObject({ componentId: "front-left-motor", parser: "matcher" });
  });

  it("keeps an outright name match when the model is unsure", async () => {
    const unsure: ChangeParser = async () => ({ componentId: null, changeType: "replaced", confidence: 0 });
    expect(await parseDraft(sentence, components, {}, unsure)).toMatchObject({ componentId: "front-left-motor", parser: "matcher", confidence: 0.5 });
  });

  it("applies the selected component over the model", async () => {
    const model: ChangeParser = async () => ({ componentId: "camera", changeType: "replaced", confidence: 0.9 });
    // The selection wins, and because the model read a different part the card asks for a check.
    expect(await parseDraft("swapped it", components, { selectedComponentId: "lidar" }, model)).toMatchObject({ componentId: "lidar", confidence: 0.5 });
    const agrees: ChangeParser = async () => ({ componentId: "lidar", changeType: "replaced", confidence: 0.9 });
    expect(await parseDraft("swapped it", components, { selectedComponentId: "lidar" }, agrees)).toMatchObject({ componentId: "lidar", confidence: 1 });
  });
});
