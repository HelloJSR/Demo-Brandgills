import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@brandgills/shared"],
  devIndicators: false,
  experimental: {
    serverActions: {
      // Chat files (20MB), campaign covers and signatures are uploaded
      // through server actions; the 1MB default rejected most of them.
      // Large deliverable videos skip this and go straight to storage.
      bodySizeLimit: "25mb",
    },
  },
  images: {
    remotePatterns: [
      {
        // Wildcarded (not the one project ref) so avatar/cover uploads
        // still render if the Supabase project ref ever differs between
        // environments (e.g. a different project configured on Vercel).
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
};

export default nextConfig;
