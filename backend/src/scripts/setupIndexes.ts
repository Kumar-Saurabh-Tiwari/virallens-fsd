import { resolve } from "node:path";
import dotenv from "dotenv";
import mongoose from "mongoose";
import type { SearchIndexDescription } from "mongodb";
import { logger } from "../logger.js";

dotenv.config({ path: resolve(process.cwd(), "../.env") });
dotenv.config({ path: resolve(process.cwd(), ".env"), override: false });

type NamedSearchIndexDescription = SearchIndexDescription & { name: string };
const embeddingDimensions = getEmbeddingDimensions();

const indexDefinitions: ReadonlyArray<NamedSearchIndexDescription> = [
  {
    name: "chunk_vector_index",
    type: "vectorSearch",
    definition: {
      fields: [
        { type: "vector", path: "embedding", numDimensions: embeddingDimensions, similarity: "cosine" },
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
          sectionHeading: { type: "string" },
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
  const existingIndexes = new Map(
    currentIndexes.map((index) => [index.name, index] as const),
  );

  for (const index of indexDefinitions) {
    const existing = existingIndexes.get(index.name);
    if (existing !== undefined) {
      if (
        index.name === "chunk_vector_index" &&
        getVectorDimensions(existing) !== embeddingDimensions
      ) {
        await collection.updateSearchIndex(index.name, index.definition);
        logger.info(
          { index: index.name, dimensions: embeddingDimensions },
          "Updated Atlas vector index dimensions",
        );
        continue;
      }
      if (
        index.name === "chunk_text_index" &&
        !hasSectionHeadingMapping(existing)
      ) {
        await collection.updateSearchIndex(index.name, index.definition);
        logger.info({ index: index.name }, "Updated Atlas Search index mapping");
        continue;
      }
      logger.info({ index: index.name }, "Atlas Search index already exists");
      continue;
    }

    await collection.createSearchIndex(index);
    logger.info({ index: index.name }, "Created Atlas Search index");
  }
}

function getEmbeddingDimensions(): number {
  const configured = Number(process.env.EMBEDDING_DIMENSIONS ?? "768");
  if (!Number.isInteger(configured) || configured <= 0) {
    throw new Error("EMBEDDING_DIMENSIONS must be a positive integer.");
  }
  return configured;
}

function getVectorDimensions(index: unknown): number | undefined {
  const definition = getProperty(index, "latestDefinition") ?? getProperty(index, "definition");
  if (!isRecord(definition) || !Array.isArray(definition.fields)) {
    return undefined;
  }
  const vectorField = definition.fields.find(
    (field) => isRecord(field) && field.path === "embedding" && field.type === "vector",
  );
  const dimensions = getProperty(vectorField, "numDimensions");
  return typeof dimensions === "number" ? dimensions : undefined;
}

function hasSectionHeadingMapping(index: unknown): boolean {
  const definition = getProperty(index, "latestDefinition") ?? getProperty(index, "definition");
  if (!isRecord(definition) || !isRecord(definition.mappings) || !isRecord(definition.mappings.fields)) {
    return false;
  }
  return "sectionHeading" in definition.mappings.fields;
}

function getProperty(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

setupIndexes()
  .catch((error: unknown) => {
    logger.fatal({ err: error }, "Atlas Search index setup failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
