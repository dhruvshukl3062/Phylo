import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The e2e suite runs its own server next to a developer's `next dev`; each needs its own build directory.
  distDir: process.env.PHYLO_DIST_DIR || ".next",
};

export default nextConfig;
