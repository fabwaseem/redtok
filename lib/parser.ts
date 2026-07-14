import { extractPostMedia } from "./media";
import type { FeedItem, TimelinePage } from "./types";

function htmlDecode(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function authorAvatar(data: Record<string, unknown>): string {
  const icon = data.icon_img ?? data.author_icon_img;
  if (typeof icon === "string" && icon.startsWith("http")) {
    return icon.replace(/&amp;/g, "&");
  }
  return "";
}

export function parseListingPost(data: Record<string, unknown>): FeedItem | null {
  if (!data || data.id == null) return null;

  // Skip ads / promotions without real media
  if (data.is_meta === true && !data.url) return null;

  const media = extractPostMedia(data);
  if (media.length === 0) return null;

  const id = String(data.id);
  const author = String(data.author ?? "[deleted]");
  const subreddit = String(data.subreddit ?? "");
  const permalink = String(data.permalink ?? `/comments/${id}`);
  const created = Number(data.created_utc ?? 0);

  return {
    id,
    fullname: String(data.name ?? `t3_${id}`),
    title: htmlDecode(String(data.title ?? "")),
    selftext: htmlDecode(String(data.selftext ?? "")).slice(0, 2000),
    createdAt: created
      ? new Date(created * 1000).toISOString()
      : new Date().toISOString(),
    author: {
      name: author,
      avatar: authorAvatar(data),
      profileUrl: `https://www.reddit.com/user/${encodeURIComponent(author)}/`,
    },
    subreddit,
    subredditPrefixed: String(data.subreddit_name_prefixed ?? `r/${subreddit}`),
    flair: data.link_flair_text
      ? htmlDecode(String(data.link_flair_text))
      : undefined,
    nsfw: Boolean(data.over_18),
    spoiler: Boolean(data.spoiler),
    media,
    stats: {
      score: Number(data.score ?? 0),
      comments: Number(data.num_comments ?? 0),
      upvoteRatio: Number(data.upvote_ratio ?? 0),
    },
    postUrl: permalink.startsWith("http")
      ? permalink
      : `https://www.reddit.com${permalink}`,
  };
}

interface ListingChild {
  kind?: string;
  data?: Record<string, unknown>;
}

interface ListingPayload {
  kind?: string;
  data?: {
    children?: ListingChild[];
    after?: string | null;
    before?: string | null;
  };
}

export function parseListingResponse(json: unknown): TimelinePage {
  // Comment pages return [listing, listing]
  const root = Array.isArray(json) ? json[0] : json;
  const listing = root as ListingPayload;
  const children = listing?.data?.children ?? [];

  const items: FeedItem[] = [];
  for (const child of children) {
    if (child?.kind && child.kind !== "t3") continue;
    if (!child?.data) continue;
    const item = parseListingPost(child.data);
    if (item) items.push(item);
  }

  return {
    items,
    bottomCursor: listing?.data?.after ?? null,
  };
}
