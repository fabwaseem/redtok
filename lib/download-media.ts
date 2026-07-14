function extensionFromUrl(url: string, fallback: string): string {
  try {
    const pathname = new URL(url).pathname;
    const match = pathname.match(/\.([a-z0-9]+)$/i);
    return match?.[1]?.toLowerCase() ?? fallback;
  } catch {
    return fallback;
  }
}

function buildFilename(
  baseName: string,
  type: "photo" | "video" | "animated_gif",
  url: string,
  blobType?: string,
): string {
  const safeName = baseName.replace(/[^\w.-]+/g, "_").slice(0, 80);
  const ext =
    blobType === "video/mp4"
      ? "mp4"
      : blobType === "image/gif"
        ? "gif"
        : blobType === "image/webp"
          ? "webp"
          : blobType === "image/jpeg"
            ? "jpg"
            : blobType === "image/png"
              ? "png"
              : type === "video" || type === "animated_gif"
                ? "mp4"
                : extensionFromUrl(url, "jpg");

  return `${safeName}.${ext}`;
}

async function downloadViaExtension(url: string, filename: string): Promise<boolean> {
  try {
    const response = (await browser.runtime.sendMessage({
      type: "redtok:download",
      url,
      filename,
    })) as { ok?: boolean };

    return response?.ok === true;
  } catch {
    return false;
  }
}

async function downloadViaExtensionBlob(
  blob: Blob,
  filename: string,
): Promise<boolean> {
  try {
    const response = (await browser.runtime.sendMessage({
      type: "redtok:download-blob",
      buffer: await blob.arrayBuffer(),
      filename,
      mimeType: blob.type,
    })) as { ok?: boolean };

    return response?.ok === true;
  } catch {
    return false;
  }
}

function downloadViaAnchor(url: string, filename: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.cssText =
    "position:fixed;left:-9999px;top:-9999px;opacity:0;pointer-events:none";
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => anchor.remove(), 1000);
}

export async function downloadMedia(
  url: string,
  baseName: string,
  type: "photo" | "video" | "animated_gif",
): Promise<void> {
  const filename = buildFilename(baseName, type, url);

  if (await downloadViaExtension(url, filename)) return;

  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) {
    throw new Error(`Download failed (${response.status})`);
  }

  const blob = await response.blob();
  const blobFilename = buildFilename(baseName, type, url, blob.type);
  const blobUrl = URL.createObjectURL(blob);

  try {
    if (await downloadViaExtensionBlob(blob, blobFilename)) return;
    if (await downloadViaExtension(blobUrl, blobFilename)) return;
    downloadViaAnchor(blobUrl, blobFilename);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
  }
}
