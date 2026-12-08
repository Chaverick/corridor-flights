import type { NextConfig } from "next";

const isGithubPages = process.env.GITHUB_PAGES === "true";
const basePath = isGithubPages ? "/corridor-flights" : "";
const apiBase =
  process.env.NEXT_PUBLIC_API_BASE ||
  "https://corridor-flights-api.armaan-shahanshah.workers.dev";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "export",
  basePath,
  assetPrefix: basePath || undefined,
  images: {
    unoptimized: true,
  },
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_API_BASE: apiBase,
  },
};

export default nextConfig;
