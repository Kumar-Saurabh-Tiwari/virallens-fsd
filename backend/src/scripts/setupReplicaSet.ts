import { resolve } from "node:path";
import dotenv from "dotenv";
import { MongoClient } from "mongodb";
import { logger } from "../logger.js";

dotenv.config({ path: resolve(process.cwd(), "../.env") });
dotenv.config({ path: resolve(process.cwd(), ".env"), override: false });

const replicaSetName = "rs0";

async function setupReplicaSet(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI;
  if (mongoUri === undefined || mongoUri.length === 0) {
    throw new Error("MONGODB_URI must be set in the root .env file or environment.");
  }

  const parsedUri = new URL(mongoUri);
  if (!["localhost", "127.0.0.1", "::1"].includes(parsedUri.hostname)) {
    throw new Error("Replica set initialization is restricted to a localhost MongoDB URI.");
  }
  const host = parsedUri.hostname === "localhost" ? "127.0.0.1" : parsedUri.hostname;
  const memberHost = `${host}:${parsedUri.port || "27017"}`;
  const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 10_000 });

  try {
    await client.connect();
    const admin = client.db("admin");
    try {
      await admin.command({
        replSetInitiate: {
          _id: replicaSetName,
          members: [{ _id: 0, host: memberHost }],
        },
      });
      logger.info({ replicaSet: replicaSetName, member: memberHost }, "Initialized local MongoDB replica set");
    } catch (error: unknown) {
      if (!isAlreadyInitialized(error)) {
        throw error;
      }
      logger.info({ replicaSet: replicaSetName }, "Local MongoDB replica set is already initialized");
    }

    for (let attempt = 0; attempt < 60; attempt += 1) {
      const hello = await admin.command({ hello: 1 });
      if (hello.setName !== replicaSetName) {
        throw new Error(`MongoDB reported an unexpected replica set name: ${String(hello.setName)}.`);
      }
      if (hello.isWritablePrimary === true) {
        logger.info({ replicaSet: replicaSetName }, "Local MongoDB replica set is ready");
        return;
      }
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 500));
    }
    throw new Error("Local MongoDB replica set did not elect a primary within 30 seconds.");
  } finally {
    await client.close();
  }
}

function isAlreadyInitialized(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 23;
}

setupReplicaSet().catch((error: unknown) => {
  logger.fatal({ err: error }, "Local MongoDB replica set setup failed");
  process.exitCode = 1;
});
