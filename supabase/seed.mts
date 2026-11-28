// Seed the project row if it doesn't exist. Usage: npm run db:seed
// To restore the demo scenario on an existing row, call POST /api/reset instead.
import { createSeedState } from "../src/lib/seedState";
import { getStore } from "../src/lib/store";

const inserted = await getStore().seedIfMissing(createSeedState());
console.log(
  inserted
    ? `Seeded project "${process.env.PHYLO_PROJECT_ID || "phylo-demo"}".`
    : "Project row already exists; left untouched (use POST /api/reset to restore the demo).",
);
