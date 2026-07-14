import type { FeedMedia, MediaType } from "./types";

function htmlDecode(url: string): string {
  return url
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
}

function cleanUrl(url: string | undefined | null): string | null {
  if (!url || typeof url !== "string") return null;
  const decoded = htmlDecode(url.trim());
  if (!decoded || decoded === "self" || decoded === "default" || decoded === "nsfw") {
    return null;
  }
  try {
    const parsed = new URL(decoded, "https://www.reddit.com");
    if (!/^https?:$/i.test(parsed.protocol)) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function extOf(url: string): string {
  try {
    return new URL(url).pathname.split(".").pop()?.toLowerCase() ?? "";
  } catch {
    return "";
  }
}

function isDirectImage(url: string): boolean {
  const ext = extOf(url);
  if (["jpg", "jpeg", "png", "webp", "gif", "bmp", "avif"].includes(ext)) {
    return true;
  }
  return /(?:i\.redd\.it|preview\.redd\.it|external-preview\.redd\.it|i\.imgur\.com|media\.giphy\.com|i\.giphy\.com)/i.test(
    url,
  );
}

function isGifUrl(url: string): boolean {
  return extOf(url) === "gif" || /\.gif(\?|$)/i.test(url);
}

/** Normalize common external hosts into direct media URLs. */
export function normalizeExternalMediaUrl(raw: string): string | null {
  const url = cleanUrl(raw);
  if (!url) return null;

  try {
    const parsed = new URL(url);

    // imgur.com/xyz → i.imgur.com/xyz.jpg (skip albums/galleries)
    if (
      /(^|\.)imgur\.com$/i.test(parsed.hostname) &&
      !/\/(a|gallery|album)\//i.test(parsed.pathname)
    ) {
      const id = parsed.pathname.replace(/^\//, "").split(/[./?#]/)[0];
      if (id && !parsed.hostname.startsWith("i.")) {
        return `https://i.imgur.com/${id}.jpg`;
      }
    }

    // imgur gifv → mp4
    if (/imgur\.com$/i.test(parsed.hostname) && extOf(url) === "gifv") {
      return url.replace(/\.gifv(\?|$)/i, ".mp4$1");
    }

    // giphy page → media
    if (/giphy\.com$/i.test(parsed.hostname) && !parsed.hostname.startsWith("media")) {
      const id = parsed.pathname.match(/\/(?:gifs|media)\/([a-zA-Z0-9]+)/)?.[1];
      if (id) return `https://media.giphy.com/media/${id}/giphy.gif`;
    }

    return url;
  } catch {
    return url;
  }
}

function mediaEntry(
  id: string,
  type: MediaType,
  url: string,
  thumbnail: string,
  width = 0,
  height = 0,
  extras: Partial<FeedMedia> = {},
): FeedMedia {
  return {
    id,
    type,
    url,
    thumbnail: thumbnail || url,
    width,
    height,
    ...extras,
  };
}

function previewSource(post: Record<string, unknown>): {
  url: string | null;
  width: number;
  height: number;
} {
  const preview = post.preview as
    | { images?: Array<{ source?: { url?: string; width?: number; height?: number } }> }
    | undefined;
  const source = preview?.images?.[0]?.source;
  return {
    url: cleanUrl(source?.url),
    width: source?.width ?? 0,
    height: source?.height ?? 0,
  };
}

function redditVideo(
  post: Record<string, unknown>,
): {
  fallback: string | null;
  hls: string | null;
  width: number;
  height: number;
  duration: number;
  isGif: boolean;
} | null {
  const media =
    (post.secure_media as Record<string, unknown> | null) ??
    (post.media as Record<string, unknown> | null);
  const video = media?.reddit_video as
    | {
        fallback_url?: string;
        hls_url?: string;
        width?: number;
        height?: number;
        duration?: number;
        is_gif?: boolean;
      }
    | undefined;
  if (!video) return null;

  return {
    fallback: cleanUrl(video.fallback_url),
    hls: cleanUrl(video.hls_url),
    width: video.width ?? 0,
    height: video.height ?? 0,
    duration: video.duration ?? 0,
    isGif: Boolean(video.is_gif),
  };
}

function galleryMedia(post: Record<string, unknown>): FeedMedia[] {
  if (!post.is_gallery && !post.gallery_data) return [];

  const gallery = post.gallery_data as
    | { items?: Array<{ media_id?: string; id?: number }> }
    | undefined;
  const metadata = post.media_metadata as
    | Record<
        string,
        {
          status?: string;
          e?: string;
          s?: {
            u?: string;
            gif?: string;
            mp4?: string;
            x?: number;
            y?: number;
          };
          p?: Array<{ u?: string; x?: number; y?: number }>;
        }
      >
    | undefined;

  if (!gallery?.items?.length || !metadata) return [];

  const results: FeedMedia[] = [];

  for (const item of gallery.items) {
    const id = item.media_id;
    if (!id) continue;
    const meta = metadata[id];
    if (!meta || meta.status === "failed") continue;

    const thumb =
      cleanUrl(meta.p?.[meta.p.length - 1]?.u) ??
      cleanUrl(meta.s?.u) ??
      "";

    if (meta.e === "AnimatedImage" || meta.e === "RedditVideo") {
      const mp4 = cleanUrl(meta.s?.mp4);
      const gif = cleanUrl(meta.s?.gif);
      const url = mp4 ?? gif;
      if (!url) continue;
      results.push(
        mediaEntry(
          id,
          mp4 ? "animated_gif" : isGifUrl(url) ? "animated_gif" : "photo",
          url,
          thumb || url,
          meta.s?.x ?? 0,
          meta.s?.y ?? 0,
        ),
      );
      continue;
    }

    const url = cleanUrl(meta.s?.u);
    if (!url) continue;
    results.push(
      mediaEntry(id, "photo", url, thumb || url, meta.s?.x ?? 0, meta.s?.y ?? 0),
    );
  }

  return results;
}

/**
 * Extract playable / viewable media from a Reddit listing post (`t3` data).
 * Follows crossposts and covers hosted video, galleries, images, and common hosts.
 */
export function extractPostMedia(raw: Record<string, unknown>): FeedMedia[] {
  const cross = raw.crosspost_parent_list as Record<string, unknown>[] | undefined;
  const post =
    Array.isArray(cross) && cross[0] && typeof cross[0] === "object"
      ? ({ ...cross[0], ...pickOwnHints(raw) } as Record<string, unknown>)
      : raw;

  const gallery = galleryMedia(post);
  if (gallery.length > 0) return gallery;

  const video = redditVideo(post);
  const preview = previewSource(post);
  const postId = String(post.id ?? "media");

  if (video?.fallback || video?.hls) {
    const url = video.fallback ?? video.hls!;
    return [
      mediaEntry(
        `${postId}-video`,
        video.isGif ? "animated_gif" : "video",
        url,
        preview.url ?? "",
        video.width,
        video.height,
        {
          durationMs: video.duration ? video.duration * 1000 : undefined,
          hlsUrl: video.hls ?? undefined,
        },
      ),
    ];
  }

  // Reddit hosted image / direct link
  const url = normalizeExternalMediaUrl(String(post.url ?? ""));
  if (url && isDirectImage(url)) {
    return [
      mediaEntry(
        `${postId}-img`,
        isGifUrl(url) ? "animated_gif" : "photo",
        url,
        preview.url ?? url,
        preview.width,
        preview.height,
      ),
    ];
  }

  // GIFV / mp4 external
  if (url && (/\.mp4(\?|$)/i.test(url) || /\.gifv(\?|$)/i.test(String(post.url)))) {
    const mp4 = url.replace(/\.gifv(\?|$)/i, ".mp4$1");
    return [
      mediaEntry(
        `${postId}-extvideo`,
        "video",
        mp4,
        preview.url ?? "",
        preview.width,
        preview.height,
      ),
    ];
  }

  // Preview-only image (e.g. some link posts with preview)
  if (preview.url && (post.post_hint === "image" || post.post_hint === "link")) {
    return [
      mediaEntry(
        `${postId}-preview`,
        "photo",
        preview.url,
        preview.url,
        preview.width,
        preview.height,
      ),
    ];
  }

  // oEmbed / rich video sometimes only has preview — show still if large enough
  if (preview.url && preview.width >= 320 && preview.height >= 320) {
    const hint = String(post.post_hint ?? "");
    if (hint.includes("video") || hint === "rich:video") {
      return [
        mediaEntry(
          `${postId}-thumb`,
          "photo",
          preview.url,
          preview.url,
          preview.width,
          preview.height,
        ),
      ];
    }
  }

  return [];
}

function pickOwnHints(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    id: raw.id,
    over_18: raw.over_18,
    spoiler: raw.spoiler,
  };
}
