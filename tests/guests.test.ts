import { describe, expect, it } from "vitest";
import { applyCommit, guestEngineer, guestId } from "../src/engine";
import { createSeedState } from "../src/lib/seedState";

describe("session guests", () => {
  it("round-trips a trimmed name and rejects bad ids", () => {
    expect(guestEngineer(guestId("  Ada   Lovelace "))).toEqual({ id: "guest:Ada Lovelace", name: "Ada Lovelace", role: "Guest" });
    expect(guestEngineer("guest:")).toBeUndefined();
    expect(guestEngineer("guest: padded")).toBeUndefined();
    expect(guestEngineer("engineer-alex")).toBeUndefined();
  });

  it("can author a commit without being added to project state", () => {
    const state = createSeedState();
    const { state: next, commit } = applyCommit(
      state,
      { engineerId: guestId("Ada"), message: "Swap motor", changes: [{ componentId: state.components[0].id, action: "replaced" }], expectedStateVersion: state.stateVersion },
      { id: "c-guest", timestamp: "2026-12-14T22:00:00.000Z" },
    );
    expect(commit.author.name).toBe("Ada");
    expect(next.engineers).toEqual(state.engineers);
  });
});
