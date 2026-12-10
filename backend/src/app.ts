import { resolve } from "node:path";
import cookieParser from "cookie-parser";
import cors from "cors";
import dotenv from "dotenv";
import express, { type Request, type Response } from "express";
import mongoose from "mongoose";
import { logger } from "./logger.js";
import authRouter from "./routes/auth.js";
import chatRouter from "./routes/chat.js";
import documentsRouter from "./routes/documents.js";

dotenv.config({ path: resolve(process.cwd(), "../.env") });
dotenv.config({ path: resolve(process.cwd(), ".env"), override: false });

const app = express();
const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:3000";

app.use(cors({ origin: frontendUrl, credentials: true }));
app.use(cookieParser());
app.use(express.json());
app.use("/api/auth", authRouter);
app.use("/api/documents", documentsRouter);
app.use("/api/chat", chatRouter);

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

export default app;
