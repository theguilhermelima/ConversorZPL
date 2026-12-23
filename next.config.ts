import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  env: {
    NEXT_PB_SUPABASE_URL: process.env.NEXT_PB_SUPABASE_URL,
    NEXT_PB_SUPABASE_ANON_KEY: process.env.NEXT_PB_SUPABASE_ANON_KEY,
  },
  serverExternalPackages: ['@resvg/resvg-js'],
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
