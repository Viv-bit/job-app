import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typedRoutes: false,
  serverExternalPackages: ["unpdf", "mammoth"],
};

export default nextConfig;
