import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import {
  VIDEO_TOPICS,
  type ApprovedVideo,
  type BlockedEventLog,
  type ContentFilterConfig,
} from '../types/guard';
import { evaluateTextAgainstFilter } from '../utils/contentFilter';
import { fetchYouTubeVideoMeta, parseYouTubeVideoId } from '../utils/youtube';

interface ApprovedVideoManagerProps {
  videos: ApprovedVideo[];
  allowChildUrlInput: boolean;
  contentFilterConfig: ContentFilterConfig;
  onToggleAllowChildUrlInput: () => void;
  onAddVideo: (video: Omit<ApprovedVideo, 'id' | 'createdAt'>) => void;
  onUpdateVideo: (id: string, patch: Partial<ApprovedVideo>) => void;
  onDeleteVideo: (id: string) => void;
  onRestoreDefaults: () => void;
  onRecordBlockedEvent: (entry: Omit<BlockedEventLog, 'id' | 'timestamp'>) => void;
}

function ManagerThumb({ youtubeId, title }: { youtubeId: string; title: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-20 aspect-video rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-400">
        <Tv className="w-4 h-4" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="w-20 aspect-video rounded-xl overflow-hidden bg-slate-900 border border-slate-200 shrink-0">
      <img
        src={`https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`}
        alt={title}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}

export function ApprovedVideoManager({
  videos,
  allowChildUrlInput,
  contentFilterConfig,
  onToggleAllowChildUrlInput,
  onAddVideo,
  onUpdateVideo,
  onDeleteVideo,
  onRestoreDefaults,
  onRecordBlockedEvent,
}: ApprovedVideoManagerProps) {
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [channelInput, setChannelInput] = useState('');
  const [selectedTopic, setSelectedTopic] = useState<string>(VIDEO_TOPICS[0]);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastFetchedId, setLastFetchedId] = useState<string | null>(null);

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTopic, setEditTopic] = useState<string>(VIDEO_TOPICS[0]);
  const [editError, setEditError] = useState<string | null>(null);

  // Auto-fetch YouTube video title when a valid URL/ID is entered
  useEffect(() => {
    const ytId = parseYouTubeVideoId(urlInput);
    if (!ytId || ytId === lastFetchedId) return;

    let cancelled = false;
    setFetchingMeta(true);
    setLastFetchedId(ytId);

    void fetchYouTubeVideoMeta(ytId).then((meta) => {
      if (cancelled) return;
      setFetchingMeta(false);
      if (meta) {
        setTitleInput((prev) => (prev.trim() ? prev : meta.title));
        setChannelInput(meta.channel);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [urlInput, lastFetchedId]);

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const rawInput = urlInput.trim();
    const ytId = parseYouTubeVideoId(rawInput);
    if (!ytId) {
      setFormError(
        'Link hoặc ID YouTube không hợp lệ (hỗ trợ watch?v=, youtu.be/, shorts/ hoặc ID 11 ký tự).'
      );
      return;
    }

    setSubmitting(true);
    setFormError(null);

    let resolvedTitle = titleInput.trim();
    let resolvedChannel = channelInput.trim();

    if (!resolvedTitle || !resolvedChannel) {
      const meta = await fetchYouTubeVideoMeta(ytId);
      if (meta) {
        if (!resolvedTitle) resolvedTitle = meta.title;
        if (!resolvedChannel) resolvedChannel = meta.channel;
      }
    }

    const finalTitle = resolvedTitle || `Video YouTube (${ytId})`;
    const finalChannel = resolvedChannel || 'YouTube';

    const safetyCheck = evaluateTextAgainstFilter({
      youtubeId: ytId,
      sourceUrl: rawInput,
      title: finalTitle,
      channel: finalChannel,
      config: contentFilterConfig,
    });

    setSubmitting(false);

    if (safetyCheck.blocked) {
      setFormError(safetyCheck.message);
      onRecordBlockedEvent({
        youtubeId: ytId,
        sourceUrl: rawInput,
        title: finalTitle,
        channel: finalChannel,
        matchedKeywords: safetyCheck.matchedKeywords,
        reasonCategory: safetyCheck.reasonCategory ?? 'custom',
        message: safetyCheck.message,
      });
      return;
    }

    onAddVideo({
      youtubeId: ytId,
      sourceUrl: `https://www.youtube.com/watch?v=${ytId}`,
      title: finalTitle,
      channel: finalChannel,
      topic: selectedTopic,
      enabled: true,
    });

    setUrlInput('');
    setTitleInput('');
    setChannelInput('');
    setLastFetchedId(null);
    setFormError(null);
  };

  const startEditing = (video: ApprovedVideo) => {
    setEditingId(video.id);
    setEditTitle(video.title);
    setEditTopic(video.topic);
    setEditError(null);
  };

  const saveEdit = (video: ApprovedVideo) => {
    const trimmed = editTitle.trim();
    if (!trimmed) return;

    const safetyCheck = evaluateTextAgainstFilter({
      youtubeId: video.youtubeId,
      sourceUrl: video.sourceUrl,
      title: trimmed,
      channel: video.channel,
      config: contentFilterConfig,
    });

    if (safetyCheck.blocked) {
      setEditError(safetyCheck.message);
      onRecordBlockedEvent({
        youtubeId: video.youtubeId,
        sourceUrl: video.sourceUrl,
        title: trimmed,
        channel: video.channel,
        matchedKeywords: safetyCheck.matchedKeywords,
        reasonCategory: safetyCheck.reasonCategory ?? 'custom',
        message: safetyCheck.message,
      });
      return;
    }

    onUpdateVideo(video.id, {
      title: trimmed,
      topic: editTopic,
    });
    setEditingId(null);
    setEditError(null);
  };

  const enabledCount = videos.filter((v) => v.enabled).length;

  return (
    <div className="space-y-4">
      {/* Child Paste URL Permission Toggle */}
      <section className="bg-white rounded-3xl border border-slate-200 p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onToggleAllowChildUrlInput}
            className="flex-1 min-h-[44px] flex items-center gap-3 text-left"
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                allowChildUrlInput
                  ? 'bg-blue-50 text-blue-600'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <Link2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Cho phép trẻ dán link YouTube mới
              </div>
              <div className="text-xs text-slate-500">
                {allowChildUrlInput
                  ? 'Đang mở: Có thể dán link mới ngay trên màn hình xem'
                  : 'Đang khóa: Trẻ chỉ xem được danh sách đã duyệt bên dưới'}
              </div>
            </div>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={allowChildUrlInput}
            aria-label="Cho phép trẻ dán link YouTube mới trực tiếp trên màn hình xem"
            onClick={onToggleAllowChildUrlInput}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors ${
              allowChildUrlInput ? 'bg-blue-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                allowChildUrlInput ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Add New Approved Video Form */}
      <section className="bg-white rounded-3xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Thêm video an toàn mới</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Dán link YouTube (watch, youtu.be, shorts) để tự động lấy tiêu đề.
          </p>
        </div>

        <form onSubmit={(e) => void handleAddSubmit(e)} className="space-y-3">
          <div className="space-y-2">
            <div className="relative">
              <input
                type="text"
                inputMode="url"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Dán link hoặc ID video YouTube..."
                aria-label="Link hoặc ID video YouTube"
                className="w-full min-h-[44px] px-3.5 pr-10 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:border-blue-600 focus:bg-white focus:outline-none text-sm text-slate-900 placeholder:text-slate-400"
              />
              {fetchingMeta && (
                <Loader2
                  className="w-4 h-4 text-blue-600 animate-spin absolute right-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
              )}
            </div>

            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder={
                fetchingMeta
                  ? 'Đang lấy tiêu đề video...'
                  : 'Tiêu đề hiển thị cho bé (tự động hoặc tự nhập)'
              }
              aria-label="Tiêu đề video"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:border-blue-600 focus:bg-white focus:outline-none text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>

          {/* Topic Selector */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-slate-600 block">Chủ đề video</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {VIDEO_TOPICS.map((topic) => {
                const active = selectedTopic === topic;
                return (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => setSelectedTopic(topic)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {topic}
                  </button>
                );
              })}
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-xs font-medium text-red-600">
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {submitting ? 'Đang kiểm tra an toàn...' : 'Thêm vào danh sách an toàn'}
            </span>
          </button>
        </form>
      </section>

      {/* Approved Video List with Enable/Disable, Edit & Delete */}
      <section className="bg-white rounded-3xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Danh sách video đã duyệt ({enabledCount}/{videos.length} bật)
            </h3>
            <p className="text-xs text-slate-500">
              Chỉ các video đang bật mới hiển thị trên màn hình của trẻ.
            </p>
          </div>
          <button
            type="button"
            onClick={onRestoreDefaults}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Video mẫu</span>
          </button>
        </div>

        {videos.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-2xl">
            Chưa có video nào trong danh sách. Hãy thêm link mới hoặc nhấn “Video mẫu”.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {videos.map((video) => {
              const isEditing = editingId === video.id;
              return (
                <div key={video.id} className="py-3 space-y-2.5">
                  <div className="flex items-start gap-3">
                    <ManagerThumb youtubeId={video.youtubeId} title={video.title} />

                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-sm font-semibold leading-snug line-clamp-2 ${
                          video.enabled ? 'text-slate-900' : 'text-slate-400 line-through'
                        }`}
                      >
                        {video.title}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 truncate">
                        <span>{video.topic}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{video.channel}</span>
                      </div>
                    </div>

                    {/* Enable / Disable switch */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={video.enabled}
                      aria-label={`Bật hoặc tắt video ${video.title}`}
                      onClick={() => onUpdateVideo(video.id, { enabled: !video.enabled })}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors mt-0.5 ${
                        video.enabled ? 'bg-emerald-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                          video.enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {isEditing ? (
                    <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200 space-y-2.5">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => {
                          setEditTitle(e.target.value);
                          if (editError) setEditError(null);
                        }}
                        aria-label="Sửa tiêu đề video"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 focus:border-blue-600 focus:outline-none text-sm text-slate-900"
                      />
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {VIDEO_TOPICS.map((topic) => (
                          <button
                            key={topic}
                            type="button"
                            onClick={() => setEditTopic(topic)}
                            className={`min-h-[38px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                              editTopic === topic
                                ? 'bg-blue-600 text-white'
                                : 'bg-white border border-slate-200 text-slate-700'
                            }`}
                          >
                            {topic}
                          </button>
                        ))}
                      </div>
                      {editError && (
                        <p role="alert" className="text-xs font-medium text-red-600">
                          {editError}
                        </p>
                      )}
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditError(null);
                          }}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Hủy</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => saveEdit(video)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Lưu thay đổi</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => startEditing(video)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteVideo(video.id)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
