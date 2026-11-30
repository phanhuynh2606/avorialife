import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  reactStrictMode: true,
  transpilePackages: ["@avoria/contracts"],
};

export default nextConfig;
