import type { FeedMedia, MediaType } from "./types";
import {
  extractRedgifsId,
  isRedgifsUrl,
  isUsableRedgifsMp4,
  mp4FromRedgifsThumbnail,
  redgifsMediaUrls,
} from "./redgifs";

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
  if (
    !decoded ||
    decoded === "self" ||
    decoded === "default" ||
    decoded === "nsfw"
  ) {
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

function isHlsUrl(url: string): boolean {
  return /\.m3u8(\?|$)/i.test(url);
}

function isMp4Url(url: string): boolean {
  return /\.mp4(\?|$)/i.test(url) || /\/DASH_\d+/i.test(url);
}

/** Normalize common external hosts into direct media URLs. */
export function normalizeExternalMediaUrl(raw: string): string | null {
  const url = cleanUrl(raw);
  if (!url) return null;

  try {
    const parsed = new URL(url);

    if (
      /(^|\.)imgur\.com$/i.test(parsed.hostname) &&
      !/\/(a|gallery|album)\//i.test(parsed.pathname)
    ) {
      const id = parsed.pathname.replace(/^\//, "").split(/[./?#]/)[0];
      if (id && !parsed.hostname.startsWith("i.")) {
        return `https://i.imgur.com/${id}.jpg`;
      }
    }

    if (/imgur\.com$/i.test(parsed.hostname) && extOf(url) === "gifv") {
      return url.replace(/\.gifv(\?|$)/i, ".mp4$1");
    }

    if (
      /giphy\.com$/i.test(parsed.hostname) &&
      !parsed.hostname.startsWith("media")
    ) {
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
    | {
        images?: Array<{
          source?: { url?: string; width?: number; height?: number };
        }>;
        reddit_video_preview?: {
          fallback_url?: string;
          hls_url?: string;
          width?: number;
          height?: number;
          duration?: number;
          is_gif?: boolean;
        };
      }
    | undefined;
  const source = preview?.images?.[0]?.source;
  return {
    url: cleanUrl(source?.url),
    width: source?.width ?? 0,
    height: source?.height ?? 0,
  };
}

function extractVredditId(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(htmlDecode(url), "https://www.reddit.com");
    if (!/(^|\.)redd\.it$/i.test(parsed.hostname)) return null;
    const id = parsed.pathname.split("/").filter(Boolean)[0];
    return id && /^[a-z0-9]+$/i.test(id) ? id : null;
  } catch {
    return null;
  }
}

function buildVredditCandidates(id: string): {
  mp4: string;
  hls: string;
} {
  const base = `https://v.redd.it/${id}`;
  return {
    mp4: `${base}/DASH_720.mp4?source=fallback`,
    hls: `${base}/HLSPlaylist.m3u8`,
  };
}

type RedditVideoInfo = {
  fallback: string | null;
  hls: string | null;
  width: number;
  height: number;
  duration: number;
  isGif: boolean;
};

function readRedditVideo(
  raw: Record<string, unknown> | null | undefined,
): RedditVideoInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const video = raw.reddit_video as
    | {
        fallback_url?: string;
        hls_url?: string;
        dash_url?: string;
        width?: number;
        height?: number;
        duration?: number;
        is_gif?: boolean;
      }
    | undefined;
  if (!video) return null;

  let fallback = cleanUrl(video.fallback_url);
  const hls = cleanUrl(video.hls_url);

  if (!fallback || isHlsUrl(fallback)) {
    const fromHls = hls?.replace(/\/HLSPlaylist\.m3u8.*$/i, "");
    const fromDash = cleanUrl(video.dash_url)?.replace(
      /\/DASHPlaylist\.mpd.*$/i,
      "",
    );
    const base = fromHls || fromDash;
    if (base) {
      fallback = `${base}/DASH_720.mp4?source=fallback`;
    }
  }

  return {
    fallback,
    hls,
    width: video.width ?? 0,
    height: video.height ?? 0,
    duration: video.duration ?? 0,
    isGif: Boolean(video.is_gif),
  };
}

function redditVideo(post: Record<string, unknown>): RedditVideoInfo | null {
  return (
    readRedditVideo(post.secure_media as Record<string, unknown> | null) ??
    readRedditVideo(post.media as Record<string, unknown> | null) ??
    readRedditVideo(
      (post.preview as Record<string, unknown> | undefined)
        ?.reddit_video_preview as Record<string, unknown> | undefined,
    )
  );
}

function oembedThumbnail(post: Record<string, unknown>): string | null {
  const media =
    (post.secure_media as Record<string, unknown> | null) ??
    (post.media as Record<string, unknown> | null);
  const oembed = media?.oembed as { thumbnail_url?: string } | undefined;
  return cleanUrl(oembed?.thumbnail_url);
}

function oembedProvider(post: Record<string, unknown>): string {
  const media =
    (post.secure_media as Record<string, unknown> | null) ??
    (post.media as Record<string, unknown> | null);
  const type = String(media?.type ?? "").toLowerCase();
  const oembed = media?.oembed as
    | { provider_name?: string; provider_url?: string }
    | undefined;
  return `${type} ${oembed?.provider_name ?? ""} ${oembed?.provider_url ?? ""}`.toLowerCase();
}

function isRedgifsPost(post: Record<string, unknown>, postUrl: string): boolean {
  if (isRedgifsUrl(postUrl)) return true;
  const provider = oembedProvider(post);
  return provider.includes("redgif") || provider.includes("gifdeliverynetwork");
}

function redgifsMedia(
  post: Record<string, unknown>,
  postId: string,
  postUrl: string,
  preview: { url: string | null; width: number; height: number },
): FeedMedia[] {
  const thumb = oembedThumbnail(post) ?? preview.url ?? null;
  const id =
    extractRedgifsId(postUrl) ?? (thumb ? extractRedgifsId(thumb) : null);

  if (id) {
    const fromThumb = thumb ? mp4FromRedgifsThumbnail(thumb) : null;
    const urls = redgifsMediaUrls(id);
    const hd =
      (fromThumb?.hd && isUsableRedgifsMp4(fromThumb.hd) ? fromThumb.hd : null) ||
      urls.hd;
    const sd =
      (fromThumb?.sd && isUsableRedgifsMp4(fromThumb.sd) ? fromThumb.sd : null) ||
      urls.sd;
    const poster =
      fromThumb?.poster || preview.url || thumb || urls.poster;

    return [
      mediaEntry(
        `${postId}-redgifs`,
        "video",
        hd,
        poster,
        preview.width,
        preview.height,
        {
          mp4Url: sd !== hd ? sd : undefined,
          redgifsId: id,
        },
      ),
    ];
  }

  if (thumb) {
    const derived = mp4FromRedgifsThumbnail(thumb);
    const mp4 = derived.hd && isUsableRedgifsMp4(derived.hd) ? derived.hd : null;
    if (mp4) {
      return [
        mediaEntry(
          `${postId}-redgifs`,
          "video",
          mp4,
          derived.poster || preview.url || thumb,
          preview.width,
          preview.height,
          {
            mp4Url:
              derived.sd &&
              derived.sd !== mp4 &&
              isUsableRedgifsMp4(derived.sd)
                ? derived.sd
                : undefined,
          },
        ),
      ];
    }
  }

  return [];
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
    const mid = item.media_id;
    if (!mid) continue;
    const meta = metadata[mid];
    if (!meta || meta.status === "failed") continue;

    const thumb =
      cleanUrl(meta.p?.[meta.p.length - 1]?.u) ?? cleanUrl(meta.s?.u) ?? "";

    if (meta.e === "AnimatedImage" || meta.e === "RedditVideo") {
      const mp4 = cleanUrl(meta.s?.mp4);
      const gif = cleanUrl(meta.s?.gif);
      const url = mp4 ?? gif;
      if (!url) continue;
      results.push(
        mediaEntry(
          mid,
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
      mediaEntry(mid, "photo", url, thumb || url, meta.s?.x ?? 0, meta.s?.y ?? 0),
    );
  }

  return results;
}

function toVideoMedia(
  postId: string,
  video: RedditVideoInfo,
  thumbnail: string,
): FeedMedia {
  const mp4 = video.fallback ?? undefined;
  const hls = video.hls && !video.isGif ? video.hls : undefined;
  const primary = mp4 ?? hls ?? "";

  return mediaEntry(
    `${postId}-video`,
    video.isGif ? "animated_gif" : "video",
    primary,
    thumbnail,
    video.width,
    video.height,
    {
      durationMs: video.duration ? video.duration * 1000 : undefined,
      hlsUrl: hls,
      mp4Url: mp4,
    },
  );
}

/**
 * Extract playable / viewable media from a Reddit listing post (`t3` data).
 */
export function extractPostMedia(raw: Record<string, unknown>): FeedMedia[] {
  const cross = raw.crosspost_parent_list as
    | Record<string, unknown>[]
    | undefined;
  const post =
    Array.isArray(cross) && cross[0] && typeof cross[0] === "object"
      ? ({ ...cross[0], ...pickOwnHints(raw) } as Record<string, unknown>)
      : raw;

  const gallery = galleryMedia(post);
  if (gallery.length > 0) return gallery;

  const video = redditVideo(post);
  const preview = previewSource(post);
  const postId = String(post.id ?? "media");
  const postUrl = String(post.url ?? "");

  // Prefer real RedGifs sources over Reddit's muted preview mirrors
  if (isRedgifsPost(post, postUrl)) {
    const rg = redgifsMedia(post, postId, postUrl, preview);
    if (rg.length > 0) return rg;
  }

  if (video?.fallback || video?.hls) {
    return [toVideoMedia(postId, video, preview.url ?? "")];
  }

  const vId = extractVredditId(postUrl);
  if (vId || post.is_video) {
    const id = vId ?? extractVredditId(postUrl);
    if (id) {
      const candidates = buildVredditCandidates(id);
      return [
        mediaEntry(
          `${postId}-video`,
          "video",
          candidates.mp4,
          preview.url ?? "",
          preview.width,
          preview.height,
          {
            hlsUrl: candidates.hls,
            mp4Url: candidates.mp4,
          },
        ),
      ];
    }
  }

  const url = normalizeExternalMediaUrl(postUrl);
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

  if (
    url &&
    (isMp4Url(url) || /\.gifv(\?|$)/i.test(postUrl) || isHlsUrl(url))
  ) {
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

  if (
    preview.url &&
    (post.post_hint === "image" ||
      post.post_hint === "link" ||
      post.post_hint === "rich:video")
  ) {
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

  return [];
}

function pickOwnHints(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    id: raw.id,
    over_18: raw.over_18,
    spoiler: raw.spoiler,
  };
}
