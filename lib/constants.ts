export const PAGE_SIZE = 40;
export const CACHE_TTL_MS = 1000 * 60 * 30;
export const VIRTUAL_WINDOW = 2;

export const DEFAULT_SORT = "hot" as const;
export const DEFAULT_TOP_TIME = "day" as const;

export const SORT_OPTIONS = ["hot", "new", "top", "rising"] as const;

export const TOP_TIME_OPTIONS = [
  { id: "hour", label: "Hour" },
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "year", label: "Year" },
  { id: "all", label: "All" },
] as const;
