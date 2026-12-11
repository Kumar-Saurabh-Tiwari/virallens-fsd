const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

export async function downloadRefinedPdf(
  documentId: string,
  filename: string,
  versionNumber: number,
): Promise<string> {
  const response = await fetch(`${apiBaseUrl}/api/documents/${documentId}/export-pdf`, {
    credentials: "include",
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }

  const fallbackName = `${sanitizeFilename(filename)}_v${versionNumber}_Refined.pdf`;
  const disposition = response.headers.get("content-disposition") ?? "";
  const headerFilename = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  const downloadName =
    headerFilename === undefined ? fallbackName : sanitizeDownloadName(headerFilename, fallbackName);
  const objectUrl = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = downloadName;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return downloadName;
}

function sanitizeFilename(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, "");
  const sanitized = base.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^[._-]+|[._-]+$/g, "");
  return sanitized || "document";
}

function sanitizeDownloadName(value: string, fallback: string): string {
  const sanitized = value.replace(/[\\/:*?"<>|]/g, "_").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return sanitized.toLocaleLowerCase().endsWith(".pdf") ? sanitized : fallback;
}

async function readError(response: Response): Promise<string> {
  try {
    const payload: unknown = await response.json();
    if (
      typeof payload === "object" &&
      payload !== null &&
      !Array.isArray(payload) &&
      "error" in payload &&
      typeof payload.error === "string"
    ) {
      return payload.error;
    }
  } catch {
    return `PDF export failed (${response.status}). Please try again.`;
  }
  return `PDF export failed (${response.status}). Please try again.`;
}
