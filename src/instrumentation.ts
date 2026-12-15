import type { Instrumentation } from "next";

// Next 16 instrumentation convention (see
// node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md).
// Sentry init is DSN-guarded inside the config files.

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context,
) => {
  const { captureServerError } = await import("./lib/sentry-capture");
  await captureServerError(err, { request, context });
};
