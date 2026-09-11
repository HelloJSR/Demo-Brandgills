import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@brandgills/shared"],
  devIndicators: false,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lulaclzvuzfpclkyfcze.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
};

export default nextConfig;
