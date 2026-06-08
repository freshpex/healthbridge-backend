import { env } from "./config/env.js";
import { connectDatabase } from "./database/connection.js";
import { createApp } from "./app.module.js";

await connectDatabase();

const app = createApp();
app.listen(env.port, () => {
  console.log(`HealthBridge API listening on http://localhost:${env.port}`);
});
