/** Scrape post IDs currently rendered on the Reddit page (same order as the UI). */

const COMMENT_ID =
  /\/(?:r\/[^/]+\/)?comments\/([a-z0-9]+)(?:\/|$)/i;

function pushId(ids: string[], seen: Set<string>, raw: string | null | undefined) {
  if (!raw) return;
  const id = raw.replace(/^t3_/i, "").trim();
  if (!/^[a-z0-9]+$/i.test(id) || seen.has(id)) return;
  seen.add(id);
  ids.push(id);
}

/**
 * Visible home/subreddit post IDs in feed order.
 * Used so Best (and other sorts) open with the same posts as the Reddit page.
 */
export function scrapePagePostIds(limit = 40): string[] {
  if (typeof document === "undefined") return [];

  const ids: string[] = [];
  const seen = new Set<string>();

  const shredditPosts = document.querySelectorAll("shreddit-post");
  for (const el of shredditPosts) {
    pushId(
      ids,
      seen,
      el.getAttribute("id") ||
        el.getAttribute("thingid") ||
        el.getAttribute("data-fullname") ||
        el.getAttribute("post-id"),
    );
    if (ids.length >= limit) return ids;
  }

  const articles = document.querySelectorAll(
    'article[id^="t3_"], div[id^="t3_"], [data-testid="post-container"]',
  );
  for (const el of articles) {
    pushId(ids, seen, el.id || el.getAttribute("data-fullname"));
    if (ids.length >= limit) return ids;
  }

  // Permalink fallbacks preserve approximate page order
  const links = document.querySelectorAll('a[href*="/comments/"]');
  for (const link of links) {
    try {
      const href = (link as HTMLAnchorElement).href;
      const path = new URL(href, window.location.origin).pathname;
      const match = path.match(COMMENT_ID);
      pushId(ids, seen, match?.[1]);
      if (ids.length >= limit) return ids;
    } catch {
      /* ignore bad hrefs */
    }
  }

  return ids;
}
