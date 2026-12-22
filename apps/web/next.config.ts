import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  productionBrowserSourceMaps: process.env.WEB_UPLOAD_MAPS === "1",
  env: {
    NEXT_PUBLIC_GAME_BUILD: new Date().toISOString(),
    NEXT_PUBLIC_SENTRY_RELEASE: process.env.WEB_RELEASE ?? "",
  },
  images: { unoptimized: true },
  reactStrictMode: true,
  transpilePackages: ["@avoria/contracts", "@avoria/game-client"],
};

export default nextConfig;
