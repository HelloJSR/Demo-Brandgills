import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@brandgills/shared"],
  devIndicators: false,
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
