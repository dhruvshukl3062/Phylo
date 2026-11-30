import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PHYLO_E2E_PORT ?? 3217);

// The suite starts its own server on the in-memory store, so it never touches the shared
// Supabase row and can run while `next dev` is open (it builds into .next-e2e).
export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } }],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/api/state`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      PHYLO_DIST_DIR: ".next-e2e",
      PHYLO_STORE: "memory",
      PHYLO_DEMO_ENGINEER_SWITCHING: "true",
      PHYLO_INGEST_TOKEN: "e2e-ingest",
      PHYLO_RESET_KEY: "e2e-reset",
      // Typed capture must work with no model configured.
      ANTHROPIC_API_KEY: "",
    },
  },
});
