import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/shortcuts/Log-to-DailyDex.shortcut",
        headers: [
          {
            key: "Content-Type",
            value: "application/octet-stream",
          },
          {
            key: "Content-Disposition",
            value: 'attachment; filename="Log to DailyDex.shortcut"',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
