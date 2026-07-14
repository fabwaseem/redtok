import { PAGE_SIZE } from "./constants";
import { getOAuthToken, hasRedditSession } from "./auth";
import { parseFeedContext } from "./feed-page";
import { parseListingResponse } from "./parser";
import type { FeedContext, TimelinePage } from "./types";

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
  const sort = context.sort === "best" ? "best" : context.sort;

  switch (context.kind) {
    case "home":
      return sort === "best" ? `/.json` : `/${sort}.json`;
    case "popular":
      return `/r/popular/${sort}.json`;
    case "all":
      return `/r/all/${sort}.json`;
    case "subreddit":
      return `/r/${encodeURIComponent(context.name)}/${sort}.json`;
    case "multireddit":
      return `/user/${encodeURIComponent(context.user)}/m/${encodeURIComponent(context.name)}/${sort}.json`;
    case "user":
      return `/user/${encodeURIComponent(context.username)}/submitted.json`;
    case "search": {
      const base = context.subreddit
        ? `/r/${encodeURIComponent(context.subreddit)}/search.json`
        : `/search.json`;
      const params = new URLSearchParams({
        q: context.query,
        sort: context.sort === "rising" ? "relevance" : context.sort,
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
  if (context.kind === "user") {
    params.sort = context.sort === "rising" ? "new" : context.sort;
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
    // Sometimes HTML challenge pages sneak through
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

async function fetchViaSiteJson(
  context: FeedContext,
  after: string | null,
): Promise<TimelinePage> {
  const path = listingUrl(context, after);
  const url = `https://www.reddit.com${path}`;

  return parseListingResponse(
    await fetchJson(url, {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
      },
    }),
  );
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

  return parseListingResponse(
    await fetchJson(url, {
      method: "GET",
      credentials: "omit",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    }),
  );
}

/**
 * Chain pages until we accumulate media items or run out of cursors.
 * Listings often mix text posts; auto-skip empty media pages.
 */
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
    return await fetchMediaAwarePage(context, after, fetchViaSiteJson);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : "Site JSON failed");
  }

  try {
    return await fetchMediaAwarePage(context, after, fetchViaOAuth);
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
