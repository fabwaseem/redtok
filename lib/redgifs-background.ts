/** Background-safe RedGifs network helpers (no CORS / Reddit CSP). */

import {
  fetchRedgifsById as fetchRedgifsByIdDirect,
  type RedgifsResolved,
} from "./redgifs";

export async function resolveRedgifsInBackground(
  id: string,
): Promise<RedgifsResolved | null> {
  return fetchRedgifsByIdDirect(id);
}

export async function fetchRemoteMediaBuffer(
  url: string,
): Promise<{ buffer: ArrayBuffer; contentType: string } | null> {
  try {
    // Background fetch bypasses Reddit CORS/CSP. Avoid setting forbidden
    // Referer/Origin headers — extension requests have no Reddit referer.
    const res = await fetch(url, {
      method: "GET",
      credentials: "omit",
    });
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    if (!buffer.byteLength) return null;
    return {
      buffer,
      contentType: res.headers.get("content-type") || "video/mp4",
    };
  } catch {
    return null;
  }
}
