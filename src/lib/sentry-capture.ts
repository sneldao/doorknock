// Sentry capture helper (BuildBreak partner) — no-op unless a DSN is
// configured, so DSN-less deploys (local dev, tests) behave identically.
// The SDK is imported lazily: hosts without Sentry never load it.

export function sentryEnabled(): boolean {
  return !!(process.env.SENTRY_DSN?.trim() || process.env.NEXT_PUBLIC_SENTRY_DSN?.trim());
}

export async function captureServerError(
  err: unknown,
  context?: Record<string, unknown>,
): Promise<void> {
  if (!sentryEnabled()) return;
  try {
    const Sentry = await import("@sentry/nextjs");
    Sentry.captureException(err, context ? { extra: context } : undefined);
  } catch {
    // Reporting must never break the request path.
  }
}
