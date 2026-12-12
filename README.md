<div align="center">

# DocuLens

### Your documents. Clear answers. Sources intact.

An AI-assisted document workspace with secure accounts, asynchronous ingestion, local embeddings, and a source-grounded chat API.

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript)
![Express](https://img.shields.io/badge/Express-5-222222?logo=express)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb)

</div>

---

**Guide:** [Features](#features) · [Sample demo](#sample-demo) · [Architecture](#architecture) · [How it works](#how-it-works) · [Docker setup](#quick-start-docker-compose) · [Local development](#local-development) · [Decisions and trade-offs](#decisions-and-trade-offs) · [What is not built](#what-is-not-built) · [Biggest risks](#biggest-risks) · [Configuration](#configuration-reference) · [API](#api-overview) · [Troubleshooting](#troubleshooting)

## What is DocuLens?

DocuLens turns uploaded documents into searchable, summarized content. The landing page includes an interactive RAG walkthrough; the workspace adds animated ingestion progress, document summaries, filters, and a responsive vault. The backend also provides a streaming, document-grounded chat API with citation metadata.

## Sample demo

Watch the sample project walkthrough:

[![Play DocuLens demo](https://img.shields.io/badge/▶-Play_Demo-0F172A?style=for-the-badge)](./demo-walkthrough.mp4)

The sample recording is included in the repository at [demo-walkthrough.mp4](./demo-walkthrough.mp4). It demonstrates the primary DocuLens experience and is a sample walkthrough, not an automated test or the live application.

## Screenshots

### Landing page

![DocuLens landing page](./assets/landing.png)

### Workspace

![DocuLens workspace](./assets/workspace.png)

## Features

### Document workspace

- Register, sign in, and sign out with an HTTP-only authentication cookie.
- Upload PDF, DOCX, TXT, and Markdown files up to **25 MB**.
- Follow processing states from upload through parsing, chunking, embedding, and summary generation.
- Watch the active scan visualize table extraction, semantic chunking, vector indexing, and brief generation.
- Browse a collapsible, resizable document vault with search, quick filters, and a mobile drawer.
- Select ready documents to scope live, source-grounded chat; no selection searches all active versions.
- Browse the signed-in user's active documents after a page refresh.
- Read a structured brief with a two-sentence TL;DR, document type, up to six key metrics, up to five entities, and three suggested questions; send any prompt directly to chat.
- Open a lazy-loaded document viewer with extracted text and tables, citation-targeted section highlighting, original-file mode, and a version timeline.
- Compare the active document with its immediately preceding version in a color-coded added/removed diff.
- Use the `Cmd+K` / `Ctrl+K` command palette to find documents, open version diffs, start a new chat, or toggle the live RAG pipeline inspector.
- Ask conversational follow-ups that use recent chat history, active document briefs, and cited sections from the previous answer; the RAG inspector shows the detected intent and rewritten retrieval query.
- Copy assistant answers with formatted source footnotes using **Copy with citations**.
- Show only sources cited by the final answer as clickable inline and source-list badges; hover to preview the source excerpt and click to jump to the exact section.
- Open or download the original uploaded file.
- Keep document versions grouped by normalized filename; replacing a document creates a newer version.
- Compare a ready version with its immediate predecessor, including added/removed text and table rows; cache the generated change summary on the active version.
- Delete a document or an entire document group through the authenticated API.

### Ingestion and AI

- Extract text from PDFs with page numbers and detect tabular content; parse DOCX tables and headings; process plain text and Markdown.
- Split extracted content into searchable chunks while preserving page and table context.
- Generate the structured brief with one JSON-mode LLM request using the first 6,000 source characters plus extracted table headers.
- Generate 768-dimensional embeddings locally with Ollama and `nomic-embed-text` by default—no embedding API key is needed for this option.
- Generate summaries and suggested questions using a configurable OpenAI-compatible chat-completions API. Groq is the configured default provider.
- Record basic prompt-injection indicators during ingestion and treat document text as untrusted input when prompting the language model.

### Grounded chat API

- Retrieve candidates using MongoDB Vector Search and Atlas Search text queries.
- Combine vector and text rankings, verify results against the user's active document versions, and abstain when evidence is weak.
- Stream retrieval metadata, answer tokens, and completion data as Server-Sent Events (SSE).
- Return source citations containing document name, version, page number, and source text.

### Landing page

- Explore an interactive, illustrative RAG sequence with query typing, source search, a streamed answer, and a highlighted citation.
- The walkthrough is a frontend demonstration; it does not send a request to the chat API.

### Security and persistence

- Hash account passwords and scope protected document/chat operations to the authenticated user.
- Validate uploads and keep stored file paths within the document storage root.
- Persist Docker uploads in the `backend_storage` named volume and Ollama models in `ollama_data`.

## Architecture

```mermaid
flowchart LR
    Browser[Browser] --> Web[Next.js workspace]
    Web --> API[Express API]
    API --> DB[(MongoDB)]
    API --> Files[(backend_storage volume)]
    API --> Embed[Ollama embeddings]
    API --> LLM[Groq or compatible LLM]
    API --> Search[MongoDB Vector Search and Atlas Search]
```

## How it works

1. A user registers or signs in. The API stores a hashed password and uses an HTTP-only cookie for subsequent authenticated requests.
2. The user uploads PDF, DOCX, TXT, or Markdown content. The backend validates the request and stores the original file in persistent storage.
3. Ingestion extracts text and table data, creates section-aware chunks, calculates embeddings, and generates a short structured document brief.
4. The document status moves through the ingestion pipeline and becomes selectable in chat when its processing is ready.
5. A chat question is scoped by document selection, conversation history, and the active document versions owned by the user.
6. The backend rewrites or interprets the query, retrieves candidate chunks through vector/text search or the local keyword fallback, deduplicates and ranks the evidence, and streams the answer with citations.
7. Citations retain document, version, page, section, and source-text metadata, allowing the UI to highlight the matching extracted section or open the original file.

Ingestion is asynchronous from the API's perspective, while processing runs in the backend process rather than a separate durable queue or worker fleet.

## Requirements

- **Node.js 24 and npm** for local development and the included setup scripts.
- **MongoDB configured as a single-node replica set** for transactional document uploads.
- **Docker Desktop with Compose** for the containerized setup.
- [**Ollama**](https://ollama.com/download) for local development embeddings. Docker Compose starts Ollama and pulls `nomic-embed-text` automatically.
- A **Groq API key** (or another compatible LLM key) for summaries, suggested questions, and chat responses.
- **MongoDB Atlas with Vector Search and Search indexes** for full semantic chat retrieval. A regular local MongoDB replica set still supports uploads; chat automatically falls back to tenant-scoped keyword retrieval when Atlas Search is unavailable. The local fallback is less semantic and may abstain when it finds no matching terms. See [MongoDB Vector Search](https://www.mongodb.com/docs/atlas/atlas-vector-search/vector-search-overview/).

## Quick start: Docker Compose

**Requirements before starting:**

- Docker must be installed and running on your system.
- MongoDB must be installed locally and the MongoDB service must be running.
- MongoDB must be configured as a single-node replica set and reachable from the Docker containers.

Docker Compose starts the frontend, backend, and Ollama, but it **does not start MongoDB**. MongoDB must be available locally before starting the project.

### 1. Configure environment variables

From the repository root, copy the example file:

```powershell
Copy-Item .env.example .env
```

Set at least:

- `JWT_SECRET` to a random secret of at least 32 bytes. Generate one with:
  ```powershell
  node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))"
  ```
- `GROQ_API_KEY` (or `LLM_API_KEY`) to a key from your LLM provider. Create a Groq key in the [Groq Console](https://console.groq.com/keys).
- `GROQ_MODEL` and `LLM_MODEL` to a model available to that key. The `LLM_*` values take precedence when both are set.
- `MONGODB_URI` for host-side scripts, normally `mongodb://localhost:27017/doculens?directConnection=true`.
- `DOCKER_MONGODB_URI` for the backend container, normally `mongodb://host.docker.internal:27017/doculens?directConnection=true`.

Keep `.env` private and do not commit API keys. Provider availability, rate limits, and pricing depend on your account and the provider's current terms.

### 2. Configure MongoDB transactions

The local MongoDB server must run as a single-node replica set. See the [MongoDB replica-set guide](https://www.mongodb.com/docs/manual/tutorial/deploy-replica-set/) and add this to the server configuration, preserving any existing settings:

```yaml
replication:
  replSetName: rs0
```

Restart the MongoDB service. Then, from the repository root, install packages and initialize the replica set once:

```powershell
npm install
npm run setup:replica-set --workspace @doculens/backend
```

The setup script only initializes MongoDB when `MONGODB_URI` points to localhost and does not erase existing database files.

### 3. Build and start

To build the Docker images and start the project, run this command from the repository root:

```powershell
docker compose up --build -d
```

On first startup, Ollama downloads the embedding model; this can take a while. Check service status and backend health:

```powershell
docker compose ps
Invoke-WebRequest http://localhost:4000/health
```

Open the app:

- **Frontend:** [http://localhost:3000](http://localhost:3000)
- **Workspace:** [http://localhost:3000/workspace](http://localhost:3000/workspace)
- **Backend health:** [http://localhost:4000/health](http://localhost:4000/health)
- **Ollama (host):** `http://localhost:11434`

Use `docker compose logs -f backend frontend` to follow application logs. `docker compose down` stops the services while retaining named volumes. **Do not use `docker compose down -v` unless you intend to delete uploaded files and downloaded Ollama models.**

## Local development

1. Complete [environment setup](#1-configure-environment-variables) and [MongoDB replica-set setup](#2-configure-mongodb-transactions).
2. Install dependencies:
   ```powershell
   npm install
   ```
3. Install and start Ollama on the host, then pull the embedding model:
   ```powershell
   ollama pull nomic-embed-text
   ```
4. Start both applications:
   ```powershell
   npm run dev
   ```

The frontend runs on port `3000`; the API runs on port `4000`. For native development, the default embedding URL is `http://localhost:11434/v1`. MongoDB and the configured LLM provider must also be reachable.

## Configuration reference

The root `.env.example` documents the complete environment. Important settings:

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB connection used by local development and setup scripts. |
| `DOCKER_MONGODB_URI` | MongoDB connection used by the backend container; use `host.docker.internal` for host MongoDB. |
| `JWT_SECRET` | Required signing secret; must be at least 32 bytes. |
| `GROQ_API_KEY` / `LLM_API_KEY` | LLM credential for summaries, suggested questions, and chat. `GROQ_API_KEY` is checked first. |
| `LLM_API_BASE_URL` / `GROQ_API_BASE_URL` | OpenAI-compatible chat-completions base URL. |
| `LLM_MODEL` / `GROQ_MODEL` | Model name; `LLM_MODEL` takes precedence. |
| `EMBEDDING_PROVIDER` | `ollama` (default) or `openai-compatible`. |
| `EMBEDDING_API_BASE_URL` | Embedding API base URL; defaults to local Ollama for native development. |
| `EMBEDDING_MODEL` | Embedding model; defaults to `nomic-embed-text` with Ollama. |
| `EMBEDDING_DIMENSIONS` | Vector size; defaults to `768` for Ollama. Must match the configured vector index. |
| `EMBEDDING_API_KEY` | Required only when `EMBEDDING_PROVIDER=openai-compatible`. |
| `FRONTEND_URL` | Allowed frontend origin; defaults to `http://localhost:3000`. |

Compose uses the `DOCKER_EMBEDDING_*` settings to connect the backend to the Ollama service by its Compose hostname.

## API overview

Protected endpoints require the authenticated HTTP-only cookie.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an account and sign in. |
| `POST` | `/api/auth/login` | Sign in. |
| `POST` | `/api/auth/logout` | Sign out. |
| `GET` | `/api/auth/me` | Return the current account. |
| `GET` | `/api/documents` | List active documents with grouped version data, brief, security flags, and aggregated table/chunk counts. |
| `POST` | `/api/documents/upload` | Upload a document as multipart field `file`; optional `groupId`. |
| `GET` | `/api/documents/groups/:groupId/compare` | Compare the ready active version to its immediate predecessor; the 2–3 sentence change summary is cached. |
| `GET` | `/api/documents/:id/sections` | Read extracted section and table content for a user-owned document version, without embeddings. |
| `GET` | `/api/documents/:id/status` | Read ingestion status. |
| `GET` | `/api/documents/:id/file` | Stream the original file. |
| `DELETE` | `/api/documents/:id` | Delete a document. |
| `DELETE` | `/api/documents/groups/:groupId` | Delete a document group. |
| `POST` | `/api/chat/sessions` | Create an authenticated chat session. |
| `POST` | `/api/chat/sessions/:sessionId/messages` | Send a message and receive an SSE response; optional `documentIds`. |
| `GET` | `/health` | Check API and MongoDB connectivity. |

Chat SSE events include `retrieval` (citations and a trace with detected intent, rewritten query, carried-forward section count, and analyzed section count), `token`, `done`, and `error`. The assistant uses recent conversation history and active document briefs to resolve follow-ups and synthesize grounded answers.

The document list omits chunk text and embeddings; `chunkCount` and `tableCount` are calculated in the aggregation. The sections endpoint returns only the selected version's extracted content and metadata, not embeddings. Comparison sections include `text`, `contentType`, and `pageNumber` (plus `sectionHeading` when available), with at most 100 added and 100 removed sections returned. `omittedSections` reports any results beyond those limits. Chat retrieval remains restricted to active versions, including when a user selects document IDs.

## Search indexes

Full semantic chat retrieval uses MongoDB Vector Search and Atlas Search, available on MongoDB Atlas or an Atlas CLI local deployment with Search enabled. A regular MongoDB server or replica set supports transactions and document storage, but not the `$vectorSearch`, `$search`, or Atlas Search index-management commands. When those commands are unavailable, chat skips vector search and uses a tenant-scoped local keyword fallback over active document chunks. This keeps local chat usable without Atlas, but matching is lexical rather than semantic and the assistant abstains if no relevant terms are found.

To enable full semantic chat retrieval on Atlas:

1. Create or start a MongoDB Atlas deployment (or an Atlas CLI local deployment) with Search and Vector Search support.
2. In the root `.env`, set `MONGODB_URI` to the target database for host-side setup scripts and `DOCKER_MONGODB_URI` to the same database for the backend container. For Atlas, both can use the same connection string. Keep credentials private.
3. From the repository root, create or update the indexes:

```powershell
npm run setup:indexes --workspace @doculens/backend
```

The command runs `backend/src/scripts/setupIndexes.ts` using `MONGODB_URI`; it manages `chunk_vector_index` and `chunk_text_index` on the `documentchunks` collection. If it fails with `SearchNotEnabled` (code `31082`), the URI points to a deployment without Search support. Index setup is optional when using the local keyword fallback.

4. Start or recreate the app containers so the backend uses `DOCKER_MONGODB_URI`:

```powershell
docker compose up -d
```

Starting successfully only confirms the backend can connect to MongoDB; chat also requires the Search indexes and embedded document chunks. Changing from local MongoDB to Atlas does not copy existing documents or chunks, so migrate that data or upload the documents again. If you change the embedding model or dimensions, update the vector index and regenerate document embeddings.

## Quality checks

Run the checks from the repository root:

```powershell
npm run typecheck
npm run test
npm run build
npm run lint --workspace @doculens/frontend
```

## Decisions and trade-offs

- **Ollama for embeddings by default:** This avoids an embedding API charge and keeps document embeddings local. The trade-off is requiring Docker and a model download, and embedding model changes require matching vector dimensions and index configuration.
- **MongoDB as the application and retrieval store:** MongoDB keeps account, document, chunk, and chat data in one system. It enables local keyword fallback and Atlas Vector Search, but local MongoDB does not provide the same semantic retrieval features as Atlas.
- **Atlas Search with a local fallback:** Full vector and text search is used when available, while local installations use a tenant-scoped keyword fallback. This improves local usability but makes ranking less semantic.
- **MongoDB replica set instead of standalone MongoDB:** Replica-set support allows document ingestion and database updates to use transactions. It adds setup and operational requirements for local development.
- **Server-Sent Events for chat:** SSE provides streamed tokens and retrieval metadata over a simple HTTP connection. It is a better fit than polling for this interface, but it is less flexible than a bidirectional protocol such as WebSockets.
- **One backend process for ingestion:** Processing documents inside the application is simpler to run and develop than an external queue. The trade-off is limited throughput, no independent worker scaling, and possible work interruption during a backend restart.
- **Next.js and Express in one TypeScript workspace:** A shared monorepo keeps setup and deployment small. It does not isolate frontend and backend scaling or provide independent release lifecycles.
- **Local Docker volumes for uploads and Ollama models:** Docker restart persistence is convenient and avoids storing large files in MongoDB. MongoDB itself is intentionally not started by this Compose file, and its backups must be managed separately.
- **HTTP-only cookie authentication:** The cookie reduces exposure of the session credential to frontend JavaScript. Configuration, CORS, HTTPS, and cookie/security headers still require care when deploying outside localhost.

## What is not built

The following are outside the current scope:

- OCR or image-to-text extraction for scanned documents. The PDF parser extracts embedded text and is not a complete document vision pipeline.
- A durable background job system with retries, dead-letter handling, scheduled reprocessing, or independent worker scaling.
- Production organization, team, or role management. Accounts are supported, but data separation is currently per authenticated user rather than an organization hierarchy.
- File sharing, public links, granular document permissions, or collaborative editing.
- Session listing, session search, or long-term conversation administration in the UI.
- Full text-search infrastructure such as Elasticsearch. MongoDB Atlas Search and the local keyword fallback are used instead.
- Cloud object storage, multi-region replication, encryption key management, or managed backup/restore workflows.
- Production observability, tracing, billing, usage quotas, abuse limits, and an administrative dashboard.
- Guaranteed factual correctness or legal/compliance-grade document analysis.

These omissions keep the current product focused on single-user document ingestion and grounded chat in a local or small-deployment environment.

## Biggest risks

- **Document extraction quality:** Poorly structured PDFs, image-only pages, complex tables, or unusual layouts can produce incomplete chunks and weak answers.
- **LLM hallucination and prompt injection:** Grounding and source verification reduce unsupported answers but do not eliminate model error. Uploaded document text is untrusted and prompt-injection defenses are heuristic rather than a security sandbox.
- **Retrieval coverage:** Local keyword fallback is substantially less capable than hybrid/vector retrieval. Weak chunking, mismatched embeddings, missing indexes, or poor ranking can still cause missing or irrelevant evidence.
- **Local MongoDB operations:** The backend container does not own MongoDB, which makes host networking, replica-set setup, service restarts, migrations, and backups deployment-sensitive.
- **No durable ingestion queue:** A restart or process failure can interrupt in-process ingestion. Concurrent uploads can also consume backend memory and CPU without a separate worker or rate limiter.
- **Secret and deployment configuration:** The API depends on JWT and LLM credentials. A weak JWT secret, exposed API key, unsafe CORS setting, or HTTP deployment can create account or provider abuse risks.
- **External provider availability and cost:** Chat and optional hosted embeddings depend on provider availability, model support, quotas, rate limits, and pricing.
- **Data-loss exposure:** Docker volumes are persistent but are not backups. MongoDB, uploaded original files, and Ollama model data need separate retention and restore procedures for production use.

## Current UI and API scope

The web UI includes registration/login, document upload and animated status, a persistent document vault, structured briefs, grounded streaming chat with conversational follow-ups, citation navigation, version comparison, original-file access, a command palette, and sign-out. The live RAG inspector shows retrieval intent and query understanding. The landing-page RAG sequence remains illustrative and does not send requests to the chat API. Chat sessions can be created from the UI; session history and session listing are not currently exposed.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Backend cannot connect to MongoDB in Docker | Use `DOCKER_MONGODB_URI` with `host.docker.internal`, not container `localhost`. |
| `Transaction numbers are only allowed...` | Configure MongoDB as a replica set, restart it, then run the setup script. |
| Upload or summary fails | Check backend logs, `GROQ_API_KEY`/`LLM_API_KEY`, and that the configured model is allowed for your key. |
| Embedding request fails | Confirm Ollama is running and `nomic-embed-text` is pulled, or configure a compatible provider and its API key. |
| Chat has weaker results on local MongoDB | This is expected with the keyword fallback. Use Atlas or an Atlas CLI local deployment with Search enabled, then run `npm run setup:indexes --workspace @doculens/backend` for semantic vector retrieval. |
| Chat returns no relevant sources | Confirm the document is ready, Atlas Vector Search is available, indexes are built, and the active document has been embedded. |
| Original file cannot be opened | Check that the document's file exists in `backend_storage`. If it was uploaded before persistent storage was configured and is missing, upload it again. |
| Scanned PDF has no extracted text | The current parser extracts embedded PDF text; OCR for image-only/scanned pages is not implemented. |

## Repository layout

```text
backend/
  src/routes/             Authentication, document, and chat APIs
  src/services/ingestion/ File storage, parsing, chunking, AI, and pipeline
  src/services/rag/       Search, ranking fusion, and grounded streaming
  src/models/             Mongoose models
  src/scripts/            Replica-set and search-index setup
frontend/
  src/app/                Landing page and document workspace
docker-compose.yml        Frontend, backend, Ollama, and persistent volumes
Dockerfile                Multi-stage frontend/backend image builds
```
