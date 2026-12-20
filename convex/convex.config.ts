import { defineApp } from "convex/server";
import { v } from "convex/values";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import photon from "@photon-ai/convex/convex.config.js";

const app = defineApp({
  env: {
    DOORKNOCK_RUN_KEY: v.string(),
    DOORKNOCK_APP_ORIGIN: v.optional(v.string()),
    PHOTON_PROJECT_ID: v.optional(v.string()),
    PHOTON_API_KEY: v.optional(v.string()),
    PHOTON_WEBHOOK_SECRET: v.optional(v.string()),
    PHOTON_BASE_URL: v.optional(v.string()),
    PHOTON_ALLOWED_SPACES: v.optional(v.string()),
  },
});
app.use(rateLimiter);
app.use(photon);

export default app;
