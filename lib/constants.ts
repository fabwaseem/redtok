export const PAGE_SIZE = 40;
export const VIRTUAL_WINDOW = 2;

/** Home default on Reddit is Best; other surfaces fall back via feed-page. */
export const DEFAULT_SORT = "best" as const;
export const DEFAULT_TOP_TIME = "day" as const;

export const SORT_OPTIONS = ["best", "hot", "new", "top", "rising"] as const;

export const TOP_TIME_OPTIONS = [
  { id: "hour", label: "Hour" },
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "year", label: "Year" },
  { id: "all", label: "All" },
] as const;
