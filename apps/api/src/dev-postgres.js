import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Dev convenience: when no DATABASE_URL is configured, boot a real PostgreSQL
 * server from npm-downloaded binaries (embedded-postgres). Data persists in
 * apps/api/data/pg. In production, set DATABASE_URL to managed Postgres and
 * this module does nothing.
 */
export async function ensureDatabase() {
  if (process.env.DATABASE_URL) return null;

  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const port = Number(process.env.DEV_PG_PORT ?? 5502);
  const databaseDir = path.join(API_ROOT, "data", "pg");

  const epg = new EmbeddedPostgres({
    databaseDir,
    user: "postgres",
    password: "onecollab-dev",
    port,
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
  });

  if (!existsSync(path.join(databaseDir, "PG_VERSION"))) {
    await epg.initialise();
  }
  await epg.start();
  try {
    await epg.createDatabase("onecollab");
  } catch {
    // already exists
  }

  process.env.DATABASE_URL = `postgresql://postgres:onecollab-dev@localhost:${port}/onecollab`;
  console.log(`Embedded Postgres running on port ${port} (data: apps/api/data/pg)`);

  const stop = async () => {
    try {
      await epg.stop();
    } catch {
      // best effort
    }
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  return epg;
}
