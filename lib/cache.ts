import { CACHE_TTL_MS } from "./constants";
import type { FeedContext, FeedItem } from "./types";

const CACHE_PREFIX = "redtok-feed:";

export interface CachedFeed {
  context: FeedContext;
  items: FeedItem[];
  cursor: string | null;
  hasMore: boolean;
  activeIndex: number;
  savedAt: number;
}

export async function loadFeedCache(key: string): Promise<CachedFeed | null> {
  try {
    const storageKey = CACHE_PREFIX + key;
    const result = await browser.storage.local.get(storageKey);
    const cached = result[storageKey] as CachedFeed | undefined;
    if (!cached?.items?.length) return null;
    if (Date.now() - cached.savedAt > CACHE_TTL_MS) {
      await browser.storage.local.remove(storageKey);
      return null;
    }
    return cached;
  } catch {
    return null;
  }
}

export async function saveFeedCache(
  key: string,
  data: Omit<CachedFeed, "savedAt">,
): Promise<void> {
  try {
    if (data.items.length === 0) return;
    // Cap cache size so storage stays lean
    const items = data.items.slice(0, 80);
    await browser.storage.local.set({
      [CACHE_PREFIX + key]: {
        ...data,
        items,
        savedAt: Date.now(),
      } satisfies CachedFeed,
    });
  } catch {
    /* quota / private mode */
  }
}

export async function clearFeedCache(key?: string): Promise<void> {
  try {
    if (key) {
      await browser.storage.local.remove(CACHE_PREFIX + key);
      return;
    }
    const all = await browser.storage.local.get(null);
    const keys = Object.keys(all).filter((k) => k.startsWith(CACHE_PREFIX));
    if (keys.length) await browser.storage.local.remove(keys);
  } catch {
    /* ignore */
  }
}
