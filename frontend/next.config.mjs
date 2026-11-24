import { dirname } from "path";
import { fileURLToPath } from "url";

// The browser talks only to this Next.js server; /api/* is forwarded to the FastAPI backend,
// which can stay bound to 127.0.0.1. One address works for everyone who can reach this site.
const BACKEND_URL = (process.env.BACKEND_URL ?? "http://127.0.0.1:8001").replace(/\/$/, "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: dirname(fileURLToPath(import.meta.url)),
  // Upload chunks are 8 MB; allow headroom through the /api proxy (default cap is 10 MB).
  experimental: { proxyTimeout: 120_000, middlewareClientMaxBodySize: "20mb" },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${BACKEND_URL}/api/:path*` }];
  },
};
export default nextConfig;
