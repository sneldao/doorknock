import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Model calls go through the Bifrost gateway (OpenAI-compatible), so no
  // server-external packages are needed; everything else is plain fetch.
  devIndicators: false,
};

// Sentry source-map upload only when a DSN is configured — DSN-less
// deploys (local dev, CI) build exactly as before.
const sentryEnabled =
  !!process.env.SENTRY_DSN?.trim() || !!process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

export default sentryEnabled
  ? withSentryConfig(nextConfig, { silent: true })
  : nextConfig;
