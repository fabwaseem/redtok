import type { FeedItem, FeedMedia } from "./types";

export interface FeedSlideEntry {
  key: string;
  item: FeedItem;
  media: FeedMedia;
  mediaIndex: number;
  mediaCount: number;
}

export function dedupeMedia(media: FeedMedia[]): FeedMedia[] {
  const seen = new Set<string>();
  return media.filter((entry) => {
    const token = entry.url || entry.id;
    if (seen.has(token)) return false;
    seen.add(token);
    return true;
  });
}

export function expandFeedItems(items: FeedItem[]): FeedSlideEntry[] {
  return items.flatMap((item) => {
    const media = dedupeMedia(item.media);
    return media.map((entry, mediaIndex) => ({
      key: `${item.id}-${entry.id}`,
      item,
      media: entry,
      mediaIndex,
      mediaCount: media.length,
    }));
  });
}
