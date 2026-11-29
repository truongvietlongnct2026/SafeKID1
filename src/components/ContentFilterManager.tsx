import { useState, type FormEvent } from 'react';
import {
  Ban,
  ChevronDown,
  ChevronUp,
  History,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { BlockedEventLog, ContentFilterConfig } from '../types/guard';
import { GAMBLING_KEYWORDS, VIOLENCE_KEYWORDS } from '../utils/contentFilter';
import { parseYouTubeVideoId } from '../utils/youtube';

interface ContentFilterManagerProps {
  config: ContentFilterConfig;
  blockedLogs: BlockedEventLog[];
  onToggleEnabled: () => void;
  onToggleStrictMode: () => void;
  onAddCustomKeyword: (keyword: string) => void;
  onRemoveCustomKeyword: (keyword: string) => void;
  onAddBlacklistId: (youtubeId: string) => void;
  onRemoveBlacklistId: (youtubeId: string) => void;
  onClearBlockedLogs: () => void;
}

function formatLogTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function ContentFilterManager({
  config,
  blockedLogs,
  onToggleEnabled,
  onToggleStrictMode,
  onAddCustomKeyword,
  onRemoveCustomKeyword,
  onAddBlacklistId,
  onRemoveBlacklistId,
  onClearBlockedLogs,
}: ContentFilterManagerProps) {
  const [keywordInput, setKeywordInput] = useState('');
  const [keywordError, setKeywordError] = useState<string | null>(null);
  const [blacklistInput, setBlacklistInput] = useState('');
  const [blacklistError, setBlacklistError] = useState<string | null>(null);
  const [showDefaultKeywords, setShowDefaultKeywords] = useState(false);

  const handleKeywordSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = keywordInput.trim();
    if (cleaned.length < 2) {
      setKeywordError('Vui lòng nhập từ khóa hoặc tên kênh dài ít nhất 2 ký tự.');
      return;
    }
    onAddCustomKeyword(cleaned);
    setKeywordInput('');
    setKeywordError(null);
  };

  const handleBlacklistSubmit = (e: FormEvent) => {
    e.preventDefault();
    const ytId = parseYouTubeVideoId(blacklistInput);
    if (!ytId) {
      setBlacklistError('Link hoặc ID YouTube không hợp lệ.');
      return;
    }
    onAddBlacklistId(ytId);
    setBlacklistInput('');
    setBlacklistError(null);
  };

  return (
    <div className="space-y-4">
      {/* Main Filter Toggles */}
      <section className="bg-white rounded-3xl border border-slate-200 p-4 shadow-sm space-y-4">
        {/* Auto-block Violence & Gambling Toggle */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onToggleEnabled}
            className="flex-1 min-h-[44px] flex items-center gap-3 text-left"
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                config.enabled
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Chặn bạo lực &amp; cá độ / cờ bạc
              </div>
              <div className="text-xs text-slate-500">
                {config.enabled
                  ? 'Đang bật: Tự động kiểm tra URL, tiêu đề & tên kênh'
                  : 'Đang tắt bộ lọc từ khóa tự động'}
              </div>
            </div>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={config.enabled}
            aria-label="Bật tắt bộ lọc tự động chặn bạo lực và cá độ"
            onClick={onToggleEnabled}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors ${
              config.enabled ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                config.enabled ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <hr className="border-slate-100" />

        {/* Strict Mode Toggle */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onToggleStrictMode}
            className="flex-1 min-h-[44px] flex items-center gap-3 text-left"
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                config.strictMode
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Chế độ nghiêm ngặt
              </div>
              <div className="text-xs text-slate-500 leading-relaxed">
                Chỉ cho phép phát video trong Danh sách đã duyệt và chặn mọi link ngoài chưa xác minh tiêu đề.
              </div>
            </div>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={config.strictMode}
            aria-label="Bật tắt chế độ nghiêm ngặt"
            onClick={onToggleStrictMode}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors ${
              config.strictMode ? 'bg-blue-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                config.strictMode ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Custom Blocked Keywords */}
      <section className="bg-white rounded-3xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Từ khóa cấm tùy chỉnh</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Thêm tên kênh hoặc cụm từ riêng mà phụ huynh muốn chặn.
          </p>
        </div>

        <form onSubmit={handleKeywordSubmit} className="flex gap-2">
          <input
            type="text"
            value={keywordInput}
            onChange={(e) => {
              setKeywordInput(e.target.value);
              if (keywordError) setKeywordError(null);
            }}
            placeholder="Ví dụ: tên kênh, thử thách..."
            aria-label="Nhập từ khóa cấm tùy chỉnh"
            className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:border-blue-600 focus:bg-white focus:outline-none text-sm text-slate-900 placeholder:text-slate-400"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Thêm</span>
          </button>
        </form>

        {keywordError && (
          <p role="alert" className="text-xs font-medium text-red-600">
            {keywordError}
          </p>
        )}

        {config.customBlockedKeywords.length > 0 ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {config.customBlockedKeywords.map((kw) => (
              <div
                key={kw}
                className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs font-medium"
              >
                <span>{kw}</span>
                <button
                  type="button"
                  onClick={() => onRemoveCustomKeyword(kw)}
                  aria-label={`Xóa từ khóa ${kw}`}
                  className="w-7 h-7 rounded-lg hover:bg-red-100 flex items-center justify-center text-red-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Chưa có từ khóa tùy chỉnh nào.</p>
        )}

        {/* Collapsible Built-in Keywords Inspector */}
        <div className="pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowDefaultKeywords((v) => !v)}
            className="w-full min-h-[40px] flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-slate-900"
          >
            <span>Xem từ khóa mặc định đang áp dụng</span>
            {showDefaultKeywords ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {showDefaultKeywords && (
            <div className="mt-2 space-y-2 text-xs text-slate-600 bg-slate-50 rounded-2xl p-3 border border-slate-200">
              <div>
                <span className="font-semibold text-slate-800">Nhóm bạo lực / nguy hiểm: </span>
                <span>{VIOLENCE_KEYWORDS.join(', ')}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-800">Nhóm cá độ / cờ bạc: </span>
                <span>{GAMBLING_KEYWORDS.join(', ')}</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Blacklisted Video IDs */}
      <section className="bg-white rounded-3xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Danh sách đen Video ID</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Chặn vĩnh viễn video cụ thể bằng link hoặc mã ID 11 ký tự.
          </p>
        </div>

        <form onSubmit={handleBlacklistSubmit} className="flex gap-2">
          <input
            type="text"
            value={blacklistInput}
            onChange={(e) => {
              setBlacklistInput(e.target.value);
              if (blacklistError) setBlacklistError(null);
            }}
            placeholder="Dán link hoặc ID video cần chặn..."
            aria-label="Link hoặc ID video cần đưa vào danh sách đen"
            className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:border-blue-600 focus:bg-white focus:outline-none text-sm text-slate-900 placeholder:text-slate-400"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Ban className="w-4 h-4" aria-hidden="true" />
            <span>Chặn ID</span>
          </button>
        </form>

        {blacklistError && (
          <p role="alert" className="text-xs font-medium text-red-600">
            {blacklistError}
          </p>
        )}

        {config.blacklistedVideoIds.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {config.blacklistedVideoIds.map((ytId) => (
              <div
                key={ytId}
                className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 font-mono text-xs"
              >
                <span>{ytId}</span>
                <button
                  type="button"
                  onClick={() => onRemoveBlacklistId(ytId)}
                  aria-label={`Bỏ chặn ID ${ytId}`}
                  className="w-7 h-7 rounded-lg hover:bg-slate-200 flex items-center justify-center text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent Blocked Attempts History */}
      <section className="bg-white rounded-3xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-600" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">
              Lịch sử chặn gần đây ({blockedLogs.length})
            </h3>
          </div>
          {blockedLogs.length > 0 && (
            <button
              type="button"
              onClick={onClearBlockedLogs}
              className="min-h-[38px] px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xóa lịch sử</span>
            </button>
          )}
        </div>

        {blockedLogs.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            Chưa ghi nhận video nào bị chặn.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border-t border-slate-100 max-h-64 overflow-y-auto">
            {blockedLogs.map((log) => (
              <div key={log.id} className="py-2.5 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <ShieldAlert
                      className="w-4 h-4 text-red-600 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-slate-900 line-clamp-2">
                      {log.title}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 shrink-0">
                    {formatLogTime(log.timestamp)}
                  </span>
                </div>
                <div className="pl-6 text-[11px] text-slate-500">
                  <span>Từ khóa/Lý do: </span>
                  <span className="font-medium text-red-700">
                    {log.matchedKeywords.join(', ')}
                  </span>
                  {log.channel && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span>Kênh: {log.channel}</span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
