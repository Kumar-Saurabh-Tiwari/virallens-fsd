# DocuLens

DocuLens is a TypeScript monorepo with a Next.js frontend and an Express/Mongoose API.

## Local development

1. Copy `.env.example` to `.env`. `MONGODB_URI` uses local MongoDB at `mongodb://localhost:27017/doculens?directConnection=true`; `DOCKER_MONGODB_URI` uses `host.docker.internal` so Docker containers can reach that same host database. Set `JWT_SECRET` and any AI provider keys separately.
2. Install dependencies with `npm install`.
3. Start both applications with `npm run dev`.

The frontend runs on `http://localhost:3000`; the API and MongoDB-backed health check run on `http://localhost:4000/health`.

## Authentication and models

The API exposes `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, and `GET /api/auth/me`. Successful registration and login set an HTTP-only JWT cookie; protected routes can use the exported `requireAuth` middleware to access the verified MongoDB `req.userId`.

Mongoose models for users, document groups, documents, chunks, chat sessions, and messages live under `backend/src/models`.

Document uploads run asynchronously after their transactional version record is created. Set `GROQ_API_KEY` (or `LLM_API_KEY`) for Groq/OpenAI-compatible chat completions and `EMBEDDING_API_KEY` for embeddings. Groq defaults to `llama-3.3-70b-versatile`; embeddings must be 1536-dimensional to match the Atlas vector index.

Uploads use multipart field `file` and an optional `groupId`. The document API also exposes `GET /api/documents/:id/status`, `GET /api/documents/:id/file`, `DELETE /api/documents/:id`, and `DELETE /api/documents/groups/:groupId`; each requires the authenticated cookie.

Chat uses `POST /api/chat/sessions/:sessionId/messages` with a `message` and optional `documentIds`. The authenticated endpoint streams `retrieval`, `token`, and `done` SSE events. Hybrid retrieval uses the Atlas vector and text indexes, verifies candidate document versions against the primary collection, fuses ranks, and abstains when evidence scores are weak.

## Docker Compose

With `.env` configured, build and start the stack with:

```sh
docker compose up --build
```

MongoDB Atlas is the database; the compose stack does not start a local MongoDB server.

## Atlas Search indexes

Run the idempotent index setup script after configuring `.env`:

```sh
npm run setup:indexes --workspace @doculens/backend
```

It creates the `chunk_vector_index` and `chunk_text_index` indexes on the `documentchunks` collection when they are missing.
