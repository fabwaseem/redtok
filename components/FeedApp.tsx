import { Fire, ClockCountdown, ChartLineUp, TrendUp, X } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BrandIcon } from "@/components/BrandIcon";
import { FeedSlide } from "@/components/FeedSlide";
import { fetchFeedTimeline, parseFeedQuery, TimelineError } from "@/lib/api";
import { loadFeedCache, saveFeedCache } from "@/lib/cache";
import { DEFAULT_TOP_TIME, SORT_OPTIONS, TOP_TIME_OPTIONS, VIRTUAL_WINDOW } from "@/lib/constants";
import {
  buildFeedCacheKey,
  feedContextLabel,
  withSort,
} from "@/lib/feed-page";
import {
  findActiveSlideIndex,
  scrollToSlideIndex,
  snapToNearestSlideIfNeeded,
} from "@/lib/feed-scroll";
import { expandFeedItems } from "@/lib/feed-slides";
import { isNsfwBlurEnabled } from "@/lib/settings";
import type { FeedItem, FeedSort, TopTimeRange } from "@/lib/types";
import "@/styles/feed.css";

const SORT_META: Record<
  (typeof SORT_OPTIONS)[number],
  { label: string; Icon: typeof Fire }
> = {
  hot: { label: "Hot", Icon: Fire },
  new: { label: "New", Icon: ClockCountdown },
  top: { label: "Top", Icon: ChartLineUp },
  rising: { label: "Rising", Icon: TrendUp },
};

interface Props {
  onClose: () => void;
}

export function FeedApp({ onClose }: Props) {
  const pageKey = `${window.location.pathname}${window.location.search}`;
  const baseContext = useMemo(() => parseFeedQuery(), [pageKey]);

  const [sort, setSort] = useState<FeedSort>(() => baseContext.sort);
  const [topTime, setTopTime] = useState<TopTimeRange>(
    () => baseContext.time ?? DEFAULT_TOP_TIME,
  );

  const feedContext = useMemo(
    () => withSort(baseContext, sort, topTime),
    [baseContext, sort, topTime],
  );

  const cacheKey = buildFeedCacheKey(feedContext);
  const feedContextRef = useRef(feedContext);
  feedContextRef.current = feedContext;

  useEffect(() => {
    setSort(baseContext.sort);
    if (baseContext.time) setTopTime(baseContext.time);
  }, [baseContext]);

  const [items, setItems] = useState<FeedItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [cacheReady, setCacheReady] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [blurNsfw, setBlurNsfw] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const seenIds = useRef(new Set<string>());
  const loadingRef = useRef(false);
  const activeIndexRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);
  const hydratedKeyRef = useRef<string | null>(null);
  const stateRef = useRef({
    items,
    cursor,
    hasMore,
    activeIndex,
    feedContext,
  });
  stateRef.current = { items, cursor, hasMore, activeIndex, feedContext };
  activeIndexRef.current = activeIndex;

  const slides = useMemo(() => expandFeedItems(items), [items]);

  const visibleRange = useMemo(() => {
    const start = Math.max(0, activeIndex - VIRTUAL_WINDOW);
    const end = Math.min(slides.length - 1, activeIndex + VIRTUAL_WINDOW);
    return { start, end };
  }, [activeIndex, slides.length]);

  useEffect(() => {
    void isNsfwBlurEnabled().then(setBlurNsfw);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = shellRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      /* unsupported */
    }
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === shellRef.current);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const loadPageRef = useRef<
    (nextCursor?: string | null, append?: boolean) => Promise<void>
  >(async () => {});

  const loadPage = useCallback(
    async (nextCursor?: string | null, append = false) => {
      const resolved = feedContextRef.current;
      if (!resolved || loadingRef.current) return;
      loadingRef.current = true;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const page = await fetchFeedTimeline(resolved, nextCursor ?? null);

        const fresh = page.items.filter((item) => !seenIds.current.has(item.id));
        fresh.forEach((item) => seenIds.current.add(item.id));

        setItems((prev) => (append ? [...prev, ...fresh] : fresh));
        setCursor(page.bottomCursor);
        setHasMore(
          !!page.bottomCursor &&
            (!append || fresh.length > 0 || page.items.length > 0),
        );

        if (!append && fresh.length === 0 && page.items.length === 0) {
          setError("No media posts found in this feed.");
        } else if (!append && fresh.length === 0 && page.bottomCursor) {
          queueMicrotask(() => {
            void loadPageRef.current(page.bottomCursor, true);
          });
        }
      } catch (err) {
        const message =
          err instanceof TimelineError
            ? err.message
            : "Failed to load timeline.";
        setError(message);
      } finally {
        setLoading(false);
        setLoadingMore(false);
        loadingRef.current = false;
      }
    },
    [],
  );

  loadPageRef.current = loadPage;

  // Hydrate from cache, then refresh
  useEffect(() => {
    if (hydratedKeyRef.current === cacheKey) return;

    let cancelled = false;
    setCacheReady(false);
    setLoading(true);
    setError(null);

    void (async () => {
      const cached = await loadFeedCache(cacheKey);
      if (cancelled) return;

      seenIds.current.clear();
      if (cached?.items.length) {
        cached.items.forEach((item) => seenIds.current.add(item.id));
        setItems(cached.items);
        setCursor(cached.cursor);
        setHasMore(cached.hasMore);
        setActiveIndex(cached.activeIndex);
        setLoading(false);
      } else {
        setItems([]);
        setCursor(null);
        setActiveIndex(0);
        setHasMore(true);
      }

      hydratedKeyRef.current = cacheKey;
      setCacheReady(true);

      // Always refresh in background for freshness
      if (!cached?.items.length) {
        loadPageRef.current(null, false);
      } else {
        // Soft refresh without wiping UI
        void (async () => {
          try {
            const page = await fetchFeedTimeline(
              feedContextRef.current,
              null,
            );
            if (cancelled) return;
            seenIds.current.clear();
            page.items.forEach((item) => seenIds.current.add(item.id));
            setItems(page.items);
            setCursor(page.bottomCursor);
            setHasMore(!!page.bottomCursor);
          } catch {
            /* keep cache */
          }
        })();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cacheKey]);

  // Persist cache
  useEffect(() => {
    if (!cacheReady || hydratedKeyRef.current !== cacheKey) return;
    if (items.length === 0 && !error) return;

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      const ctx = feedContextRef.current;
      void saveFeedCache(cacheKey, {
        context: ctx,
        items: stateRef.current.items,
        cursor: stateRef.current.cursor,
        hasMore: stateRef.current.hasMore,
        activeIndex: stateRef.current.activeIndex,
      });
    }, 400);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [items, cursor, hasMore, activeIndex, cacheKey, cacheReady, error]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const s = stateRef.current;
      if (!s.items.length) return;
      void saveFeedCache(buildFeedCacheKey(s.feedContext), {
        context: s.feedContext,
        items: s.items,
        cursor: s.cursor,
        hasMore: s.hasMore,
        activeIndex: s.activeIndex,
      });
    };
  }, []);

  useEffect(() => {
    if (
      slides.length > 0 &&
      activeIndex >= slides.length - 5 &&
      hasMore &&
      cursor &&
      !loadingRef.current
    ) {
      void loadPage(cursor, true);
    }
  }, [activeIndex, slides.length, hasMore, cursor, loadPage]);

  const scrollToSlide = useCallback((index: number) => {
    const root = containerRef.current;
    if (!root) return;
    scrollToSlideIndex(root, index, "smooth");
  }, []);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || slides.length === 0) return;

    let rafId = 0;
    let snapTimer = 0;

    const syncActive = () => {
      rafId = 0;
      const idx = findActiveSlideIndex(root);
      setActiveIndex((prev) => (prev !== idx ? idx : prev));
    };

    const onScrollEnd = () => {
      snapToNearestSlideIfNeeded(root);
      syncActive();
    };

    const onScroll = () => {
      if (!rafId) rafId = requestAnimationFrame(syncActive);
      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(onScrollEnd, 150);
    };

    root.addEventListener("scroll", onScroll, { passive: true });
    if ("onscrollend" in root) {
      root.addEventListener("scrollend", onScrollEnd);
    }
    syncActive();

    return () => {
      root.removeEventListener("scroll", onScroll);
      if ("onscrollend" in root) {
        root.removeEventListener("scrollend", onScrollEnd);
      }
      if (rafId) cancelAnimationFrame(rafId);
      window.clearTimeout(snapTimer);
    };
  }, [slides.length]);

  useEffect(() => {
    const root = containerRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting && hasMore && cursor && !loadingRef.current) {
          void loadPage(cursor, true);
        }
      },
      { root, threshold: 0, rootMargin: "600px 0px 600px 0px" },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [cursor, hasMore, loadPage, slides.length]);

  useEffect(() => {
    const activeSlide = slides[activeIndex];
    const activeIsVideo =
      activeSlide?.media.type === "video" ||
      activeSlide?.media.type === "animated_gif";

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "j" || e.key === "ArrowDown") {
        if (e.key === "ArrowDown" && activeIsVideo) return;
        e.preventDefault();
        const next = Math.min(activeIndex + 1, slides.length - 1);
        setActiveIndex(next);
        scrollToSlide(next);
      } else if (e.key === "k" || e.key === "ArrowUp") {
        if (e.key === "ArrowUp" && activeIsVideo) return;
        e.preventDefault();
        const prev = Math.max(activeIndex - 1, 0);
        setActiveIndex(prev);
        scrollToSlide(prev);
      } else if (e.key === "Escape") {
        if (document.fullscreenElement === shellRef.current) {
          void document.exitFullscreen();
        } else {
          onClose();
        }
      } else if ((e.key === "m" || e.key === "M") && !activeIsVideo) {
        setMuted((m) => !m);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slides, activeIndex, onClose, scrollToSlide]);

  return (
    <div ref={shellRef} className="rt-shell">
      <header className="rt-header">
        <div className="rt-header-left">
          <BrandIcon size={24} className="rt-brand-icon" />
          <span className="rt-logo">Redtok</span>
          <span className="rt-query">{feedContextLabel(feedContext)}</span>
        </div>

        <div className="rt-header-right">
          <div className="rt-tabs" role="tablist" aria-label="Sort">
            {SORT_OPTIONS.map((option) => {
              const meta = SORT_META[option];
              const Icon = meta.Icon;
              const active = sort === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`rt-tab${active ? " active" : ""}`}
                  onClick={() => setSort(option)}
                  title={meta.label}
                >
                  <Icon size={14} weight={active ? "fill" : "bold"} />
                  <span className="rt-tab-label">{meta.label}</span>
                </button>
              );
            })}
          </div>
          {sort === "top" && (
            <div className="rt-time-tabs" role="tablist" aria-label="Time range">
              {TOP_TIME_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={topTime === option.id}
                  className={`rt-tab rt-tab-sm${topTime === option.id ? " active" : ""}`}
                  onClick={() => setTopTime(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="rt-close"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }}
            aria-label="Close"
          >
            <X size={16} weight="bold" />
          </button>
        </div>
      </header>

      {loading && items.length === 0 ? (
        <div className="rt-state">
          <div className="rt-spinner" />
          <p className="rt-state-label">Loading media</p>
        </div>
      ) : error && items.length === 0 ? (
        <div className="rt-state error">
          <p>{error}</p>
          <button
            type="button"
            className="rt-retry"
            onClick={() => {
              loadPage(null, false);
            }}
          >
            Retry
          </button>
        </div>
      ) : slides.length === 0 ? (
        <div className="rt-state">No media posts in this feed.</div>
      ) : (
        <div ref={containerRef} className="rt-feed">
          {slides.map((entry, index) => {
            const inWindow =
              index >= visibleRange.start && index <= visibleRange.end;
            if (!inWindow) {
              return (
                <div
                  key={entry.key}
                  className="rt-slide rt-slide-spacer"
                  data-index={index}
                  aria-hidden
                />
              );
            }
            return (
              <FeedSlide
                key={entry.key}
                entry={entry}
                index={index}
                active={index === activeIndex}
                muted={muted}
                volume={volume}
                isFullscreen={isFullscreen}
                blurNsfw={blurNsfw}
                onMutedChange={setMuted}
                onVolumeChange={setVolume}
                onToggleFullscreen={() => void toggleFullscreen()}
              />
            );
          })}
          <div ref={sentinelRef} className="rt-feed-sentinel" aria-hidden />
          {!hasMore && slides.length > 0 && (
            <div className="rt-feed-end">End of feed</div>
          )}
          {loadingMore && (
            <div className="rt-load-pill" aria-live="polite">
              <div className="rt-spinner tiny" />
              Loading more
            </div>
          )}
        </div>
      )}
    </div>
  );
}
