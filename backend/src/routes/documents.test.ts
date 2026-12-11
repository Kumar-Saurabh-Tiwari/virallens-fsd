import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import app from "../app.js";

test("document and chat routes reject unauthenticated requests", async () => {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Test HTTP server did not bind to a TCP port.");
  }

  try {
    const baseUrl = `http://127.0.0.1:${address.port}/api/documents`;
    const requests = [
      fetch(baseUrl),
      fetch(`${baseUrl}/upload`, { method: "POST" }),
      fetch(`${baseUrl}/groups/0123456789abcdef01234567/compare`),
      fetch(`${baseUrl}/0123456789abcdef01234567/sections`),
      fetch(`${baseUrl}/0123456789abcdef01234567/status`),
      fetch(`${baseUrl}/0123456789abcdef01234567/export-pdf`),
      fetch(`${baseUrl}/0123456789abcdef01234567/file`),
      fetch(`${baseUrl}/groups/0123456789abcdef01234567`, { method: "DELETE" }),
      fetch(`${baseUrl}/0123456789abcdef01234567`, { method: "DELETE" }),
      fetch(`http://127.0.0.1:${address.port}/api/chat/sessions`),
      fetch(`http://127.0.0.1:${address.port}/api/chat/sessions/0123456789abcdef01234567/messages`),
      fetch(`http://127.0.0.1:${address.port}/api/chat/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Workspace chat" }),
      }),
      fetch(`http://127.0.0.1:${address.port}/api/chat/sessions/0123456789abcdef01234567/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "Show my docs" }),
      }),
      fetch(`http://127.0.0.1:${address.port}/api/auth/profile`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preferredTheme: "dark" }),
      }),
    ];
    const responses = await Promise.all(requests);

    assert.deepEqual(responses.map((response) => response.status), [
      401, 401, 401, 401, 401, 401, 401, 401, 401, 401, 401, 401, 401, 401,
    ]);
  } finally {
    server.close();
  }
});
