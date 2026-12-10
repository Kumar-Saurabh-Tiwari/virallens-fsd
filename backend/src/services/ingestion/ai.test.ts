import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  generateEmbeddings,
  hasConfiguredEmbeddingProvider,
} from "./ai.js";

const originalFetch = globalThis.fetch;
const environmentKeys = [
  "EMBEDDING_PROVIDER",
  "EMBEDDING_API_KEY",
  "EMBEDDING_API_BASE_URL",
  "EMBEDDING_MODEL",
  "EMBEDDING_DIMENSIONS",
] as const;
const originalEnvironment = new Map(
  environmentKeys.map((key) => [key, process.env[key]] as const),
);

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of environmentKeys) {
    const value = originalEnvironment.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

test("uses local Ollama embeddings without an API key", async () => {
  process.env.EMBEDDING_PROVIDER = "ollama";
  delete process.env.EMBEDDING_API_KEY;
  delete process.env.EMBEDDING_API_BASE_URL;
  delete process.env.EMBEDDING_MODEL;
  delete process.env.EMBEDDING_DIMENSIONS;

  assert.equal(hasConfiguredEmbeddingProvider(), true);
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "http://localhost:11434/v1/embeddings");
    assert.equal(new Headers(init?.headers).get("authorization"), null);
    assert.deepEqual(JSON.parse(String(init?.body)), {
      model: "nomic-embed-text",
      input: ["local embedding"],
    });
    return Response.json({
      data: [{ index: 0, embedding: Array.from({ length: 768 }, () => 0.1) }],
    });
  };

  const embeddings = await generateEmbeddings(["local embedding"]);
  assert.equal(embeddings.length, 1);
  assert.equal(embeddings[0]?.length, 768);
});

test("requires an API key for OpenAI-compatible embedding providers", async () => {
  process.env.EMBEDDING_PROVIDER = "openai-compatible";
  delete process.env.EMBEDDING_API_KEY;
  assert.equal(hasConfiguredEmbeddingProvider(), false);
  await assert.rejects(
    generateEmbeddings(["secured provider"]),
    /EMBEDDING_API_KEY is required/,
  );
});
