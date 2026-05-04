import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/line-webhook",
        destination: "/api/line/webhook",
      },
    ];
  },
};

export default nextConfig;
