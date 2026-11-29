import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  ExternalLink,
  Eye,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  ApprovedVideo,
  BlockedEventLog,
  ContentFilterConfig,
  GuardStatus,
} from '../types/guard';
import {
  evaluateTextAgainstFilter,
  STRICT_MODE_UNAPPROVED_MESSAGE,
} from '../utils/contentFilter';

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo?: () => void;
  loadVideoById: (videoId: string) => void;
  cueVideoById: (videoId: string) => void;
  getPlayerState: () => number;
  getVideoData?: () => { video_id?: string; author?: string; title?: string };
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId?: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: (event: { target: YTPlayer }) => void;
        onStateChange?: (event: { data: number; target: YTPlayer }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayer;
  PlayerState: {
    UNSTARTED: -1;
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeAPI(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'));
  }
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (previousCallback) previousCallback();
      if (window.YT && window.YT.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube API failed to initialize'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Không thể tải YouTube IFrame API'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export interface BlockedPlayerBanner {
  message: string;
  title: string;
  matchedKeywords: string[];
}

interface YouTubeSafePlayerProps {
  videoId: string;
  autoplayRequestKey: number;
  isBlackoutActive: boolean;
  isExpanded: boolean;
  isMonitoring: boolean;
  status: GuardStatus;
  distanceCm: number | null;
  thresholdCm: number;
  pinLockEnabled: boolean;
  checkingSafety: boolean;
  blockedBanner: BlockedPlayerBanner | null;
  contentFilterConfig: ContentFilterConfig;
  approvedVideos: ApprovedVideo[];
  onRuntimeVideoBlocked: (
    entry: Omit<BlockedEventLog, 'id' | 'timestamp'>,
    banner: BlockedPlayerBanner
  ) => void;
  onExpand: () => void;
  onCollapse: () => void;
  onStartMonitoring: () => void;
  onPlaybackSyncMessage?: (msg: string | null) => void;
}

export function YouTubeSafePlayer({
  videoId,
  autoplayRequestKey,
  isBlackoutActive,
  isExpanded,
  isMonitoring,
  status,
  distanceCm,
  thresholdCm,
  pinLockEnabled,
  checkingSafety,
  blockedBanner,
  contentFilterConfig,
  approvedVideos,
  onRuntimeVideoBlocked,
  onExpand,
  onCollapse,
  onStartMonitoring,
  onPlaybackSyncMessage,
}: YouTubeSafePlayerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const isReadyRef = useRef(false);

  const isPlayingRef = useRef(false);
  const wasPlayingBeforeBlackoutRef = useRef(false);
  const prevBlackoutRef = useRef(isBlackoutActive);
  const blackoutRef = useRef(isBlackoutActive);
  blackoutRef.current = isBlackoutActive;

  const filterConfigRef = useRef(contentFilterConfig);
  filterConfigRef.current = contentFilterConfig;
  const approvedVideosRef = useRef(approvedVideos);
  approvedVideosRef.current = approvedVideos;
  const blockedBannerRef = useRef(blockedBanner);
  blockedBannerRef.current = blockedBanner;
  const onRuntimeVideoBlockedRef = useRef(onRuntimeVideoBlocked);
  onRuntimeVideoBlockedRef.current = onRuntimeVideoBlocked;

  const initialVideoIdRef = useRef(videoId);
  const lastLoadedKeyRef = useRef(autoplayRequestKey);

  const [apiLoading, setApiLoading] = useState(true);
  const [embedError, setEmbedError] = useState<string | null>(null);

  // Initialize YouTube IFrame Player API once
  useEffect(() => {
    let cancelled = false;

    const initPlayer = async () => {
      try {
        const YT = await loadYouTubeIframeAPI();
        if (cancelled || !hostRef.current) return;

        const mountNode = document.createElement('div');
        mountNode.className = 'w-full h-full';
        hostRef.current.innerHTML = '';
        hostRef.current.appendChild(mountNode);

        const player = new YT.Player(mountNode, {
          videoId: initialVideoIdRef.current,
          width: '100%',
          height: '100%',
          playerVars: {
            playsinline: 1,
            rel: 0,
            fs: 0,
            modestbranding: 1,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              isReadyRef.current = true;
              setApiLoading(false);
              setEmbedError(null);
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const state = event.data;
              if (state === 1 || state === 3) {
                // Secondary runtime content safety inspection via YT player metadata
                if (blockedBannerRef.current) {
                  isPlayingRef.current = false;
                  event.target.pauseVideo();
                  event.target.stopVideo?.();
                  return;
                }

                const videoData = event.target.getVideoData?.();
                const runtimeId = videoData?.video_id || null;
                const runtimeTitle = videoData?.title || '';
                const runtimeAuthor = videoData?.author || '';
                const activeFilter = filterConfigRef.current;

                if (
                  activeFilter.strictMode &&
                  runtimeId &&
                  !approvedVideosRef.current.some(
                    (v) => v.youtubeId === runtimeId && v.enabled
                  )
                ) {
                  isPlayingRef.current = false;
                  wasPlayingBeforeBlackoutRef.current = false;
                  event.target.pauseVideo();
                  event.target.stopVideo?.();
                  onRuntimeVideoBlockedRef.current(
                    {
                      youtubeId: runtimeId,
                      sourceUrl: `https://www.youtube.com/watch?v=${runtimeId}`,
                      title: runtimeTitle || `Video (${runtimeId})`,
                      channel: runtimeAuthor || 'Liên kết ngoài',
                      matchedKeywords: ['Chế độ nghiêm ngặt'],
                      reasonCategory: 'strict_mode',
                      message: STRICT_MODE_UNAPPROVED_MESSAGE,
                    },
                    {
                      message: STRICT_MODE_UNAPPROVED_MESSAGE,
                      title: runtimeTitle || `Video (${runtimeId})`,
                      matchedKeywords: ['Chế độ nghiêm ngặt'],
                    }
                  );
                  return;
                }

                const textResult = evaluateTextAgainstFilter({
                  youtubeId: runtimeId,
                  sourceUrl: runtimeId ? `https://www.youtube.com/watch?v=${runtimeId}` : '',
                  title: runtimeTitle,
                  channel: runtimeAuthor,
                  config: activeFilter,
                });

                if (textResult.blocked && textResult.reasonCategory) {
                  isPlayingRef.current = false;
                  wasPlayingBeforeBlackoutRef.current = false;
                  event.target.pauseVideo();
                  event.target.stopVideo?.();
                  onRuntimeVideoBlockedRef.current(
                    {
                      youtubeId: runtimeId,
                      sourceUrl: runtimeId ? `https://www.youtube.com/watch?v=${runtimeId}` : '',
                      title: runtimeTitle || `Video (${runtimeId ?? 'YouTube'})`,
                      channel: runtimeAuthor || 'YouTube',
                      matchedKeywords: textResult.matchedKeywords,
                      reasonCategory: textResult.reasonCategory,
                      message: textResult.message,
                    },
                    {
                      message: textResult.message,
                      title: runtimeTitle || `Video (${runtimeId ?? 'YouTube'})`,
                      matchedKeywords: textResult.matchedKeywords,
                    }
                  );
                  return;
                }

                if (blackoutRef.current) {
                  wasPlayingBeforeBlackoutRef.current = true;
                  event.target.pauseVideo();
                } else {
                  isPlayingRef.current = true;
                }
              } else if (state === 2 || state === 0) {
                if (!blackoutRef.current) {
                  isPlayingRef.current = false;
                }
              }
            },
            onError: (event) => {
              if (cancelled) return;
              isPlayingRef.current = false;
              if (event.data === 101 || event.data === 150) {
                setEmbedError(
                  'Chủ sở hữu video này không cho phép phát nhúng ngoài YouTube. Hãy chọn video khác.'
                );
              } else if (event.data === 100 || event.data === 2) {
                setEmbedError('Video không tồn tại hoặc đã bị gỡ bỏ.');
              } else {
                setEmbedError('Không thể phát video này trong trình phát nhúng.');
              }
            },
          },
        });

        playerRef.current = player;
      } catch {
        if (!cancelled) {
          setApiLoading(false);
          setEmbedError('Không thể kết nối YouTube Player. Vui lòng kiểm tra mạng.');
        }
      }
    };

    void initPlayer();

    return () => {
      cancelled = true;
      isReadyRef.current = false;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore destroy errors
        }
        playerRef.current = null;
      }
    };
  }, []);

  // Immediately silence & stop player whenever a video is blocked
  useEffect(() => {
    if (!blockedBanner || !isReadyRef.current || !playerRef.current) return;
    isPlayingRef.current = false;
    wasPlayingBeforeBlackoutRef.current = false;
    try {
      playerRef.current.pauseVideo();
      playerRef.current.stopVideo?.();
    } catch {
      // Ignore
    }
  }, [blockedBanner]);

  // Load new video when user selects an approved video or submits a validated URL
  useEffect(() => {
    if (!isReadyRef.current || !playerRef.current) return;
    if (autoplayRequestKey === lastLoadedKeyRef.current) return;
    if (blockedBannerRef.current) return;

    lastLoadedKeyRef.current = autoplayRequestKey;
    setEmbedError(null);
    wasPlayingBeforeBlackoutRef.current = false;

    try {
      if (blackoutRef.current) {
        playerRef.current.cueVideoById(videoId);
      } else {
        playerRef.current.loadVideoById(videoId);
        isPlayingRef.current = true;
      }
    } catch {
      // Ignore transient player load issues
    }
  }, [videoId, autoplayRequestKey]);

  // Synchronize strictly with KidEye Guard blackout state
  useEffect(() => {
    const player = playerRef.current;
    const wasBlackout = prevBlackoutRef.current;
    prevBlackoutRef.current = isBlackoutActive;

    if (!player || !isReadyRef.current) return;

    if (isBlackoutActive && !wasBlackout) {
      let currentlyPlaying = isPlayingRef.current;
      try {
        const state = player.getPlayerState();
        if (state === 1 || state === 3) {
          currentlyPlaying = true;
        }
      } catch {
        // Fallback to isPlayingRef
      }

      wasPlayingBeforeBlackoutRef.current = currentlyPlaying && !blockedBannerRef.current;
      try {
        player.pauseVideo();
      } catch {
        // Ignore
      }
      if (currentlyPlaying) {
        onPlaybackSyncMessage?.('Đã tạm dừng video YouTube vì quá gần mắt.');
      }
    } else if (!isBlackoutActive && wasBlackout) {
      if (wasPlayingBeforeBlackoutRef.current && !blockedBannerRef.current) {
        wasPlayingBeforeBlackoutRef.current = false;
        try {
          player.playVideo();
          isPlayingRef.current = true;
          onPlaybackSyncMessage?.('Đã tiếp tục phát video sau 3 giây an toàn.');
        } catch {
          // Ignore
        }
      }
    }
  }, [isBlackoutActive, onPlaybackSyncMessage]);

  const distanceText =
    distanceCm !== null && isMonitoring ? `${Math.round(distanceCm)} cm` : '-- cm';

  const isTooClose =
    status === 'too_close' || status === 'locked' || status === 'recovering';

  return (
    <div
      className={
        isExpanded
          ? 'fixed inset-0 w-[100vw] h-[100dvh] bg-[#000000] z-40 flex items-center justify-center'
          : 'relative w-full aspect-video bg-slate-950 rounded-2xl overflow-hidden border border-slate-200 shadow-sm'
      }
    >
      {/* Edge-to-edge Floating Semi-Transparent Top Status Bar */}
      {isExpanded && (
        <div className="fixed top-0 inset-x-0 z-20 pt-safe px-3 sm:px-5 pt-2.5 pointer-events-none flex items-start justify-between gap-2">
          <div className="pointer-events-auto min-h-[44px] px-3.5 py-2 rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 text-white flex items-center gap-2.5 shadow-lg">
            {!isMonitoring ? (
              <>
                <Camera className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
                <span className="text-xs font-medium text-slate-200 whitespace-nowrap">
                  Bảo vệ đang tắt
                </span>
                <button
                  type="button"
                  onClick={onStartMonitoring}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span>Bật</span>
                </button>
              </>
            ) : status === 'no_face' ? (
              <>
                <Eye className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                <span className="text-xs font-medium text-amber-200 whitespace-nowrap">
                  Đang tìm mặt · Ngưỡng {thresholdCm} cm
                </span>
              </>
            ) : isTooClose ? (
              <>
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />
                <span className="font-mono text-xs font-semibold tabular-nums text-red-300 whitespace-nowrap">
                  {distanceText} · Quá gần
                </span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="font-mono text-xs font-semibold tabular-nums text-white whitespace-nowrap">
                  {distanceText}
                </span>
                <span className="text-[11px] text-emerald-300 font-medium whitespace-nowrap hidden sm:inline">
                  · An toàn (≥ {thresholdCm} cm)
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onCollapse}
            className="pointer-events-auto min-h-[44px] px-3.5 py-2 rounded-2xl bg-black/70 hover:bg-black/85 active:scale-[0.98] backdrop-blur-md border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg transition-all whitespace-nowrap shrink-0"
          >
            <Minimize2 className="w-4 h-4" aria-hidden="true" />
            <span>Thu nhỏ</span>
            {pinLockEnabled && (
              <Lock className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            )}
          </button>
        </div>
      )}

      {/* Expand ("Tràn màn hình") button at top-right corner in normal inline mode */}
      {!isExpanded && (
        <button
          type="button"
          onClick={onExpand}
          aria-label="Mở chế độ xem tràn màn hình"
          className="absolute top-2.5 right-2.5 z-10 min-h-[44px] px-3 py-2 rounded-xl bg-slate-950/75 hover:bg-slate-950/90 active:scale-[0.98] backdrop-blur-md border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap"
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Tràn màn hình</span>
        </button>
      )}

      {/* YouTube Player Host */}
      <div ref={hostRef} className="w-full h-full" />

      {/* Content Filter Checking State */}
      {checkingSafety && !blockedBanner && (
        <div className="absolute inset-0 z-[14] bg-slate-950/90 flex flex-col items-center justify-center text-white p-5 text-center">
          <Loader2 className="w-8 h-8 text-blue-400 animate-spin mb-2" />
          <p className="text-sm font-semibold">Đang kiểm tra an toàn nội dung...</p>
          <p className="text-xs text-slate-300 mt-1">
            Đang xác minh tiêu đề và tên kênh trước khi phát.
          </p>
        </div>
      )}

      {/* Blocked Video Opaque Shield (prevents any background audio/visual playback) */}
      {blockedBanner && (
        <div
          role="alert"
          className="absolute inset-0 z-[15] bg-slate-950 flex flex-col items-center justify-center text-white p-5 text-center"
        >
          <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center mb-3">
            <ShieldAlert className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="text-sm sm:text-base font-bold text-white max-w-md leading-snug">
            {blockedBanner.message}
          </p>
          <p className="text-xs text-slate-300 mt-2 max-w-sm truncate">
            {blockedBanner.title}
          </p>
          {blockedBanner.matchedKeywords.length > 0 && (
            <p className="text-[11px] text-red-300 mt-1">
              Phát hiện: {blockedBanner.matchedKeywords.slice(0, 4).join(', ')}
            </p>
          )}
        </div>
      )}

      {apiLoading && !embedError && !blockedBanner && (
        <div className="absolute inset-0 bg-slate-900 flex flex-col items-center justify-center text-white p-4 text-center">
          <Loader2 className="w-8 h-8 text-blue-400 animate-spin mb-2" />
          <p className="text-xs text-slate-300">Đang tải trình phát YouTube an toàn...</p>
        </div>
      )}

      {embedError && !blockedBanner && (
        <div className="absolute inset-0 bg-slate-900 flex flex-col items-center justify-center text-white p-5 text-center">
          <AlertCircle className="w-8 h-8 text-amber-400 mb-2" />
          <p className="text-sm font-semibold">Không thể phát nhúng video này</p>
          <p className="text-xs text-slate-300 mt-1 max-w-xs leading-relaxed">
            {embedError}
          </p>
          <a
            href={`https://www.youtube.com/watch?v=${videoId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Mở trên YouTube</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      )}
    </div>
  );
}
