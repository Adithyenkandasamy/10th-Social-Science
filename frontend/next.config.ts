import dns from "node:dns";
import type { NextConfig } from "next";

// Avoid 3s+ IPv6 DNS timeouts when Next.js fetches Google Fonts on hosts with broken IPv6 DNS.
dns.setDefaultResultOrder("ipv4first");

const rawOrigin = (process.env.NEXT_PUBLIC_API_URL?.trim() || "http://127.0.0.1:8000")
  .replace(/\/api\/?$/, "")
  .replace(/\/+$/, "");

const normalizedOrigin = /^https?:\/\//i.test(rawOrigin)
  ? rawOrigin
  : `${
      /(localhost|127\.0\.0\.1)/i.test(rawOrigin) || rawOrigin.includes(":")
        ? "http://"
        : "https://"
    }${rawOrigin}`;

// Server-side rewrite connects directly via 127.0.0.1 if configured as localhost,
// avoiding IPv6 (::1) refusal when uvicorn binds 127.0.0.1.
const backendOrigin = normalizedOrigin.replace(/^http:\/\/localhost:/i, "http://127.0.0.1:");

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        source: "/backend/:path*",
        destination: `${backendOrigin}/:path*`,
      },
    ];
  },
};

export default nextConfig;
