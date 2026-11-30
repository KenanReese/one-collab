import { createApp } from "./app.js";
import { ensureDatabase } from "./dev-postgres.js";
import { initSchema } from "./db.js";

const PORT = Number(process.env.PORT ?? 4000);

// Fail fast if production is misconfigured — never run real users on dev defaults.
if (process.env.NODE_ENV === "production") {
  for (const key of ["JWT_SECRET", "DATABASE_URL"]) {
    if (!process.env[key]) {
      console.error(`FATAL: ${key} must be set in production.`);
      process.exit(1);
    }
  }
}

await ensureDatabase();
await initSchema();

createApp().listen(PORT, "0.0.0.0", () => {
  console.log(`One Collab API listening on http://0.0.0.0:${PORT}`);
});
