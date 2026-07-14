/**
 * Content-script bridge for RedGifs — avoids Reddit-page CORS + media-src CSP
 * by resolving / fetching in the extension background.
 */

import type { RedgifsResolved } from "./redgifs";
import { isRedgifsUrl } from "./redgifs";

export {
  extractRedgifsId,
  isRedgifsUrl,
  isUsableRedgifsMp4,
  mp4FromRedgifsThumbnail,
  redgifsMediaUrls,
  sanitizeRedgifsId,
  type RedgifsResolved,
} from "./redgifs";

export async function fetchRedgifsById(
  id: string,
): Promise<RedgifsResolved | null> {
  try {
    const response = (await browser.runtime.sendMessage({
      type: "redtok:redgifs-resolve",
      id,
    })) as { ok?: boolean; info?: RedgifsResolved | null };

    if (!response?.ok) return null;
    return response.info ?? null;
  } catch {
    return null;
  }
}

/** @deprecated alias */
export const fetchRedgifsByIdViaExtension = fetchRedgifsById;

export async function fetchMediaBlobViaExtension(
  url: string,
): Promise<string | null> {
  try {
    const response = (await browser.runtime.sendMessage({
      type: "redtok:fetch-media",
      url,
    })) as {
      ok?: boolean;
      buffer?: ArrayBuffer;
      contentType?: string;
    };

    if (!response?.ok || !response.buffer) return null;
    const blob = new Blob([response.buffer], {
      type: response.contentType || "video/mp4",
    });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function shouldProxyMediaAsBlob(url: string): boolean {
  return isRedgifsUrl(url) || /gifdeliverynetwork\.com|gfycat\.com/i.test(url);
}
