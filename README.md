# DocuLens

DocuLens is a TypeScript monorepo with a Next.js frontend and an Express/Mongoose API.

## Local development

1. Copy `.env.example` to `.env`. `MONGODB_URI` uses local MongoDB at `mongodb://localhost:27017/doculens?directConnection=true`; `DOCKER_MONGODB_URI` uses `host.docker.internal` so Docker containers can reach that same host database. Set `JWT_SECRET` and `GROQ_API_KEY` (or `LLM_API_KEY`) for chat and document summaries.
2. Install dependencies with `npm install`.
3. Start both applications with `npm run dev`.

The frontend runs on `http://localhost:3000`; the API and MongoDB-backed health check run on `http://localhost:4000/health`.
The local MongoDB instance must run as a single-node replica set because document uploads use transactions. Add this to the MongoDB server config, then restart the MongoDB service:

```yaml
replication:
  replSetName: rs0
```

Run `npm run setup:replica-set --workspace @doculens/backend` once to initialize the replica set. This keeps the existing database files and data.

## Authentication and models

The API exposes `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, and `GET /api/auth/me`. Successful registration and login set an HTTP-only JWT cookie; protected routes can use the exported `requireAuth` middleware to access the verified MongoDB `req.userId`.

The landing page's “Start with your documents” link opens the workspace, where users can register or sign in, upload a document, and follow its processing status.

Mongoose models for users, document groups, documents, chunks, chat sessions, and messages live under `backend/src/models`.

Document uploads run asynchronously after their transactional version record is created. Groq (default model `llama-3.3-70b-versatile`) handles chat and document summaries. Embeddings use the local Ollama `nomic-embed-text` model by default, so no embedding API key is needed. Docker Compose starts Ollama and downloads the model automatically on first startup; the first startup takes longer while the model is downloaded. Ollama is available on host `localhost:11434` for both Docker and native development. The model produces 768-dimensional vectors, and the Atlas vector index setup uses the configured `EMBEDDING_DIMENSIONS`. If documents were previously embedded with a different model or dimension, re-upload them after updating the Atlas index so their stored vectors are regenerated.

Uploads use multipart field `file` and an optional `groupId`. The document API also exposes `GET /api/documents` to list the signed-in user's active documents, `GET /api/documents/:id/status`, `GET /api/documents/:id/file`, `DELETE /api/documents/:id`, and `DELETE /api/documents/groups/:groupId`; each requires the authenticated cookie.

Chat uses `POST /api/chat/sessions/:sessionId/messages` with a `message` and optional `documentIds`. The authenticated endpoint streams `retrieval`, `token`, and `done` SSE events. Hybrid retrieval uses the Atlas vector and text indexes, verifies candidate document versions against the primary collection, fuses ranks, and abstains when evidence scores are weak.

## Docker Compose

With `.env` configured, build and start the stack with:

```sh
docker compose up --build
```

The compose stack starts Ollama for local embeddings but does not start MongoDB. Configure MongoDB separately; Docker reaches a host-local MongoDB through `DOCKER_MONGODB_URI`. Uploaded files persist in the `backend_storage` Docker volume across container rebuilds; avoid `docker compose down -v` if you want to keep them.

## Atlas Search indexes

Run the idempotent index setup script after configuring `.env`:

```sh
npm run setup:indexes --workspace @doculens/backend
```

It creates the `chunk_vector_index` and `chunk_text_index` indexes on the `documentchunks` collection when they are missing.
