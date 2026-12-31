import type { NextConfig } from "next";
import { homeClassRecordingReleaseApproved } from "./lib/home-class-recording";
import { legacyPracticeRedirects } from "./lib/legacy-practice";
import { homeRewrites, memberHomeRedirect } from "./lib/home-rewrite";
import { guideRedirects } from "./lib/guides/redirects";
import { buildCsp } from "./lib/security/csp";

// Report-only: nothing is blocked. 'unsafe-eval' is added in development only (see lib/security/csp.ts).
const cspOptions = {
  development: process.env.NODE_ENV !== "production",
  vercelPreview: process.env.VERCEL_ENV === "preview",
};
const contentSecurityPolicy = buildCsp(cspOptions);

const submissionSources = [
  "./public/corpus/problems/*.json",
  "./public/corpus/english-problems/*.json",
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Render metadata in <head> for every user agent (incl. AI crawlers and link unfurlers).
  htmlLimitedBots: /.*/,
  images: {
    unoptimized: true,
  },
  outputFileTracingIncludes: {
    // Metadata routes read this logo from disk. Public/CDN assets are not otherwise
    // guaranteed to be traced into their functions. No corpus statements are needed.
    "/**/opengraph-image": ["./public/logo-mark-transparent.png"],
    "/api/submissions": submissionSources,
    "/api/submission-info/*": submissionSources,
  },
  outputFileTracingExcludes: {
    // PDFs are fetched by URL from public. Dynamic catalogue paths must not
    // cause Next to copy those CDN assets into each server function.
    "/**": ["./public/**/*.pdf"],
    // Submission routes hash the source JSON. Only the archive reader needs
    // the rendered statement pages on disk to check image availability.
    "/api/submissions": ["./public/corpus/documents/**/*"],
    "/api/submission-info/*": ["./public/corpus/documents/**/*"],
  },
  async redirects() {
    return [...legacyPracticeRedirects(), memberHomeRedirect(), ...guideRedirects()];
  },
  async rewrites() {
    // Before the filesystem, so the prerendered "/" is served only to requests without a session cookie.
    return { beforeFiles: homeRewrites(), afterFiles: [], fallback: [] };
  },
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      ...(homeClassRecordingReleaseApproved ? [{
        source: "/",
        headers: [{
          key: "Content-Security-Policy-Report-Only",
          value: buildCsp({ ...cspOptions, homeClassPreview: true }),
        }],
      }] : []),
    ];
  },
};

export default nextConfig;
