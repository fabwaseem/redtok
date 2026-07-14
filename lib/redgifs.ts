/** RedGifs helpers — ID → MP4 CDN URLs, plus optional API upgrade. */

let cachedToken: { value: string; expiresAt: number } | null = null;

const ID_SUFFIX =
  /-(?:poster|thumbnail|thumb|mobile|small|large|gif)$/i;

function htmlDecode(url: string): string {
  return url.replace(/&amp;/g, "&");
}

/** Strip image/size suffixes so CDN ids resolve to the actual clip. */
export function sanitizeRedgifsId(raw: string): string {
  let id = raw.trim();
  // Repeat in case of compound suffixes like Foo-mobile-poster (unlikely)
  for (let i = 0; i < 3; i += 1) {
    const next = id.replace(ID_SUFFIX, "");
    if (next === id) break;
    id = next;
  }
  return id;
}

export function isRedgifsUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const host = new URL(htmlDecode(url), "https://www.reddit.com").hostname;
    return (
      /(^|\.)redgifs\.com$/i.test(host) ||
      /(^|\.)gifdeliverynetwork\.com$/i.test(host)
    );
  } catch {
    return /redgifs\.com/i.test(url);
  }
}

export function extractRedgifsId(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(htmlDecode(url), "https://www.redgifs.com");
    const watch = parsed.pathname.match(/\/(?:watch|ifr)\/([^/?#]+)/i);
    if (watch?.[1]) return sanitizeRedgifsId(decodeURIComponent(watch[1]));

    const file = parsed.pathname.match(
      /\/([^/?#]+)\.(?:jpg|jpeg|png|webp|gif|mp4)(?:\?|$)/i,
    );
    if (file?.[1] && /(^|\.)redgifs\.com$/i.test(parsed.hostname)) {
      return sanitizeRedgifsId(decodeURIComponent(file[1]));
    }
    return null;
  } catch {
    return null;
  }
}

export function redgifsMediaUrls(id: string): {
  hd: string;
  sd: string;
  poster: string;
} {
  const clean = sanitizeRedgifsId(id);
  // Preserve casing from Reddit/oembed — CDN paths are case-sensitive.
  return {
    hd: `https://media.redgifs.com/${clean}.mp4`,
    sd: `https://media.redgifs.com/${clean}-mobile.mp4`,
    poster: `https://media.redgifs.com/${clean}-poster.jpg`,
  };
}

/**
 * Derive playable MP4 URLs from a RedGifs thumbnail / poster (Reddit oembed).
 * Never turns `Foo-poster.jpg` into `Foo-poster.mp4`.
 */
export function mp4FromRedgifsThumbnail(thumbnail: string): {
  hd: string | null;
  sd: string | null;
  poster: string;
} {
  const thumb = htmlDecode(thumbnail);
  const id = extractRedgifsId(thumb);
  if (id) {
    const urls = redgifsMediaUrls(id);
    return {
      hd: urls.hd,
      sd: urls.sd,
      poster: /\.(jpe?g|png|webp)(\?|$)/i.test(thumb) ? thumb : urls.poster,
    };
  }
  return { hd: null, sd: null, poster: thumb };
}

export function isUsableRedgifsMp4(url: string | null | undefined): boolean {
  if (!url || !/\.mp4(\?|$)/i.test(url)) return false;
  // Poster/thumbnail stubs are not playable clips
  return !/-(?:poster|thumbnail|thumb)\.mp4(\?|$)/i.test(url);
}

async function getTemporaryToken(): Promise<string | null> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }
  try {
    const res = await fetch("https://api.redgifs.com/v2/auth/temporary", {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { token?: string };
    if (!data.token) return null;
    cachedToken = {
      value: data.token,
      expiresAt: Date.now() + 1000 * 60 * 20,
    };
    return data.token;
  } catch {
    return null;
  }
}

export interface RedgifsResolved {
  id: string;
  hd?: string;
  sd?: string;
  poster?: string;
  width?: number;
  height?: number;
  durationMs?: number;
}

export async function fetchRedgifsById(id: string): Promise<RedgifsResolved | null> {
  const clean = sanitizeRedgifsId(id);
  const token = await getTemporaryToken();
  if (!token) return null;

  try {
    const res = await fetch(
      `https://api.redgifs.com/v2/gifs/${encodeURIComponent(clean.toLowerCase())}?views=yes`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      gif?: {
        id?: string;
        width?: number;
        height?: number;
        duration?: number;
        urls?: {
          hd?: string;
          sd?: string;
          poster?: string;
          thumbnail?: string;
        };
      };
    };
    const gif = data.gif;
    if (!gif?.urls) return null;

    let hd = gif.urls.hd;
    let sd = gif.urls.sd;
    if (!isUsableRedgifsMp4(hd)) hd = undefined;
    if (!isUsableRedgifsMp4(sd)) sd = undefined;

    // API sometimes omits files; fall back to CDN path from the resolved id casing
    const fallbackId = gif.id || clean;
    const fallback = redgifsMediaUrls(fallbackId);
    if (!hd) hd = fallback.hd;
    if (!sd) sd = fallback.sd;

    return {
      id: fallbackId,
      hd,
      sd,
      poster: gif.urls.poster ?? gif.urls.thumbnail ?? fallback.poster,
      width: gif.width,
      height: gif.height,
      durationMs: gif.duration ? gif.duration * 1000 : undefined,
    };
  } catch {
    return null;
  }
}
