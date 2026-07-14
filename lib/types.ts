export type MediaType = "photo" | "video" | "animated_gif";

export type FeedSort = "hot" | "new" | "top" | "rising" | "best";

export type TopTimeRange =
  | "hour"
  | "day"
  | "week"
  | "month"
  | "year"
  | "all";

export interface FeedMedia {
  id: string;
  type: MediaType;
  /** Preferred playback URL (HLS when available, else progressive MP4) */
  url: string;
  thumbnail: string;
  width: number;
  height: number;
  durationMs?: number;
  /** HLS playlist — preferred for Reddit native video (includes audio) */
  hlsUrl?: string;
  /** Progressive MP4 fallback for browsers / when HLS fails */
  mp4Url?: string;
  /** RedGifs id for API HD resolution */
  redgifsId?: string;
}

export interface FeedAuthor {
  name: string;
  avatar: string;
  profileUrl: string;
}

export interface FeedItem {
  id: string;
  fullname: string;
  title: string;
  selftext: string;
  createdAt: string;
  author: FeedAuthor;
  subreddit: string;
  subredditPrefixed: string;
  flair?: string;
  nsfw: boolean;
  spoiler: boolean;
  media: FeedMedia[];
  stats: {
    score: number;
    comments: number;
    upvoteRatio: number;
  };
  postUrl: string;
}

export interface TimelinePage {
  items: FeedItem[];
  bottomCursor: string | null;
}

export type FeedContext =
  | {
      kind: "home";
      sort: FeedSort;
      time?: TopTimeRange;
    }
  | {
      kind: "popular";
      sort: FeedSort;
      time?: TopTimeRange;
    }
  | {
      kind: "all";
      sort: FeedSort;
      time?: TopTimeRange;
    }
  | {
      kind: "subreddit";
      name: string;
      sort: FeedSort;
      time?: TopTimeRange;
    }
  | {
      kind: "multireddit";
      user: string;
      name: string;
      sort: FeedSort;
      time?: TopTimeRange;
    }
  | {
      kind: "user";
      username: string;
      sort: FeedSort;
      time?: TopTimeRange;
    }
  | {
      kind: "search";
      query: string;
      sort: FeedSort;
      time?: TopTimeRange;
      subreddit?: string;
    };
