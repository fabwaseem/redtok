import { DEFAULT_SORT, DEFAULT_TOP_TIME } from "./constants";
import type { FeedContext, FeedSort, TopTimeRange } from "./types";

const SORTS = new Set<FeedSort>(["hot", "new", "top", "rising", "best"]);
const TIMES = new Set<TopTimeRange>([
  "hour",
  "day",
  "week",
  "month",
  "year",
  "all",
]);

const RESERVED_ROOT = new Set([
  "login",
  "register",
  "prefs",
  "settings",
  "message",
  "messages",
  "notifications",
  "submit",
  "premium",
  "coins",
  "chat",
  "wiki",
  "help",
  "advertise",
  "jobs",
  "policies",
  "mod",
  "moderation",
  "community-style",
  "topic",
  "topics",
  "gallery",
  "media",
  "devtools",
]);

function asSort(value: string | null | undefined, fallback: FeedSort): FeedSort {
  if (!value) return fallback;
  const lower = value.toLowerCase() as FeedSort;
  return SORTS.has(lower) ? lower : fallback;
}

function asTime(value: string | null | undefined): TopTimeRange | undefined {
  if (!value) return undefined;
  const lower = value.toLowerCase() as TopTimeRange;
  return TIMES.has(lower) ? lower : undefined;
}

/** Reddit home defaults to Best; most other listings default to Hot. */
function defaultSortForKind(kind: FeedContext["kind"]): FeedSort {
  switch (kind) {
    case "home":
      return "best";
    case "user":
      return "new";
    default:
      return "hot";
  }
}

/**
 * Read the active Reddit sort from the page UI when the URL omits it
 * (e.g. home `/` showing Best).
 */
export function detectPageSort(): FeedSort | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get("sort");
    if (fromQuery) {
      const lower = fromQuery.toLowerCase() as FeedSort;
      if (SORTS.has(lower)) return lower;
    }

    const pathSort = window.location.pathname.match(
      /\/(hot|new|top|rising|best)(?:\/|$|\?)/i,
    )?.[1];
    if (pathSort) return pathSort.toLowerCase() as FeedSort;

    const selected = document.querySelector(
      '[role="menuitemradio"][aria-checked="true"], [role="menuitem"][aria-checked="true"], [role="option"][aria-selected="true"]',
    );
    const selectedLabel = selected?.textContent?.replace(/\s+/g, " ").trim().toLowerCase();
    if (selectedLabel) {
      const word = selectedLabel.match(/\b(best|hot|new|top|rising)\b/)?.[1];
      if (word) return word as FeedSort;
    }

    const triggerSelectors = [
      "shreddit-sort-dropdown button",
      "shreddit-sort-dropdown",
      '[aria-label*="Sort by" i]',
      '[aria-label*="Sort" i] button',
      "faceplate-dropdown-menu button",
      "#search-sort-select",
      'button[name="sort"]',
    ];

    for (const sel of triggerSelectors) {
      const nodes = document.querySelectorAll(sel);
      for (const el of nodes) {
        const text = (el.textContent || el.getAttribute("aria-label") || "")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
        const word = text.match(/\b(best|hot|new|top|rising)\b/)?.[1];
        if (word) return word as FeedSort;
      }
    }

    // Sort chip: button whose visible label is exactly a sort name
    for (const el of document.querySelectorAll("button")) {
      const text = el.textContent?.replace(/\s+/g, " ").trim().toLowerCase();
      if (text && SORTS.has(text as FeedSort)) {
        const inHeader =
          el.closest("header, nav, shreddit-app, faceplate-tracker") != null ||
          el.closest('[data-testid*="sort" i]') != null;
        if (inHeader || el.querySelector("svg")) return text as FeedSort;
      }
    }
  } catch {
    /* ignore DOM read errors */
  }
  return null;
}

function resolveSort(
  kind: FeedContext["kind"],
  pathSort: string | undefined,
  params: URLSearchParams,
): { sort: FeedSort; time?: TopTimeRange } {
  const fallback = defaultSortForKind(kind);
  const fromPathOrQuery = pathSort ?? params.get("sort") ?? undefined;

  // Prefer explicit URL sort; otherwise match the Reddit UI chip / Best default.
  let sort: FeedSort;
  if (fromPathOrQuery) {
    sort = asSort(fromPathOrQuery, fallback);
  } else if (typeof document !== "undefined") {
    sort = detectPageSort() ?? fallback;
  } else {
    sort = fallback;
  }

  const time =
    sort === "top"
      ? asTime(params.get("t")) ?? DEFAULT_TOP_TIME
      : asTime(params.get("t"));
  return { sort, time };
}

function parseSearch(pathname: string, params: URLSearchParams): FeedContext | null {
  const q = params.get("q")?.trim();
  if (!q) return null;

  const subMatch = pathname.match(/^\/r\/([^/]+)\/search\/?$/i);
  const { sort, time } = resolveSort("search", params.get("sort") ?? undefined, params);

  return {
    kind: "search",
    query: q,
    sort: sort === "rising" || sort === "best" ? "hot" : sort,
    time,
    subreddit: subMatch?.[1] ? decodeURIComponent(subMatch[1]) : undefined,
  };
}

function parseSubreddit(pathname: string, params: URLSearchParams): FeedContext | null {
  const comments = pathname.match(/^\/r\/([^/]+)\/comments\//i);
  if (comments?.[1]) {
    const { sort, time } = resolveSort("subreddit", undefined, params);
    return {
      kind: "subreddit",
      name: decodeURIComponent(comments[1]),
      sort,
      time,
    };
  }

  const match = pathname.match(
    /^\/r\/([^/]+)(?:\/(hot|new|top|rising|best|controversial))?\/?$/i,
  );
  if (!match?.[1]) return null;

  const name = decodeURIComponent(match[1]);
  if (name.toLowerCase() === "popular" || name.toLowerCase() === "all") {
    const kind = name.toLowerCase() as "popular" | "all";
    const { sort, time } = resolveSort(kind, match[2], params);
    return { kind, sort, time };
  }

  const { sort, time } = resolveSort("subreddit", match[2], params);
  return { kind: "subreddit", name, sort, time };
}

function parseUser(pathname: string, params: URLSearchParams): FeedContext | null {
  const multi = pathname.match(
    /^\/user\/([^/]+)\/m\/([^/]+)(?:\/(hot|new|top|rising|best))?\/?$/i,
  );
  if (multi?.[1] && multi[2]) {
    const { sort, time } = resolveSort("multireddit", multi[3], params);
    return {
      kind: "multireddit",
      user: decodeURIComponent(multi[1]),
      name: decodeURIComponent(multi[2]),
      sort,
      time,
    };
  }

  const user = pathname.match(
    /^\/(?:user|u)\/([^/]+)(?:\/(submitted|posts|comments|overview|saved|upvoted|downvoted|hidden|gilded))?(?:\/(hot|new|top|rising|best))?\/?$/i,
  );
  if (!user?.[1]) return null;

  const username = decodeURIComponent(user[1]);
  if (username === "me") return null;

  const { sort, time } = resolveSort(
    "user",
    user[3] ?? params.get("sort") ?? undefined,
    params,
  );
  return { kind: "user", username, sort, time };
}

function parseHome(pathname: string, params: URLSearchParams): FeedContext | null {
  if (
    pathname === "/" ||
    pathname === "/home" ||
    pathname === "/best" ||
    pathname === "/best/" ||
    /^\/(hot|new|top|rising|best)\/?$/i.test(pathname)
  ) {
    const pathSort = pathname.match(/^\/(hot|new|top|rising|best)\/?$/i)?.[1];
    // Reddit navigates Best to /best/?feed=home
    const forcedBest =
      params.get("feed") === "home" && (!pathSort || pathSort === "best")
        ? "best"
        : undefined;
    const { sort, time } = resolveSort(
      "home",
      forcedBest ?? pathSort,
      params,
    );
    return { kind: "home", sort, time };
  }

  if (/^\/r\/?(popular)(?:\/(hot|new|top|rising|best))?\/?$/i.test(pathname)) {
    const m = pathname.match(/^\/r\/?popular(?:\/(hot|new|top|rising|best))?\/?$/i);
    const { sort, time } = resolveSort("popular", m?.[1], params);
    return { kind: "popular", sort, time };
  }

  if (/^\/r\/?all(?:\/(hot|new|top|rising|best))?\/?$/i.test(pathname)) {
    const m = pathname.match(/^\/r\/?all(?:\/(hot|new|top|rising|best))?\/?$/i);
    const { sort, time } = resolveSort("all", m?.[1], params);
    return { kind: "all", sort, time };
  }

  return null;
}

/**
 * Resolve a feed context for the current Reddit URL.
 * Always returns a usable context — unknown pages fall back to home best.
 */
export function parseFeedContext(
  url: string | URL = window.location.href,
): FeedContext {
  try {
    const parsed = typeof url === "string" ? new URL(url) : url;
    const { pathname, searchParams } = parsed;

    const search = parseSearch(pathname, searchParams);
    if (search) return search;

    const sub = parseSubreddit(pathname, searchParams);
    if (sub) return sub;

    const user = parseUser(pathname, searchParams);
    if (user) return user;

    const home = parseHome(pathname, searchParams);
    if (home) return home;

    const first = pathname.split("/").filter(Boolean)[0]?.toLowerCase();
    if (first && RESERVED_ROOT.has(first)) {
      return { kind: "home", sort: DEFAULT_SORT };
    }

    return { kind: "home", sort: DEFAULT_SORT };
  } catch {
    return { kind: "home", sort: DEFAULT_SORT };
  }
}

/** Every Reddit page can open the feed. */
export function isRedditPage(url: string | URL = window.location.href): boolean {
  try {
    const parsed = typeof url === "string" ? new URL(url) : url;
    return /(^|\.)reddit\.com$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

export function feedContextLabel(context: FeedContext): string {
  switch (context.kind) {
    case "home":
      return "Home";
    case "popular":
      return "Popular";
    case "all":
      return "r/all";
    case "subreddit":
      return `r/${context.name}`;
    case "multireddit":
      return `u/${context.user}/m/${context.name}`;
    case "user":
      return `u/${context.username}`;
    case "search":
      return context.subreddit
        ? `r/${context.subreddit}: ${context.query}`
        : context.query;
  }
}

export function buildFeedCacheKey(context: FeedContext): string {
  const time = context.time ?? "";
  switch (context.kind) {
    case "home":
      return `home:${context.sort}:${time}`;
    case "popular":
      return `popular:${context.sort}:${time}`;
    case "all":
      return `all:${context.sort}:${time}`;
    case "subreddit":
      return `sub:${context.name.toLowerCase()}:${context.sort}:${time}`;
    case "multireddit":
      return `multi:${context.user.toLowerCase()}:${context.name.toLowerCase()}:${context.sort}:${time}`;
    case "user":
      return `user:${context.username.toLowerCase()}:${context.sort}:${time}`;
    case "search":
      return `search:${(context.subreddit ?? "").toLowerCase()}:${context.query.toLowerCase()}:${context.sort}:${time}`;
  }
}

export function withSort(
  context: FeedContext,
  sort: FeedSort,
  time?: TopTimeRange,
): FeedContext {
  const nextTime = sort === "top" ? time ?? context.time ?? DEFAULT_TOP_TIME : undefined;
  return { ...context, sort, time: nextTime } as FeedContext;
}
