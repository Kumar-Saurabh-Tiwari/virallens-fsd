import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  generateDocumentBrief,
  generateEmbeddings,
  generateVersionDeltaSummary,
  hasConfiguredEmbeddingProvider,
} from "./ai.js";

const originalFetch = globalThis.fetch;
const environmentKeys = [
  "EMBEDDING_PROVIDER",
  "EMBEDDING_API_KEY",
  "EMBEDDING_API_BASE_URL",
  "EMBEDDING_MODEL",
  "EMBEDDING_DIMENSIONS",
  "GROQ_API_KEY",
  "LLM_API_KEY",
  "GROQ_API_BASE_URL",
  "LLM_API_BASE_URL",
  "GROQ_MODEL",
  "LLM_MODEL",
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

test("generates one structured brief from bounded text and extracted table headers", async () => {
  process.env.GROQ_API_KEY = "test-key";
  process.env.LLM_API_BASE_URL = "https://llm.example/v1";
  process.env.LLM_MODEL = "test-model";
  let requestCount = 0;
  globalThis.fetch = async (input, init) => {
    requestCount += 1;
    assert.equal(String(input), "https://llm.example/v1/chat/completions");
    const body = JSON.parse(String(init?.body)) as {
      model: string;
      response_format: { type: string };
      messages: Array<{ role: string; content: string }>;
    };
    assert.equal(body.model, "test-model");
    assert.deepEqual(body.response_format, { type: "json_object" });
    const userMessage = body.messages.find((message) => message.role === "user")?.content ?? "";
    const textContext = /<document_text>\n([\s\S]*?)\n<\/document_text>/.exec(userMessage)?.[1];
    assert.equal(textContext?.length, 6000);
    assert.match(userMessage, /\| Service \| Deadline \|/);
    return Response.json({
      choices: [{
        message: {
          content: JSON.stringify({
            tldr: "The agreement defines service scope. It establishes payment and delivery terms.",
            documentType: "Service Contract",
            keyMetrics: [{ label: "Initial term", value: "12 months" }],
            keyEntities: ["Northwind Services"],
            suggestedQuestions: [
              "When is payment due?",
              "What service levels apply?",
              "How can either party terminate the agreement?",
            ],
          }),
        },
      }],
    });
  };

  const brief = await generateDocumentBrief("x".repeat(7000), ["| Service | Deadline |"]);

  assert.equal(requestCount, 1);
  assert.equal(brief.tldr, "The agreement defines service scope. It establishes payment and delivery terms.");
  assert.equal(brief.documentType, "Service Contract");
  assert.equal(brief.keyMetrics[0]?.value, "12 months");
  assert.equal(brief.suggestedQuestions.length, 3);
});

test("generates a JSON-mode summary for version changes", async () => {
  process.env.GROQ_API_KEY = "test-key";
  process.env.LLM_API_BASE_URL = "https://llm.example/v1";
  process.env.LLM_MODEL = "test-model";
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as {
      response_format: { type: string };
      messages: Array<{ role: string; content: string }>;
    };
    assert.deepEqual(body.response_format, { type: "json_object" });
    assert.match(
      body.messages.find((message) => message.role === "user")?.content ?? "",
      /Payment is due within 30 days/,
    );
    return Response.json({
      choices: [{
        message: {
          content: JSON.stringify({
            changeSummary:
              "The updated version extends the payment deadline to 30 days. It also adds a new renewal clause.",
          }),
        },
      }],
    });
  };

  const summary = await generateVersionDeltaSummary(
    JSON.stringify({ addedSections: ["Payment is due within 30 days"], removedSections: [] }),
  );

  assert.equal(
    summary,
    "The updated version extends the payment deadline to 30 days. It also adds a new renewal clause.",
  );
});
