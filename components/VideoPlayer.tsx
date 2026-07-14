import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Pause,
  Play,
  SpeakerHigh,
  SpeakerLow,
  SpeakerSlash,
} from "@phosphor-icons/react";
import Hls from "hls.js";
import {
  fetchMediaBlobViaExtension,
  shouldProxyMediaAsBlob,
} from "@/lib/extension-media";
import { formatVideoTime } from "./format";

const CONTROLS_HIDE_MS = 2400;
const SEEK_STEP = 10;
const ICON = 22;
const ICON_CENTER = 56;

interface Props {
  src: string;
  hlsUrl?: string;
  mp4Url?: string;
  poster?: string;
  active: boolean;
  muted: boolean;
  volume: number;
  onMutedChange: (muted: boolean) => void;
  onVolumeChange: (volume: number) => void;
  /** true = player dock up / meta hidden; false = meta up / dock hidden */
  onControlsVisibleChange?: (visible: boolean) => void;
}

function isHls(url: string): boolean {
  return /\.m3u8(\?|$)/i.test(url);
}

function pickInitialSrc(src: string, hlsUrl?: string, mp4Url?: string): string {
  if (hlsUrl && isHls(hlsUrl)) return hlsUrl;
  if (
    src &&
    !/redgifs\.com\/(?:watch|ifr)\//i.test(src) &&
    !/-(?:poster|thumbnail|thumb)\.mp4(\?|$)/i.test(src)
  ) {
    return src;
  }
  if (mp4Url && !/-(?:poster|thumbnail|thumb)\.mp4(\?|$)/i.test(mp4Url)) {
    return mp4Url;
  }
  if (mp4Url) return mp4Url;
  return src;
}

export function VideoPlayer({
  src,
  hlsUrl,
  mp4Url,
  poster,
  active,
  muted,
  volume,
  onMutedChange,
  onVolumeChange,
  onControlsVisibleChange,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scrubRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const triedFallbackRef = useRef(false);
  const scrubbingRef = useRef(false);
  const blobUrlRef = useRef<string | null>(null);
  const remoteSrcRef = useRef<string>("");

  const [activeSrc, setActiveSrc] = useState("");
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const [volOpen, setVolOpen] = useState(false);
  const [loadToken, setLoadToken] = useState(0);

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const effectiveMuted = muted || volume === 0;

  const destroyHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  const setChrome = useCallback(
    (visible: boolean) => {
      setControlsVisible(visible);
      onControlsVisibleChange?.(visible);
    },
    [onControlsVisibleChange],
  );

  const bumpControls = useCallback(() => {
    setChrome(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (scrubbingRef.current) return;
      setChrome(false);
    }, CONTROLS_HIDE_MS);
  }, [setChrome]);

  useEffect(() => {
    let cancelled = false;
    const preferred = pickInitialSrc(src, hlsUrl, mp4Url);
    triedFallbackRef.current = false;
    setFailed(false);
    setCurrentTime(0);
    setDuration(0);
    setBuffering(true);

    const revokeBlob = () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };

    void (async () => {
      revokeBlob();
      remoteSrcRef.current = preferred;

      if (!preferred) {
        if (!cancelled) {
          setActiveSrc("");
          setBuffering(false);
          setFailed(true);
        }
        return;
      }

      // Reddit CSP blocks media.redgifs.com — fetch via background → blob:
      if (shouldProxyMediaAsBlob(preferred) && !preferred.startsWith("blob:")) {
        const blobUrl = await fetchMediaBlobViaExtension(preferred);
        if (cancelled) {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          return;
        }
        if (!blobUrl) {
          // Try SD / alternate mp4
          const alt =
            mp4Url && mp4Url !== preferred
              ? mp4Url
              : src && src !== preferred
                ? src
                : null;
          if (alt && shouldProxyMediaAsBlob(alt) && !triedFallbackRef.current) {
            triedFallbackRef.current = true;
            const altBlob = await fetchMediaBlobViaExtension(alt);
            if (cancelled) {
              if (altBlob) URL.revokeObjectURL(altBlob);
              return;
            }
            if (altBlob) {
              blobUrlRef.current = altBlob;
              remoteSrcRef.current = alt;
              setActiveSrc(altBlob);
              setBuffering(false);
              return;
            }
          }
          setActiveSrc("");
          setBuffering(false);
          setFailed(true);
          return;
        }
        blobUrlRef.current = blobUrl;
        setActiveSrc(blobUrl);
        setBuffering(false);
        return;
      }

      setActiveSrc(preferred);
      setBuffering(false);
    })();

    return () => {
      cancelled = true;
      revokeBlob();
    };
  }, [src, hlsUrl, mp4Url, loadToken]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeSrc) return;

    destroyHls();
    setFailed(false);

    if (isHls(activeSrc) && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 30,
      });
      hlsRef.current = hls;
      hls.loadSource(activeSrc);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (!active) return;
        video.muted = effectiveMuted;
        video.volume = volume;
        void video.play().catch(() => undefined);
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal) return;
        const fallback =
          mp4Url && mp4Url !== remoteSrcRef.current
            ? mp4Url
            : src && src !== remoteSrcRef.current && !isHls(src)
              ? src
              : null;
        if (fallback && !triedFallbackRef.current) {
          triedFallbackRef.current = true;
          destroyHls();
          void (async () => {
            if (shouldProxyMediaAsBlob(fallback)) {
              const blobUrl = await fetchMediaBlobViaExtension(fallback);
              if (blobUrl) {
                if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
                blobUrlRef.current = blobUrl;
                remoteSrcRef.current = fallback;
                setActiveSrc(blobUrl);
                return;
              }
            }
            remoteSrcRef.current = fallback;
            setActiveSrc(fallback);
          })();
          return;
        }
        setFailed(true);
        destroyHls();
      });
      return () => destroyHls();
    }

    video.src = activeSrc;
    if (active) {
      video.muted = effectiveMuted;
      video.volume = volume;
      void video.play().catch(() => setPlaying(false));
    }

    return () => destroyHls();
  }, [
    activeSrc,
    active,
    destroyHls,
    mp4Url,
    src,
    effectiveMuted,
    volume,
  ]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!active) {
      video.pause();
      setChrome(false);
      return;
    }

    if (!activeSrc) return;

    video.muted = effectiveMuted;
    video.volume = volume;
    video.currentTime = 0;
    setCurrentTime(0);
    setChrome(false);

    // Don't wait for readyState >= 2 — preload=metadata can deadlock
    // waiting for loadeddata that only comes after play starts.
    const tryPlay = () => {
      void video.play().catch(() => setPlaying(false));
    };
    tryPlay();
    video.addEventListener("canplay", tryPlay, { once: true });
    return () => video.removeEventListener("canplay", tryPlay);
  }, [active, activeSrc, setChrome, effectiveMuted, volume]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = effectiveMuted;
  }, [volume, effectiveMuted]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onWaiting = () => setBuffering(true);
    const onPlaying = () => setBuffering(false);
    const onTime = () => {
      if (!scrubbingRef.current) setCurrentTime(video.currentTime);
    };
    const onMeta = () => setDuration(video.duration || 0);
    const onError = () => {
      const fallback =
        mp4Url && remoteSrcRef.current !== mp4Url
          ? mp4Url
          : src && remoteSrcRef.current !== src && !isHls(src)
            ? src
            : null;
      if (fallback && !triedFallbackRef.current) {
        triedFallbackRef.current = true;
        destroyHls();
        void (async () => {
          if (shouldProxyMediaAsBlob(fallback)) {
            const blobUrl = await fetchMediaBlobViaExtension(fallback);
            if (blobUrl) {
              if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
              blobUrlRef.current = blobUrl;
              remoteSrcRef.current = fallback;
              setActiveSrc(blobUrl);
              return;
            }
          }
          remoteSrcRef.current = fallback;
          setActiveSrc(fallback);
        })();
        return;
      }
      setFailed(true);
      setPlaying(false);
    };

    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("canplay", onPlaying);
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("durationchange", onMeta);
    video.addEventListener("loadedmetadata", onMeta);
    video.addEventListener("error", onError);

    return () => {
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("canplay", onPlaying);
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("durationchange", onMeta);
      video.removeEventListener("loadedmetadata", onMeta);
      video.removeEventListener("error", onError);
    };
  }, [activeSrc, destroyHls, mp4Url, src]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const togglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    bumpControls();
    if (video.paused) {
      try {
        await video.play();
      } catch {
        /* autoplay blocked */
      }
    } else {
      video.pause();
    }
  }, [bumpControls]);

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      video.currentTime = Math.min(
        Math.max(0, video.currentTime + delta),
        video.duration,
      );
      bumpControls();
    },
    [bumpControls],
  );

  const seekToClientX = useCallback((clientX: number) => {
    const track = scrubRef.current;
    const video = videoRef.current;
    if (!track || !video || !Number.isFinite(video.duration)) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    video.currentTime = ratio * video.duration;
    setCurrentTime(video.currentTime);
  }, []);

  const onScrubPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      scrubbingRef.current = true;
      bumpControls();
      e.currentTarget.setPointerCapture(e.pointerId);
      seekToClientX(e.clientX);
    },
    [bumpControls, seekToClientX],
  );

  const onScrubPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!scrubbingRef.current) return;
      seekToClientX(e.clientX);
    },
    [seekToClientX],
  );

  const onScrubPointerUp = useCallback(() => {
    scrubbingRef.current = false;
    bumpControls();
  }, [bumpControls]);

  const toggleMute = useCallback(() => {
    onMutedChange(!effectiveMuted);
    bumpControls();
  }, [bumpControls, effectiveMuted, onMutedChange]);

  const handleVolume = useCallback(
    (next: number) => {
      const clamped = Math.min(1, Math.max(0, next));
      onVolumeChange(clamped);
      if (clamped > 0 && muted) onMutedChange(false);
      if (clamped === 0) onMutedChange(true);
      bumpControls();
    },
    [bumpControls, muted, onMutedChange, onVolumeChange],
  );

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        void togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekBy(-SEEK_STEP);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekBy(SEEK_STEP);
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        toggleMute();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        handleVolume(volume + 0.1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        handleVolume(volume - 0.1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, handleVolume, seekBy, toggleMute, togglePlay, volume]);

  const onVolPointer = useCallback(
    (clientY: number, track: HTMLElement) => {
      const rect = track.getBoundingClientRect();
      const ratio = 1 - Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      handleVolume(ratio);
    },
    [handleVolume],
  );

  const onSurfaceClick = (e: MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    if (ratio < 0.28) {
      seekBy(-SEEK_STEP);
      return;
    }
    if (ratio > 0.72) {
      seekBy(SEEK_STEP);
      return;
    }
    void togglePlay();
  };

  const VolumeIcon =
    effectiveMuted || volume === 0
      ? SpeakerSlash
      : volume < 0.5
        ? SpeakerLow
        : SpeakerHigh;

  const volumeLevel = effectiveMuted ? 0 : volume;

  return (
    <div
      className={`rt-player${controlsVisible ? " is-chrome" : ""}${playing ? " is-playing" : " is-paused"}`}
      onMouseMove={bumpControls}
      onPointerDown={bumpControls}
    >
      <video
        ref={videoRef}
        className="rt-media-el"
        poster={poster}
        playsInline
        loop
        muted={effectiveMuted}
        preload={active ? "auto" : "metadata"}
      />

      <button
        type="button"
        className="rt-player-surface"
        onClick={onSurfaceClick}
        aria-label={playing ? "Pause video" : "Play video"}
      />

      {buffering && active && !failed && (
        <div className="rt-player-buffering" aria-hidden>
          <div className="rt-spinner" />
        </div>
      )}

      {!playing && active && !buffering && !failed && (
        <div className="rt-player-idle-icon" aria-hidden>
          <Play size={ICON_CENTER} weight="fill" />
        </div>
      )}

      {failed && (
        <div className="rt-player-failed">
          <span>Couldn’t load video</span>
          <button
            type="button"
            className="rt-player-retry"
            onClick={() => {
              triedFallbackRef.current = false;
              setFailed(false);
              setLoadToken((n) => n + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}

      <div
        className={`rt-player-dock${controlsVisible ? " is-open" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rt-player-dock-row">
          <button
            type="button"
            className="rt-player-btn rt-player-btn-main"
            onClick={() => void togglePlay()}
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? (
              <Pause size={ICON} weight="fill" />
            ) : (
              <Play size={ICON} weight="fill" />
            )}
          </button>

          <span className="rt-player-time">
            {formatVideoTime(currentTime)}
          </span>

          <span className="rt-player-time rt-player-time-end">
            {formatVideoTime(duration)}
          </span>

          <div
            className={`rt-player-vol${volOpen ? " is-open" : ""}`}
            onMouseEnter={() => {
              setVolOpen(true);
              bumpControls();
            }}
            onMouseLeave={() => setVolOpen(false)}
          >
            <div className="rt-player-vol-flyout">
              <div
                className="rt-player-vol-track"
                role="slider"
                aria-label="Volume"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(volumeLevel * 100)}
                tabIndex={0}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const track = e.currentTarget;
                  track.setPointerCapture(e.pointerId);
                  onVolPointer(e.clientY, track);
                  bumpControls();
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  onVolPointer(e.clientY, e.currentTarget);
                  bumpControls();
                }}
              >
                <div className="rt-player-vol-rail" />
                <div
                  className="rt-player-vol-fill"
                  style={{ height: `${volumeLevel * 100}%` }}
                />
                <div
                  className="rt-player-vol-thumb"
                  style={{ bottom: `calc(${volumeLevel * 100}% - 6px)` }}
                />
              </div>
            </div>

            <button
              type="button"
              className="rt-player-btn"
              onClick={toggleMute}
              aria-label={effectiveMuted ? "Unmute" : "Mute"}
            >
              <VolumeIcon size={ICON} weight="fill" />
            </button>
          </div>
        </div>

        <div
          ref={scrubRef}
          className="rt-player-scrub"
          onPointerDown={onScrubPointerDown}
          onPointerMove={onScrubPointerMove}
          onPointerUp={onScrubPointerUp}
          onPointerCancel={onScrubPointerUp}
          role="slider"
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={duration || 0}
          aria-valuenow={currentTime}
          tabIndex={0}
        >
          <div className="rt-player-scrub-track">
            <div
              className="rt-player-scrub-fill"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
