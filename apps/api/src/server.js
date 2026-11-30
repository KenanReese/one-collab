import { createApp } from "./app.js";
import { ensureDatabase } from "./dev-postgres.js";
import { initSchema } from "./db.js";

const PORT = Number(process.env.PORT ?? 4000);

await ensureDatabase();
await initSchema();

createApp().listen(PORT, "0.0.0.0", () => {
  console.log(`One Collab API listening on http://0.0.0.0:${PORT}`);
});
