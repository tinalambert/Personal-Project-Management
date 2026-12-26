import type { NextConfig } from "next";

// Development proxies API calls to a local backend. Builds are a static export,
// which does not support rewrites.
const nextConfig: NextConfig =
  process.env.NODE_ENV === "development"
    ? {
        rewrites: async () => [
          {
            source: "/api/:path*",
            destination: "http://127.0.0.1:8000/api/:path*",
          },
        ],
      }
    : {
        output: "export",
        trailingSlash: true,
        images: { unoptimized: true },
      };

export default nextConfig;
