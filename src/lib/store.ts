// SERVER ONLY. Never import this from client components: it reads the service-role key.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ProjectState } from "../types";
import { createSeedState } from "./seedState";

export interface ProjectStore {
  /** Current persisted state, or null if the project row has not been seeded. */
  read(): Promise<ProjectState | null>;
  /** Atomically replace state only if the persisted version still equals `expectedVersion`. */
  writeIfVersion(expectedVersion: number, next: ProjectState): Promise<boolean>;
  /** Insert the seed state if no row exists. Returns true if it inserted. */
  seedIfMissing(seed: ProjectState): Promise<boolean>;
}

export class StoreConfigError extends Error {
  code = "STORE_NOT_CONFIGURED";
}

const projectId = () => process.env.PHYLO_PROJECT_ID || "phylo-demo";

// ---------- Supabase (default) ----------

let client: SupabaseClient | null = null;

function supabase(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new StoreConfigError(
      "Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or PHYLO_STORE=memory for local development.",
    );
  }
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

const supabaseStore: ProjectStore = {
  async read() {
    const { data, error } = await supabase()
      .from("projects")
      .select("state, state_version")
      .eq("id", projectId())
      .maybeSingle();
    if (error) throw new Error(`Supabase read failed: ${error.message}`);
    if (!data) return null;
    // The column is authoritative for concurrency; keep the JSON copy consistent with it.
    return { ...(data.state as ProjectState), stateVersion: data.state_version };
  },

  async writeIfVersion(expectedVersion, next) {
    // Single UPDATE ... WHERE state_version = expected: Postgres guarantees only one writer wins.
    const { data, error } = await supabase()
      .from("projects")
      .update({ state: next, state_version: next.stateVersion, updated_at: new Date().toISOString() })
      .eq("id", projectId())
      .eq("state_version", expectedVersion)
      .select("id");
    if (error) throw new Error(`Supabase write failed: ${error.message}`);
    return data.length === 1;
  },

  async seedIfMissing(seed) {
    const { data, error } = await supabase()
      .from("projects")
      .upsert({ id: projectId(), state: seed, state_version: seed.stateVersion }, { onConflict: "id", ignoreDuplicates: true })
      .select("id");
    if (error) throw new Error(`Supabase seed failed: ${error.message}`);
    return data.length === 1;
  },
};

// ---------- In-memory (dev only, PHYLO_STORE=memory) ----------
// ponytail: one Node process only. Not shared across server instances/serverless functions, lost on restart.

const mem = globalThis as unknown as { __phyloState?: ProjectState | null };

const memoryStore: ProjectStore = {
  async read() {
    if (mem.__phyloState === undefined) mem.__phyloState = createSeedState();
    return mem.__phyloState && structuredClone(mem.__phyloState);
  },
  async writeIfVersion(expectedVersion, next) {
    // No await between check and set, so this is atomic within the process.
    if (!mem.__phyloState || mem.__phyloState.stateVersion !== expectedVersion) return false;
    mem.__phyloState = structuredClone(next);
    return true;
  },
  async seedIfMissing(seed) {
    if (mem.__phyloState) return false;
    mem.__phyloState = structuredClone(seed);
    return true;
  },
};

export function getStore(): ProjectStore {
  if (process.env.PHYLO_STORE === "memory") {
    if (process.env.NODE_ENV === "production") {
      throw new StoreConfigError("PHYLO_STORE=memory is development-only and refused in production.");
    }
    return memoryStore;
  }
  return supabaseStore;
}

/** Test helper: drop in-memory state so the next read re-seeds. */
export function resetMemoryStore(): void {
  mem.__phyloState = undefined;
}
