import { resolve } from "node:path";
import cookieParser from "cookie-parser";
import cors from "cors";
import dotenv from "dotenv";
import express, { type Request, type Response } from "express";
import mongoose from "mongoose";
import { logger } from "./logger.js";
import authRouter, { validateJwtSecret } from "./routes/auth.js";

dotenv.config({ path: resolve(process.cwd(), "../.env") });
dotenv.config({ path: resolve(process.cwd(), ".env"), override: false });

const app = express();
const port = Number(process.env.PORT ?? 4000);
const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:3000";

app.use(cors({ origin: frontendUrl, credentials: true }));
app.use(cookieParser());
app.use(express.json());
app.use("/api/auth", authRouter);

app.get("/health", async (_request: Request, response: Response) => {
  if (mongoose.connection.readyState !== 1 || mongoose.connection.db === undefined) {
    response.status(503).json({ status: "unhealthy", database: "disconnected" });
    return;
  }

  try {
    await mongoose.connection.db.command({ ping: 1 });
    response.status(200).json({ status: "ok", database: "connected" });
  } catch (error: unknown) {
    logger.error({ err: error }, "MongoDB health check failed");
    response.status(503).json({ status: "unhealthy", database: "unavailable" });
  }
});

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
