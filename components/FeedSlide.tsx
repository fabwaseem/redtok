import { useCallback, useState, type MouseEvent } from "react";
import {
  ArrowSquareOut,
  ArrowsIn,
  ArrowsOut,
  ChatCircle,
  CircleNotch,
  DownloadSimple,
  EyeSlash,
  ArrowFatUp,
} from "@phosphor-icons/react";
import type { FeedSlideEntry } from "@/lib/feed-slides";
import { downloadMedia } from "@/lib/download-media";
import { formatCount, formatRelativeTime, truncateText } from "./format";
import { VideoPlayer } from "./VideoPlayer";

const ACTION_ICON = 20;

interface Props {
  entry: FeedSlideEntry;
  index: number;
  active: boolean;
  muted: boolean;
  volume: number;
  isFullscreen: boolean;
  blurNsfw: boolean;
  onMutedChange: (muted: boolean) => void;
  onVolumeChange: (volume: number) => void;
  onToggleFullscreen: () => void;
}

export function FeedSlide({
  entry,
  index,
  active,
  muted,
  volume,
  isFullscreen,
  blurNsfw,
  onMutedChange,
  onVolumeChange,
  onToggleFullscreen,
}: Props) {
  const { item, media, mediaIndex, mediaCount } = entry;
  const isGifFile =
    media.type === "animated_gif" &&
    /\.gif(\?|$)/i.test(media.url) &&
    !media.hlsUrl &&
    !media.mp4Url;
  const isVideo =
    !isGifFile &&
    (media.type === "video" || media.type === "animated_gif");
  const [downloading, setDownloading] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);

  const shouldBlur = blurNsfw && (item.nsfw || item.spoiler) && !revealed;

  const handleDownload = useCallback(
    async (event: MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.stopPropagation();
      if (downloading) return;

      setDownloading(true);
      try {
        await downloadMedia(
          media.mp4Url || media.url,
          `${item.subreddit}-${item.id}-${mediaIndex + 1}`,
          media.type,
        );
      } catch {
        /* keep feed open */
      } finally {
        setDownloading(false);
      }
    },
    [
      downloading,
      item.id,
      item.subreddit,
      media.url,
      media.mp4Url,
      media.type,
      mediaIndex,
    ],
  );

  const handleFullscreen = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.stopPropagation();
      onToggleFullscreen();
    },
    [onToggleFullscreen],
  );

  return (
    <article
      className={`rt-slide${isVideo ? (controlsVisible ? " chrome-controls" : " chrome-meta") : ""}`}
      data-active={active}
      data-index={index}
      data-has-video={isVideo ? "true" : undefined}
    >
      <div className={`rt-media${shouldBlur ? " is-blurred" : ""}`}>
        <div className="rt-media-inner">
          {isVideo ? (
            <VideoPlayer
              src={media.url}
              hlsUrl={media.hlsUrl}
              mp4Url={media.mp4Url}
              poster={media.thumbnail}
              active={active && !shouldBlur}
              muted={muted}
              volume={volume}
              onMutedChange={onMutedChange}
              onVolumeChange={onVolumeChange}
              onControlsVisibleChange={setControlsVisible}
            />
          ) : (
            <img
              key={media.url}
              className="rt-media-el"
              src={media.url}
              alt=""
              loading={active ? "eager" : "lazy"}
              draggable={false}
            />
          )}
        </div>

        {shouldBlur && (
          <button
            type="button"
            className="rt-nsfw-veil"
            onClick={() => setRevealed(true)}
          >
            <EyeSlash size={28} weight="bold" />
            <span>{item.nsfw ? "NSFW" : "Spoiler"}</span>
            <span className="rt-nsfw-hint">Tap to reveal</span>
          </button>
        )}
      </div>

      {mediaCount > 1 && (
        <div className="rt-media-badge">
          {mediaIndex + 1} / {mediaCount}
        </div>
      )}

      {(item.nsfw || item.spoiler) && !shouldBlur && (
        <div className="rt-flag-badge">
          {item.nsfw ? "NSFW" : "Spoiler"}
        </div>
      )}

      <div className="rt-gradient" />

      <aside className="rt-actions">
        <a
          className="rt-action"
          href={item.postUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open on Reddit"
          title="Open on Reddit"
        >
          <span className="rt-action-icon">
            <ArrowSquareOut size={ACTION_ICON} weight="bold" />
          </span>
        </a>

        <button
          type="button"
          className="rt-action rt-action-btn"
          onClick={(e) => void handleDownload(e)}
          disabled={downloading}
          aria-label="Download media"
          title="Save"
        >
          <span className="rt-action-icon">
            {downloading ? (
              <CircleNotch
                size={ACTION_ICON}
                weight="bold"
                className="rt-spin-icon"
              />
            ) : (
              <DownloadSimple size={ACTION_ICON} weight="bold" />
            )}
          </span>
        </button>

        <button
          type="button"
          className="rt-action rt-action-btn"
          onClick={handleFullscreen}
          aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
        >
          <span className="rt-action-icon">
            {isFullscreen ? (
              <ArrowsIn size={ACTION_ICON} weight="bold" />
            ) : (
              <ArrowsOut size={ACTION_ICON} weight="bold" />
            )}
          </span>
        </button>

        <div className="rt-action rt-action-stat" aria-label="Score">
          <span className="rt-action-icon">
            <ArrowFatUp size={ACTION_ICON} weight="fill" />
          </span>
          <span className="rt-action-count">{formatCount(item.stats.score)}</span>
        </div>

        <div className="rt-action rt-action-stat" aria-label="Comments">
          <span className="rt-action-icon">
            <ChatCircle size={ACTION_ICON} weight="fill" />
          </span>
          <span className="rt-action-count">
            {formatCount(item.stats.comments)}
          </span>
        </div>
      </aside>

      <footer className="rt-meta">
        <div className="rt-meta-row">
          <a
            className="rt-subreddit"
            href={`https://www.reddit.com/r/${encodeURIComponent(item.subreddit)}/`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {item.subredditPrefixed}
          </a>
          {item.flair && <span className="rt-flair">{item.flair}</span>}
          <span className="rt-time">{formatRelativeTime(item.createdAt)}</span>
        </div>
        <a
          className="rt-user"
          href={item.author.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className="rt-user-handle">u/{item.author.name}</span>
        </a>
        <p className="rt-text">{truncateText(item.title)}</p>
      </footer>
    </article>
  );
}
