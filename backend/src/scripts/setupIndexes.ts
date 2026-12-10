import { resolve } from "node:path";
import dotenv from "dotenv";
import mongoose from "mongoose";
import type { SearchIndexDescription } from "mongodb";
import { logger } from "../logger.js";

dotenv.config({ path: resolve(process.cwd(), "../.env") });
dotenv.config({ path: resolve(process.cwd(), ".env"), override: false });

type NamedSearchIndexDescription = SearchIndexDescription & { name: string };

const indexDefinitions: ReadonlyArray<NamedSearchIndexDescription> = [
  {
    name: "chunk_vector_index",
    type: "vectorSearch",
    definition: {
      fields: [
        { type: "vector", path: "embedding", numDimensions: 1536, similarity: "cosine" },
        { type: "filter", path: "userId" },
        { type: "filter", path: "documentId" },
        { type: "filter", path: "isActiveVersion" },
      ],
    },
  },
  {
    name: "chunk_text_index",
    type: "search",
    definition: {
      mappings: {
        dynamic: false,
        fields: {
          content: { type: "string" },
          userId: { type: "objectId" },
          documentId: { type: "objectId" },
          isActiveVersion: { type: "boolean" },
        },
      },
    },
  },
];

async function setupIndexes(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI;
  if (mongoUri === undefined || mongoUri.length === 0) {
    throw new Error("MONGODB_URI must be set in the root .env file or environment.");
  }

  await mongoose.connect(mongoUri);
  const database = mongoose.connection.db;
  if (database === undefined) {
    throw new Error("MongoDB connected without an initialized database handle.");
  }

  const collection = database.collection("documentchunks");
  const currentIndexes = await collection.listSearchIndexes().toArray();
  const existingNames = new Set(
    currentIndexes.flatMap((index) => (index.name === undefined ? [] : [index.name])),
  );

  for (const index of indexDefinitions) {
    if (existingNames.has(index.name)) {
      logger.info({ index: index.name }, "Atlas Search index already exists");
      continue;
    }

    await collection.createSearchIndex(index);
    logger.info({ index: index.name }, "Created Atlas Search index");
  }
}

setupIndexes()
  .catch((error: unknown) => {
    logger.fatal({ err: error }, "Atlas Search index setup failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
