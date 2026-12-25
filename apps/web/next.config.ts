import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export",
  trailingSlash: false,
  images: { unoptimized: true },
  transpilePackages: ["@cava/shared"],
  reactStrictMode: true,
  // Always a literal so production builds drop the local-test sign-in path entirely.
  env: { NEXT_PUBLIC_TEST_AUTH: process.env.NEXT_PUBLIC_TEST_AUTH === "1" ? "1" : "0" },
  poweredByHeader: false,
};
export default config;