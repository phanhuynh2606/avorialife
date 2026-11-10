import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@avoria/contracts", "@avoria/game-client"],
};

export default nextConfig;
