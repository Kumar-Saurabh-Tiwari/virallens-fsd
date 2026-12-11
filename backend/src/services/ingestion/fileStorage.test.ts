import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { Types } from "mongoose";
import { afterEach, test } from "node:test";
import {
  getStoredFilePath,
  persistUpload,
  removeStoredFile,
} from "./fileStorage.js";

const createdPaths: string[] = [];

afterEach(async () => {
  await Promise.all(createdPaths.splice(0).map((path) => removeStoredFile(path)));
});

test("persists an uploaded file under the storage root using a relative path", async () => {
  const userId = new Types.ObjectId();
  const documentId = new Types.ObjectId();
  const contents = Buffer.from("document contents");
  const storagePath = await persistUpload(userId, documentId, ".txt", contents);
  createdPaths.push(storagePath);

  assert.equal(isAbsolute(storagePath), false);
  assert.deepEqual(await readFile(getStoredFilePath(storagePath)), contents);
});

test("rejects paths that escape the storage root", () => {
  assert.throws(() => getStoredFilePath("../../../package.json"), /escapes the document storage root/);
  assert.throws(() => getStoredFilePath(resolve("outside", "file.txt")), /must be relative/);
});

test("treats a file that is already absent as a successful cleanup", async () => {
  const userId = new Types.ObjectId();
  const documentId = new Types.ObjectId();
  assert.equal(await removeStoredFile(`${userId.toHexString()}/${documentId.toHexString()}/missing.txt`), false);
});
