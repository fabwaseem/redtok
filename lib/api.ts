import { PAGE_SIZE } from "./constants";
import { getOAuthToken, hasRedditSession } from "./auth";
import { parseFeedContext } from "./feed-page";
import { scrapePagePostIds } from "./page-posts";
import { parseListingResponse } from "./parser";
import {
  fetchRedgifsById,
  isRedgifsUrl,
  isUsableRedgifsMp4,
  redgifsMediaUrls,
} from "./extension-media";
import type { FeedContext, FeedItem, TimelinePage } from "./types";

export class TimelineError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "TimelineError";
  }
}

export function parseFeedQuery(): FeedContext {
  return parseFeedContext();
}

function buildListingPath(context: FeedContext): string {
  const sort =
    context.sort === "best" &&
    (context.kind === "popular" || context.kind === "all")
      ? "hot"
      : context.sort;

  switch (context.kind) {
    case "home":
      // Reddit web Best is /best/?feed=home — not /.json
      return sort === "best" ? `/best.json` : `/${sort}.json`;
    case "popular":
      return `/r/popular/${sort}.json`;
    case "all":
      return `/r/all/${sort}.json`;
    case "subreddit":
      return `/r/${encodeURIComponent(context.name)}/${sort}.json`;
    case "multireddit":
      return `/user/${encodeURIComponent(context.user)}/m/${encodeURIComponent(context.name)}/${sort === "best" ? "hot" : sort}.json`;
    case "user":
      return `/user/${encodeURIComponent(context.username)}/submitted.json`;
    case "search": {
      const base = context.subreddit
        ? `/r/${encodeURIComponent(context.subreddit)}/search.json`
        : `/search.json`;
      const params = new URLSearchParams({
        q: context.query,
        sort:
          context.sort === "rising" || context.sort === "best"
            ? "relevance"
            : context.sort,
        restrict_sr: context.subreddit ? "on" : "off",
        type: "link",
      });
      if (context.time) params.set("t", context.time);
      return `${base}?${params.toString()}`;
    }
  }
}

function withQuery(path: string, params: Record<string, string>): string {
  const url = new URL(path, "https://www.reddit.com");
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return `${url.pathname}${url.search}`;
}

function listingUrl(context: FeedContext, after: string | null): string {
  const path = buildListingPath(context);
  const params: Record<string, string> = {
    limit: String(PAGE_SIZE),
    raw_json: "1",
  };
  if (after) params.after = after;

  // Match Reddit web: /best/?feed=home
  if (context.kind === "home" && context.sort === "best") {
    params.feed = "home";
  }

  if (context.kind === "user") {
    params.sort =
      context.sort === "rising" || context.sort === "best" ? "new" : context.sort;
    if (context.time) params.t = context.time;
  } else if (context.sort === "top" && context.time && context.kind !== "search") {
    params.t = context.time;
  }

  return withQuery(path, params);
}

async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new TimelineError(
      `Reddit returned ${response.status}`,
      response.status,
    );
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("json") && !contentType.includes("javascript")) {
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new TimelineError(
        "Reddit blocked the request. Make sure you're logged in and refresh the page.",
        response.status,
      );
    }
  }
  return response.json();
}

/** Upgrade RedGifs placeholders / derived thumbs to official HD/SD URLs. */
async function enrichRedgifsItems(items: FeedItem[]): Promise<FeedItem[]> {
  const needsWork = items.filter((item) =>
    item.media.some(
      (m) =>
        m.redgifsId ||
        isRedgifsUrl(m.url) ||
        /thumbs\d*\.redgifs\.com/i.test(m.url),
    ),
  );
  if (needsWork.length === 0) return items;

  const uniqueIds = [
    ...new Set(
      needsWork.flatMap((item) =>
        item.media
          .map((m) => m.redgifsId)
          .filter((id): id is string => Boolean(id)),
      ),
    ),
  ];

  const resolved = new Map<
    string,
    Awaited<ReturnType<typeof fetchRedgifsById>>
  >();

  await Promise.all(
    uniqueIds.map(async (id) => {
      const info = await fetchRedgifsById(id);
      if (info) resolved.set(id.toLowerCase(), info);
    }),
  );

  return items
    .map((item) => ({
      ...item,
      media: item.media
        .map((m) => {
          const rawId = m.redgifsId;
          const id = rawId?.toLowerCase();
          if (!id || !rawId) {
            if (isRedgifsUrl(m.url) && !/\.mp4(\?|$)/i.test(m.url)) {
              return null;
            }
            return m;
          }

          const info = resolved.get(id);
          if (!info) {
            // Repair bad poster.mp4 stubs; drop bare watch pages
            if (!isUsableRedgifsMp4(m.url)) {
              if (isRedgifsUrl(m.url) && !/\.mp4(\?|$)/i.test(m.url)) {
                return null;
              }
              const fallback = redgifsMediaUrls(rawId);
              return {
                ...m,
                url: fallback.hd,
                mp4Url: fallback.sd,
                thumbnail: m.thumbnail || fallback.poster,
              };
            }
            return m;
          }

          const hd =
            (info.hd && isUsableRedgifsMp4(info.hd) ? info.hd : null) ||
            (info.sd && isUsableRedgifsMp4(info.sd) ? info.sd : null);
          const sd =
            (info.sd && isUsableRedgifsMp4(info.sd) ? info.sd : null) || hd;
          if (!hd) return m;

          return {
            ...m,
            url: hd,
            mp4Url: sd && sd !== hd ? sd : undefined,
            thumbnail: info.poster ?? m.thumbnail,
            width: info.width ?? m.width,
            height: info.height ?? m.height,
            durationMs: info.durationMs ?? m.durationMs,
            hlsUrl: undefined,
            redgifsId: info.id || rawId,
          };
        })
        .filter((m): m is NonNullable<typeof m> => Boolean(m?.url)),
    }))
    .filter((item) => item.media.length > 0);
}

async function fetchViaSiteJson(
  context: FeedContext,
  after: string | null,
): Promise<TimelinePage> {
  const path = listingUrl(context, after);
  const url = `https://www.reddit.com${path}`;

  const page = parseListingResponse(
    await fetchJson(url, {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
      },
    }),
  );
  return {
    ...page,
    items: await enrichRedgifsItems(page.items),
  };
}

async function fetchPostsByIds(ids: string[]): Promise<FeedItem[]> {
  if (ids.length === 0) return [];

  const names = ids.map((id) => `t3_${id}`).join(",");
  const path = withQuery("/by_id/" + names + ".json", {
    raw_json: "1",
  });

  try {
    const page = parseListingResponse(
      await fetchJson(`https://www.reddit.com${path}`, {
        method: "GET",
        credentials: "include",
        headers: { Accept: "application/json" },
      }),
    );
    const byId = new Map(page.items.map((item) => [item.id, item]));
    // Preserve page order; skip non-media posts silently
    return ids
      .map((id) => byId.get(id))
      .filter((item): item is FeedItem => Boolean(item));
  } catch {
    return [];
  }
}

async function withPageSeed(
  context: FeedContext,
  after: string | null,
  page: TimelinePage,
): Promise<TimelinePage> {
  // Only seed the first page so on-screen Reddit posts lead the feed
  if (after) return page;

  const pageIds = scrapePagePostIds(PAGE_SIZE);
  if (pageIds.length === 0) return page;

  const seeded = await enrichRedgifsItems(await fetchPostsByIds(pageIds));
  if (seeded.length === 0) return page;

  const seen = new Set(seeded.map((item) => item.id));
  const rest = page.items.filter((item) => !seen.has(item.id));
  return {
    items: [...seeded, ...rest],
    bottomCursor: page.bottomCursor,
  };
}

async function fetchViaOAuth(
  context: FeedContext,
  after: string | null,
): Promise<TimelinePage> {
  const token = getOAuthToken();
  if (!token) {
    throw new TimelineError("No OAuth token available.");
  }

  const path = listingUrl(context, after);
  const url = `https://oauth.reddit.com${path}`;

  const page = parseListingResponse(
    await fetchJson(url, {
      method: "GET",
      credentials: "omit",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    }),
  );
  return {
    ...page,
    items: await enrichRedgifsItems(page.items),
  };
}

async function fetchMediaAwarePage(
  context: FeedContext,
  startCursor: string | null,
  fetchOnce: (ctx: FeedContext, after: string | null) => Promise<TimelinePage>,
): Promise<TimelinePage> {
  let cursor = startCursor;
  let guard = 0;
  const collected: TimelinePage["items"] = [];
  let lastCursor: string | null = null;

  while (guard < 5) {
    guard += 1;
    const page = await fetchOnce(context, cursor);
    collected.push(...page.items);
    lastCursor = page.bottomCursor;

    if (collected.length > 0 || !page.bottomCursor) {
      return { items: collected, bottomCursor: lastCursor };
    }
    cursor = page.bottomCursor;
  }

  return { items: collected, bottomCursor: lastCursor };
}

export async function fetchFeedTimeline(
  context: FeedContext,
  after: string | null = null,
): Promise<TimelinePage> {
  const errors: string[] = [];

  try {
    const page = await fetchMediaAwarePage(context, after, fetchViaSiteJson);
    return await withPageSeed(context, after, page);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : "Site JSON failed");
  }

  try {
    const page = await fetchMediaAwarePage(context, after, fetchViaOAuth);
    return await withPageSeed(context, after, page);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : "OAuth failed");
  }

  if (!hasRedditSession()) {
    throw new TimelineError(
      "Not signed in to Reddit. Open reddit.com and log in, then try again.",
    );
  }

  throw new TimelineError(
    `Couldn't load this feed. ${errors.filter(Boolean).join(" · ") || "Unknown error"}`,
  );
}
