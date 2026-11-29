import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ExternalLink, Link2, ListVideo, Lock, Play, ShieldAlert, Tv, X } from 'lucide-react';
import type {
  ApprovedVideo,
  BlockedEventLog,
  ContentFilterConfig,
  GuardStatus,
} from '../types/guard';
import { evaluateTextAgainstFilter, evaluateVideoBeforePlay } from '../utils/contentFilter';
import { parseYouTubeVideoId } from '../utils/youtube';
import { YouTubeSafePlayer, type BlockedPlayerBanner } from './YouTubeSafePlayer';

interface SafeYouTubeSectionProps {
  approvedVideos: ApprovedVideo[];
  allowChildUrlInput: boolean;
  contentFilterConfig: ContentFilterConfig;
  isBlackoutActive: boolean;
  isExpanded: boolean;
  isMonitoring: boolean;
  status: GuardStatus;
  distanceCm: number | null;
  thresholdCm: number;
  pinLockEnabled: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  onStartMonitoring: () => void;
  onOpenVideoManager: () => void;
  onRecordBlockedEvent: (entry: Omit<BlockedEventLog, 'id' | 'timestamp'>) => void;
  onPlaybackSyncMessage?: (msg: string | null) => void;
}

function VideoThumbnail({ videoId, title }: { videoId: string; title: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-28 sm:w-32 aspect-video rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-400">
        <Tv className="w-5 h-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="relative w-28 sm:w-32 aspect-video rounded-xl overflow-hidden bg-slate-900 shrink-0 border border-slate-200">
      <img
        src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
        alt={title}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}

export function SafeYouTubeSection({
  approvedVideos,
  allowChildUrlInput,
  contentFilterConfig,
  isBlackoutActive,
  isExpanded,
  isMonitoring,
  status,
  distanceCm,
  thresholdCm,
  pinLockEnabled,
  onExpand,
  onCollapse,
  onStartMonitoring,
  onOpenVideoManager,
  onRecordBlockedEvent,
  onPlaybackSyncMessage,
}: SafeYouTubeSectionProps) {
  const enabledVideos = useMemo(
    () => approvedVideos.filter((v) => v.enabled),
    [approvedVideos]
  );

  const availableTopics = useMemo(() => {
    const seen = new Set<string>();
    enabledVideos.forEach((v) => {
      if (v.topic.trim()) seen.add(v.topic.trim());
    });
    return ['Tất cả', ...Array.from(seen)];
  }, [enabledVideos]);

  const [selectedTopic, setSelectedTopic] = useState<string>('Tất cả');

  const filteredVideos = useMemo(() => {
    if (selectedTopic === 'Tất cả') return enabledVideos;
    return enabledVideos.filter((v) => v.topic === selectedTopic);
  }, [enabledVideos, selectedTopic]);

  const [activeVideoId, setActiveVideoId] = useState<string>(
    () => enabledVideos[0]?.youtubeId ?? '75p-N9YKqNo'
  );
  const [activeItemId, setActiveItemId] = useState<string | null>(
    () => enabledVideos[0]?.id ?? null
  );
  const [activeCustomTitle, setActiveCustomTitle] = useState<string | null>(null);
  const [autoplayKey, setAutoplayKey] = useState(0);

  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [checkingSafety, setCheckingSafety] = useState(false);
  const [blockedBanner, setBlockedBanner] = useState<BlockedPlayerBanner | null>(null);
  const checkSeqRef = useRef(0);

  // Reset topic filter if selected topic disappears after parent edits
  useEffect(() => {
    if (!availableTopics.includes(selectedTopic)) {
      setSelectedTopic('Tất cả');
    }
  }, [availableTopics, selectedTopic]);

  // If the currently playing approved item was disabled/deleted, fall back cleanly
  useEffect(() => {
    if (!activeItemId) return;
    const stillActive = enabledVideos.find((v) => v.id === activeItemId);
    if (!stillActive && enabledVideos.length > 0) {
      const next = enabledVideos[0];
      setActiveItemId(next.id);
      setActiveVideoId(next.youtubeId);
      setActiveCustomTitle(null);
      setBlockedBanner(null);
      setAutoplayKey((k) => k + 1);
    }
  }, [activeItemId, enabledVideos]);

  const activeApprovedVideo = useMemo(
    () => enabledVideos.find((v) => v.id === activeItemId) ?? null,
    [enabledVideos, activeItemId]
  );

  // If parent adds a blacklist ID or blocked keyword matching the currently loaded video, block immediately
  useEffect(() => {
    const check = evaluateTextAgainstFilter({
      youtubeId: activeVideoId,
      sourceUrl: `https://www.youtube.com/watch?v=${activeVideoId}`,
      title: activeApprovedVideo?.title ?? activeCustomTitle ?? '',
      channel: activeApprovedVideo?.channel ?? '',
      config: contentFilterConfig,
    });

    if (check.blocked) {
      setBlockedBanner({
        message: check.message,
        title: activeApprovedVideo?.title ?? activeCustomTitle ?? `Video (${activeVideoId})`,
        matchedKeywords: check.matchedKeywords,
      });
    }
  }, [contentFilterConfig, activeVideoId, activeApprovedVideo, activeCustomTitle]);

  const handleRuntimeVideoBlocked = useCallback(
    (
      entry: Omit<BlockedEventLog, 'id' | 'timestamp'>,
      banner: BlockedPlayerBanner
    ) => {
      setBlockedBanner(banner);
      setUrlError(banner.message);
      onRecordBlockedEvent(entry);
    },
    [onRecordBlockedEvent]
  );

  const displayTitle =
    activeApprovedVideo?.title ??
    activeCustomTitle ??
    (enabledVideos.length > 0 ? enabledVideos[0].title : 'Chưa có video nào được bật');
  const displaySubtitle =
    activeApprovedVideo
      ? `${activeApprovedVideo.topic} · ${activeApprovedVideo.channel}`
      : activeCustomTitle
        ? `ID: ${activeVideoId}`
        : 'Phụ huynh hãy bật hoặc thêm video an toàn';

  const handlePlayUrlSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedUrl = urlInput.trim();
    const parsedId = parseYouTubeVideoId(trimmedUrl);
    if (!parsedId) {
      setUrlError(
        'Link chưa hợp lệ. Hãy dán link youtube.com/watch?v=..., youtu.be/... hoặc youtube.com/shorts/...'
      );
      return;
    }

    const seq = ++checkSeqRef.current;
    setCheckingSafety(true);
    setUrlError(null);
    setBlockedBanner(null);

    const result = await evaluateVideoBeforePlay({
      youtubeId: parsedId,
      sourceUrl: trimmedUrl,
      isFromApprovedList: false,
      approvedVideos,
      config: contentFilterConfig,
    });

    if (seq !== checkSeqRef.current) return;
    setCheckingSafety(false);

    if (!result.allowed) {
      const banner: BlockedPlayerBanner = {
        message: result.message,
        title: result.resolvedTitle,
        matchedKeywords: result.matchedKeywords,
      };
      setBlockedBanner(banner);
      setUrlError(result.message);
      onRecordBlockedEvent({
        youtubeId: parsedId,
        sourceUrl: trimmedUrl,
        title: result.resolvedTitle,
        channel: result.resolvedChannel,
        matchedKeywords: result.matchedKeywords,
        reasonCategory: result.reasonCategory ?? 'custom',
        message: result.message,
      });
      return;
    }

    setBlockedBanner(null);
    setUrlError(null);
    setActiveItemId(null);
    setActiveVideoId(parsedId);
    setActiveCustomTitle(result.resolvedTitle);
    setAutoplayKey((k) => k + 1);
  };

  const handleSelectApproved = async (video: ApprovedVideo) => {
    const seq = ++checkSeqRef.current;
    setCheckingSafety(true);
    setUrlError(null);
    setBlockedBanner(null);

    const result = await evaluateVideoBeforePlay({
      youtubeId: video.youtubeId,
      sourceUrl: video.sourceUrl,
      knownTitle: video.title,
      knownChannel: video.channel,
      isFromApprovedList: true,
      approvedVideos,
      config: contentFilterConfig,
    });

    if (seq !== checkSeqRef.current) return;
    setCheckingSafety(false);

    if (!result.allowed) {
      const banner: BlockedPlayerBanner = {
        message: result.message,
        title: result.resolvedTitle,
        matchedKeywords: result.matchedKeywords,
      };
      setBlockedBanner(banner);
      setUrlError(result.message);
      onRecordBlockedEvent({
        youtubeId: video.youtubeId,
        sourceUrl: video.sourceUrl,
        title: result.resolvedTitle,
        channel: result.resolvedChannel,
        matchedKeywords: result.matchedKeywords,
        reasonCategory: result.reasonCategory ?? 'custom',
        message: result.message,
      });
      return;
    }

    setBlockedBanner(null);
    setUrlError(null);
    setActiveCustomTitle(null);
    setActiveItemId(video.id);
    setActiveVideoId(video.youtubeId);
    setAutoplayKey((k) => k + 1);
  };

  return (
    <section className="space-y-4">
      {/* Main Safe YouTube Player Card */}
      <div
        className={
          isExpanded
            ? ''
            : 'bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4'
        }
      >
        {!isExpanded && (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900 tracking-tight">
                Góc xem YouTube an toàn
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {displayTitle} · {displaySubtitle}
              </p>
            </div>

            {allowChildUrlInput && (
              <a
                href="https://m.youtube.com"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
              >
                <span>Mở YouTube</span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        {/* Inline / Edge-to-Edge YouTube IFrame Player */}
        <YouTubeSafePlayer
          videoId={activeVideoId}
          autoplayRequestKey={autoplayKey}
          isBlackoutActive={isBlackoutActive}
          isExpanded={isExpanded}
          isMonitoring={isMonitoring}
          status={status}
          distanceCm={distanceCm}
          thresholdCm={thresholdCm}
          pinLockEnabled={pinLockEnabled}
          checkingSafety={checkingSafety}
          blockedBanner={blockedBanner}
          contentFilterConfig={contentFilterConfig}
          approvedVideos={approvedVideos}
          onRuntimeVideoBlocked={handleRuntimeVideoBlocked}
          onExpand={onExpand}
          onCollapse={onCollapse}
          onStartMonitoring={onStartMonitoring}
          onPlaybackSyncMessage={onPlaybackSyncMessage}
        />

        {/* Paste YouTube Link Form (only visible when parent enables allowChildUrlInput) */}
        {!isExpanded && allowChildUrlInput && (
          <form onSubmit={(e) => void handlePlayUrlSubmit(e)} className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Link2
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="url"
                  inputMode="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (urlError) setUrlError(null);
                  }}
                  placeholder="Dán link YouTube (watch, youtu.be, shorts)..."
                  aria-label="Dán link YouTube"
                  className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:border-blue-600 focus:bg-white focus:outline-none text-sm text-slate-900 placeholder:text-slate-400"
                />
                {urlInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setUrlInput('');
                      setUrlError(null);
                    }}
                    aria-label="Xóa link đã dán"
                    className="min-w-[40px] min-h-[40px] absolute right-1 top-1/2 -translate-y-1/2 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={checkingSafety}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>{checkingSafety ? 'Đang kiểm tra...' : 'Phát video'}</span>
              </button>
            </div>

            {urlError && !blockedBanner && (
              <p role="alert" className="text-xs font-medium text-red-600 px-1">
                {urlError}
              </p>
            )}
          </form>
        )}

        {!isExpanded && blockedBanner && (
          <div
            role="alert"
            className="rounded-2xl bg-red-50 border border-red-200 px-3.5 py-3 flex items-start gap-2.5 text-red-900"
          >
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 text-xs leading-relaxed">
              <p className="font-semibold">{blockedBanner.message}</p>
              {blockedBanner.matchedKeywords.length > 0 && (
                <p className="text-red-700 mt-0.5">
                  Từ khóa/lý do: {blockedBanner.matchedKeywords.slice(0, 4).join(', ')}
                </p>
              )}
            </div>
          </div>
        )}

        {!isExpanded && !allowChildUrlInput && (
          <div className="flex items-center justify-between gap-2 pt-0.5 text-xs text-slate-500">
            <span>Chế độ an toàn: Chỉ phát video đã được phụ huynh duyệt.</span>
            <button
              type="button"
              onClick={onOpenVideoManager}
              className="font-semibold text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              {pinLockEnabled && <Lock className="w-3 h-3" aria-hidden="true" />}
              <span>Mở quyền dán link</span>
            </button>
          </div>
        )}
      </div>

      {/* Parent-Approved Kids Videos List (with topic filtering) */}
      {!isExpanded && (
        <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Video an toàn do phụ huynh duyệt
              </h2>
              <p className="text-xs text-slate-500">
                Chạm để phát ngay · {enabledVideos.length} video khả dụng
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenVideoManager}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
            >
              <ListVideo className="w-4 h-4 text-blue-600" aria-hidden="true" />
              <span>Quản lý</span>
              {pinLockEnabled && (
                <Lock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Interactive Topic Filter Bar */}
          {availableTopics.length > 1 && (
            <div
              role="tablist"
              aria-label="Lọc video theo chủ đề"
              className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
            >
              {availableTopics.map((topic) => {
                const active = selectedTopic === topic;
                return (
                  <button
                    key={topic}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedTopic(topic)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    {topic}
                  </button>
                );
              })}
            </div>
          )}

          {filteredVideos.length === 0 ? (
            <div className="py-8 px-4 text-center rounded-2xl border border-dashed border-slate-200 space-y-2.5">
              <p className="text-sm font-medium text-slate-700">
                Chưa có video nào được bật trong danh sách này.
              </p>
              <button
                type="button"
                onClick={onOpenVideoManager}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {pinLockEnabled && <Lock className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>Mở danh sách duyệt (Phụ huynh)</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filteredVideos.map((video) => {
                const isSelected =
                  activeItemId === video.id ||
                  (!activeItemId && activeVideoId === video.youtubeId && !activeCustomTitle);
                return (
                  <button
                    key={video.id}
                    type="button"
                    onClick={() => void handleSelectApproved(video)}
                    className={`w-full min-h-[76px] p-2.5 rounded-2xl border text-left flex items-center gap-3 transition-all active:scale-[0.99] ${
                      isSelected
                        ? 'bg-blue-50/80 border-blue-300'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <VideoThumbnail videoId={video.youtubeId} title={video.title} />

                    <div className="min-w-0 flex-1 space-y-1">
                      <div
                        className={`text-sm font-semibold leading-snug line-clamp-2 ${
                          isSelected ? 'text-blue-900' : 'text-slate-900'
                        }`}
                      >
                        {video.title}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
                        <span className="font-medium text-slate-600 shrink-0">
                          {video.topic}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{video.channel}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
