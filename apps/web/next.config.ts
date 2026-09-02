import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@brandgills/shared"],
  devIndicators: false,
};

export default nextConfig;
