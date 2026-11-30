import { createApp } from "./app.js";
import { load } from "./store.js";

const PORT = Number(process.env.PORT ?? 4000);

load();
createApp().listen(PORT, "0.0.0.0", () => {
  console.log(`One Collab API listening on http://0.0.0.0:${PORT}`);
});
