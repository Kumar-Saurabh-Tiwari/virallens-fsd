import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Types } from "mongoose";

const storageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../storage");
const allowedExtensions = new Set([".pdf", ".docx", ".txt", ".md", ".markdown"]);

export function getAllowedExtension(filename: string): string | undefined {
  const extension = extname(filename.replace(/\\/g, "/")).toLowerCase();
  return allowedExtensions.has(extension) ? extension : undefined;
}

export function isValidDocumentBuffer(extension: string, buffer: Buffer): boolean {
  if (extension === ".pdf") {
    return buffer.subarray(0, 1024).includes(Buffer.from("%PDF-"));
  }
  if (extension === ".docx") {
    return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  }
  return buffer.length > 0;
}

export async function persistUpload(
  userId: Types.ObjectId,
  documentId: Types.ObjectId,
  extension: string,
  buffer: Buffer,
): Promise<string> {
  const relativePath = join(userId.toHexString(), documentId.toHexString(), `${randomUUID()}${extension}`);
  const absolutePath = resolve(storageRoot, relativePath);
  assertContainedPath(absolutePath);
  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, buffer, { flag: "wx", mode: 0o600 });
  return relativePath;
}

export function getStoredFilePath(storagePath: string): string {
  if (isAbsolute(storagePath)) {
    throw new Error("Stored file path must be relative to the document storage root.");
  }
  const absolutePath = resolve(storageRoot, storagePath);
  assertContainedPath(absolutePath);
  return absolutePath;
}

export async function removeStoredFile(storagePath: string): Promise<boolean> {
  const absolutePath = getStoredFilePath(storagePath);
  try {
    await unlink(absolutePath);
    return true;
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

export function getOriginalExtension(storagePath: string): string {
  return extname(storagePath).toLowerCase();
}

function assertContainedPath(absolutePath: string): void {
  const pathFromRoot = relative(storageRoot, absolutePath);
  if (pathFromRoot.length === 0 || pathFromRoot === ".." || pathFromRoot.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) || isAbsolute(pathFromRoot)) {
    throw new Error("Stored file path escapes the document storage root.");
  }
}
