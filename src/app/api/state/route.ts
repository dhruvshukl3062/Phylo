import { failure, json, loadState } from "../../../lib/api";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const state = await loadState();
    return state instanceof Response ? state : json({ state });
  } catch (e) {
    return failure(e);
  }
}
