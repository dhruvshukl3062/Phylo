import { errorResponse, failure, json } from "../../../lib/api";
import { createSeedState } from "../../../lib/seedState";
import { getStore } from "../../../lib/store";

export const dynamic = "force-dynamic";

// DEMO ONLY: restore the seed scenario. Disabled unless PHYLO_RESET_KEY is set; send it as `x-phylo-reset-key`.
// stateVersion keeps increasing (current + 1) so polling clients don't discard the reset as stale.
export async function POST(req: Request): Promise<Response> {
  const key = process.env.PHYLO_RESET_KEY;
  if (!key) return errorResponse(404, "NOT_FOUND", "Demo reset is disabled.");
  if (req.headers.get("x-phylo-reset-key") !== key) {
    return errorResponse(401, "INVALID_RESET_KEY", "Missing or wrong x-phylo-reset-key.");
  }
  try {
    const store = getStore();
    for (let attempt = 0; attempt < 3; attempt++) {
      const current = await store.read();
      const seed = createSeedState();
      if (!current) {
        await store.seedIfMissing(seed);
        return json({ state: (await store.read()) ?? seed });
      }
      const next = { ...seed, stateVersion: current.stateVersion + 1 };
      if (await store.writeIfVersion(current.stateVersion, next)) return json({ state: next });
    }
    return errorResponse(409, "STATE_VERSION_CONFLICT", "State kept changing during reset; retry.");
  } catch (e) {
    return failure(e);
  }
}
