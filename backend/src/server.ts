import { resolve } from "node:path";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { logger } from "./logger.js";
import { validateJwtSecret } from "./routes/auth.js";
import app from "./app.js";

dotenv.config({ path: resolve(process.cwd(), "../.env") });
dotenv.config({ path: resolve(process.cwd(), ".env"), override: false });

const port = Number(process.env.PORT ?? 4000);

async function start(): Promise<void> {
  validateJwtSecret();
  const mongoUri = process.env.MONGODB_URI;
  if (mongoUri === undefined || mongoUri.length === 0) {
    throw new Error("MONGODB_URI must be set in the root .env file or environment.");
  }

  await mongoose.connect(mongoUri);
  app.listen(port, "0.0.0.0", () => {
    logger.info({ port }, "DocuLens API listening");
  });
}

start().catch((error: unknown) => {
  logger.fatal({ err: error }, "Backend startup failed");
  process.exitCode = 1;
});
