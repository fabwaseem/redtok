import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import {
  FastForward,
  Pause,
  Play,
  Rewind,
  SpeakerHigh,
  SpeakerLow,
  SpeakerSlash,
} from "@phosphor-icons/react";
import Hls from "hls.js";
import { formatVideoTime } from "./format";

const SEEK_STEP = 10;
const CONTROLS_HIDE_MS = 3000;
const ICON_SM = 20;
const ICON_LG = 48;
const ICON_XL = 64;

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
}

function isHls(url: string): boolean {
  return /\.m3u8(\?|$)/i.test(url);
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
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const overlayTimerRef = useRef<number | null>(null);
  const triedFallbackRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [overlayIcon, setOverlayIcon] = useState<"play" | "pause" | null>(null);
  const [skipHint, setSkipHint] = useState<"back" | "forward" | null>(null);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [activeSrc, setActiveSrc] = useState(src);

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const effectiveMuted = muted || volume === 0;

  useEffect(() => {
    // Prefer HLS when available (includes audio). Fall back to progressive.
    setActiveSrc(hlsUrl || src);
    triedFallbackRef.current = false;
  }, [src, hlsUrl]);

  const destroyHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  const attachSource = useCallback(
    (url: string) => {
      const video = videoRef.current;
      if (!video || !url) return;

      destroyHls();

      const useHls = isHls(url);
      if (useHls && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 30,
        });
        hlsRef.current = hls;
        hls.loadSource(url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (active) {
            video.play().catch(() => setPlaying(false));
          }
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          const fallback = mp4Url && mp4Url !== url ? mp4Url : null;
          if (fallback && !triedFallbackRef.current) {
            triedFallbackRef.current = true;
            destroyHls();
            setActiveSrc(fallback);
            return;
          }
          hls.destroy();
          hlsRef.current = null;
        });
        return;
      }

      if (useHls && video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = url;
        return;
      }

      // Progressive MP4 / direct file
      video.src = useHls && mp4Url ? mp4Url : url;
    },
    [active, destroyHls, mp4Url],
  );

  useEffect(() => {
    attachSource(activeSrc);
    return () => destroyHls();
  }, [activeSrc, attachSource, destroyHls]);

  const showControls = useCallback(
    (autoHide = true) => {
      setControlsVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (autoHide && playing) {
        hideTimerRef.current = window.setTimeout(() => {
          setControlsVisible(false);
        }, CONTROLS_HIDE_MS);
      }
    },
    [playing],
  );

  const flashOverlay = useCallback((icon: "play" | "pause") => {
    setOverlayIcon(icon);
    if (overlayTimerRef.current) window.clearTimeout(overlayTimerRef.current);
    overlayTimerRef.current = window.setTimeout(() => setOverlayIcon(null), 700);
  }, []);

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      video.currentTime = Math.min(
        Math.max(0, video.currentTime + delta),
        video.duration,
      );
      showControls();
    },
    [showControls],
  );

  const seekToRatio = useCallback(
    (ratio: number) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      video.currentTime = Math.min(Math.max(0, ratio), 1) * video.duration;
      showControls(false);
    },
    [showControls],
  );

  const togglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      try {
        await video.play();
        flashOverlay("play");
      } catch {
        /* autoplay blocked */
      }
    } else {
      video.pause();
      flashOverlay("pause");
    }
    showControls(false);
  }, [flashOverlay, showControls]);

  const handleSeek = useCallback(
    (direction: "back" | "forward") => {
      seekBy(direction === "back" ? -SEEK_STEP : SEEK_STEP);
      setSkipHint(direction);
      window.setTimeout(() => setSkipHint(null), 600);
    },
    [seekBy],
  );

  const toggleMute = useCallback(() => {
    onMutedChange(!effectiveMuted);
    showControls(false);
  }, [effectiveMuted, onMutedChange, showControls]);

  const handleVolume = useCallback(
    (next: number) => {
      const clamped = Math.min(1, Math.max(0, next));
      onVolumeChange(clamped);
      if (clamped > 0 && muted) onMutedChange(false);
      if (clamped === 0) onMutedChange(true);
      showControls(false);
    },
    [muted, onMutedChange, onVolumeChange, showControls],
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (active) {
      video.currentTime = 0;
      setCurrentTime(0);
      const tryPlay = () => {
        video.play().catch(() => setPlaying(false));
      };
      // Wait a tick so HLS can attach
      if (video.readyState >= 2) tryPlay();
      else video.addEventListener("loadeddata", tryPlay, { once: true });
      return () => video.removeEventListener("loadeddata", tryPlay);
    }

    video.pause();
  }, [active, activeSrc]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = effectiveMuted;
  }, [volume, effectiveMuted]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlay = () => {
      setPlaying(true);
      showControls();
    };
    const onPause = () => {
      setPlaying(false);
      setControlsVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
    const onWaiting = () => setBuffering(true);
    const onPlaying = () => setBuffering(false);
    const onCanPlay = () => setBuffering(false);
    const onTimeUpdate = () => setCurrentTime(video.currentTime);
    const onDurationChange = () => setDuration(video.duration || 0);
    const onSeeked = () => setCurrentTime(video.currentTime);
    const onError = () => {
      const mp4Fallback =
        mp4Url && activeSrc !== mp4Url
          ? mp4Url
          : src && activeSrc !== src && !isHls(src)
            ? src
            : null;
      if (mp4Fallback && !triedFallbackRef.current) {
        triedFallbackRef.current = true;
        destroyHls();
        setActiveSrc(mp4Fallback);
        return;
      }
      setPlaying(false);
    };

    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("canplay", onCanPlay);
    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("durationchange", onDurationChange);
    video.addEventListener("loadedmetadata", onDurationChange);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);

    setPlaying(!video.paused);
    if (video.duration) setDuration(video.duration);

    return () => {
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("canplay", onCanPlay);
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("durationchange", onDurationChange);
      video.removeEventListener("loadedmetadata", onDurationChange);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
  }, [showControls, activeSrc, mp4Url, hlsUrl, destroyHls, src]);

  useEffect(() => {
    if (!active) return;

    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;

      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        void togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleSeek("back");
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleSeek("forward");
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
  }, [active, handleSeek, handleVolume, toggleMute, togglePlay, volume]);

  const startScrub = useCallback(
    (clientX: number) => {
      const track = progressRef.current;
      if (!track) return;

      const scrub = (x: number) => {
        const rect = track.getBoundingClientRect();
        seekToRatio((x - rect.left) / rect.width);
      };

      scrub(clientX);

      const onMove = (e: Event) => {
        const x =
          "touches" in e
            ? ((e as TouchEvent).touches[0]?.clientX ?? 0)
            : (e as globalThis.MouseEvent).clientX;
        scrub(x);
      };
      const onEnd = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onEnd);
        window.removeEventListener("touchmove", onMove);
        window.removeEventListener("touchend", onEnd);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onEnd);
      window.addEventListener("touchmove", onMove);
      window.addEventListener("touchend", onEnd);
    },
    [seekToRatio],
  );

  const handleSurfaceClick = (e: MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;

    if (ratio < 0.3) {
      handleSeek("back");
      return;
    }
    if (ratio > 0.7) {
      handleSeek("forward");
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

  return (
    <div
      className={`rt-player${controlsVisible ? " controls-visible" : ""}${playing ? " is-playing" : " is-paused"}`}
      onMouseMove={() => showControls()}
      onTouchStart={() => showControls()}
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
        onClick={handleSurfaceClick}
        aria-label={playing ? "Pause video" : "Play video"}
      />

      {buffering && active && (
        <div className="rt-player-buffering">
          <div className="rt-spinner" />
        </div>
      )}

      {overlayIcon && (
        <div className="rt-player-overlay-icon">
          {overlayIcon === "play" ? (
            <Play size={ICON_LG} weight="fill" className="rt-player-icon-lg" />
          ) : (
            <Pause size={ICON_LG} weight="fill" className="rt-player-icon-lg" />
          )}
        </div>
      )}

      {skipHint && (
        <div className={`rt-skip-hint ${skipHint}`}>
          {skipHint === "back" ? `- ${SEEK_STEP}s` : `+ ${SEEK_STEP}s`}
        </div>
      )}

      {!playing && active && !buffering && !overlayIcon && (
        <div className="rt-player-idle-icon" aria-hidden>
          <Play size={ICON_XL} weight="fill" className="rt-player-icon-xl" />
        </div>
      )}

      <div className="rt-player-bar">
        <div className="rt-player-transport">
          <button
            type="button"
            className="rt-player-btn"
            onClick={(e) => {
              e.stopPropagation();
              handleSeek("back");
            }}
            aria-label="Rewind 10 seconds"
          >
            <Rewind size={ICON_SM} weight="fill" />
          </button>

          <button
            type="button"
            className="rt-player-btn rt-player-btn-main"
            onClick={(e) => {
              e.stopPropagation();
              void togglePlay();
            }}
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? (
              <Pause size={ICON_SM} weight="fill" />
            ) : (
              <Play size={ICON_SM} weight="fill" />
            )}
          </button>

          <button
            type="button"
            className="rt-player-btn"
            onClick={(e) => {
              e.stopPropagation();
              handleSeek("forward");
            }}
            aria-label="Forward 10 seconds"
          >
            <FastForward size={ICON_SM} weight="fill" />
          </button>
        </div>

        <span className="rt-video-time">{formatVideoTime(currentTime)}</span>
        <span className="rt-video-time rt-video-time-end">
          {formatVideoTime(duration)}
        </span>

        <div
          className={`rt-player-volume${volumeOpen ? " open" : ""}`}
          onMouseEnter={() => setVolumeOpen(true)}
          onMouseLeave={() => setVolumeOpen(false)}
        >
          <button
            type="button"
            className="rt-player-btn"
            onClick={(e) => {
              e.stopPropagation();
              toggleMute();
            }}
            aria-label={effectiveMuted ? "Unmute" : "Mute"}
          >
            <VolumeIcon size={ICON_SM} weight="fill" />
          </button>
          <input
            type="range"
            className="rt-player-volume-slider"
            min={0}
            max={1}
            step={0.05}
            value={effectiveMuted ? 0 : volume}
            onChange={(e) => handleVolume(Number(e.target.value))}
            onClick={(e) => e.stopPropagation()}
            aria-label="Volume"
          />
        </div>
      </div>

      <div
        ref={progressRef}
        className="rt-player-scrub"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          startScrub(e.clientX);
        }}
        onTouchStart={(e) => {
          e.stopPropagation();
          const touch = e.touches[0];
          if (touch) startScrub(touch.clientX);
        }}
        role="slider"
        aria-label="Video progress"
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={currentTime}
      >
        <div className="rt-player-scrub-track">
          <div
            className="rt-player-scrub-fill"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      </div>
    </div>
  );
}
