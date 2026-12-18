import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  env: { NEXT_PUBLIC_GAME_BUILD: new Date().toISOString() },
  images: { unoptimized: true },
  reactStrictMode: true,
  transpilePackages: ["@avoria/contracts", "@avoria/game-client"],
};

export default nextConfig;
