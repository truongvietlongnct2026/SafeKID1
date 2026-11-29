import {
  DEFAULT_CONTENT_FILTER,
  type ApprovedVideo,
  type BlockedEventLog,
  type ContentFilterCategory,
  type ContentFilterConfig,
} from '../types/guard';
import { fetchYouTubeVideoMeta } from './youtube';

export const CONTENT_FILTER_STORAGE_KEY = 'kideye_content_filter_v1';
export const BLOCKED_LOGS_STORAGE_KEY = 'kideye_blocked_logs_v1';

export const STANDARD_BLOCK_MESSAGE =
  'Video này bị chặn do có dấu hiệu nội dung không phù hợp (bạo lực hoặc cá độ/cờ bạc).';

export const STRICT_MODE_UNAPPROVED_MESSAGE =
  'Chế độ nghiêm ngặt đang bật: Chỉ cho phép phát các video nằm trong danh sách phụ huynh đã duyệt trước.';

export const STRICT_MODE_UNVERIFIED_MESSAGE =
  'Chế độ nghiêm ngặt đang bật: Đã chặn liên kết vì chưa xác minh được tiêu đề an toàn.';

export const VIOLENCE_KEYWORDS: string[] = [
  'đánh nhau',
  'bạo lực',
  'máu me',
  'chém giết',
  'súng đạn',
  'hành hạ',
  'kinh dị',
  'thử thách nguy hiểm',
  'đâm chém',
  'tra tấn',
  'giết người',
  'violence',
  'violent',
  'blood',
  'bloody',
  'gore',
  'fight',
  'fighting',
  'weapon',
  'weapons',
  'killing',
  'murder',
  'brutal',
];

export const GAMBLING_KEYWORDS: string[] = [
  'cá độ',
  'cờ bạc',
  'tài xỉu',
  'xóc đĩa',
  'lô đề',
  'nổ hũ',
  'bắn cá đổi thưởng',
  'nhà cái',
  'kèo bóng',
  'cá cược',
  'soi kèo',
  'đánh bài',
  'casino',
  'betting',
  'gambling',
  'gamble',
  'slot',
  'slots',
  'poker',
  'jackpot',
  'sportsbook',
  'kubet',
  'sunwin',
  'go88',
  '789club',
  '1xbet',
];

export function normalizeForMatching(text: string): string {
  return text
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(normalizedText: string, rawKeyword: string, isCustom = false): boolean {
  const normKw = normalizeForMatching(rawKeyword);
  if (!normKw || !normalizedText) return false;

  // Word-boundary match prevents false positives like "alphabet" matching "bet"
  const boundaryRegex = new RegExp(`(^|\\s)${escapeRegExp(normKw)}(\\s|$)`);
  if (boundaryRegex.test(normalizedText)) {
    return true;
  }

  // For multi-character custom keywords (e.g. "nhacai88"), allow substring match inside tokens
  if (isCustom && normKw.length >= 4 && !normKw.includes(' ')) {
    return normalizedText.replace(/\s+/g, '').includes(normKw);
  }

  return false;
}

export interface ContentEvaluationResult {
  allowed: boolean;
  reasonCategory: ContentFilterCategory | null;
  matchedKeywords: string[];
  message: string;
  resolvedTitle: string;
  resolvedChannel: string;
  verifiedMeta: boolean;
}

export function evaluateTextAgainstFilter(params: {
  youtubeId: string | null;
  sourceUrl: string;
  title: string;
  channel: string;
  config: ContentFilterConfig;
}): {
  blocked: boolean;
  reasonCategory: ContentFilterCategory | null;
  matchedKeywords: string[];
  message: string;
} {
  const { youtubeId, sourceUrl, title, channel, config } = params;

  if (youtubeId && config.blacklistedVideoIds.includes(youtubeId)) {
    return {
      blocked: true,
      reasonCategory: 'blacklist',
      matchedKeywords: [`ID:${youtubeId}`],
      message: STANDARD_BLOCK_MESSAGE,
    };
  }

  if (!config.enabled) {
    return {
      blocked: false,
      reasonCategory: null,
      matchedKeywords: [],
      message: '',
    };
  }

  const combinedNormalized = normalizeForMatching(`${sourceUrl} ${title} ${channel}`);

  const violenceMatches = VIOLENCE_KEYWORDS.filter((kw) =>
    matchesKeyword(combinedNormalized, kw, false)
  );
  const gamblingMatches = GAMBLING_KEYWORDS.filter((kw) =>
    matchesKeyword(combinedNormalized, kw, false)
  );
  const customMatches = config.customBlockedKeywords.filter((kw) =>
    matchesKeyword(combinedNormalized, kw, true)
  );

  const allMatches = Array.from(
    new Set([...violenceMatches, ...gamblingMatches, ...customMatches])
  );

  if (allMatches.length > 0) {
    const reasonCategory: ContentFilterCategory =
      customMatches.length > 0 && violenceMatches.length === 0 && gamblingMatches.length === 0
        ? 'custom'
        : gamblingMatches.length >= violenceMatches.length
          ? 'gambling'
          : 'violence';

    return {
      blocked: true,
      reasonCategory,
      matchedKeywords: allMatches,
      message: STANDARD_BLOCK_MESSAGE,
    };
  }

  return {
    blocked: false,
    reasonCategory: null,
    matchedKeywords: [],
    message: '',
  };
}

export async function evaluateVideoBeforePlay(params: {
  youtubeId: string;
  sourceUrl: string;
  knownTitle?: string;
  knownChannel?: string;
  isFromApprovedList: boolean;
  approvedVideos: ApprovedVideo[];
  config: ContentFilterConfig;
}): Promise<ContentEvaluationResult> {
  const {
    youtubeId,
    sourceUrl,
    knownTitle,
    knownChannel,
    isFromApprovedList,
    approvedVideos,
    config,
  } = params;

  // 1. Check strict mode first when playing an external / non-approved video
  const isApprovedEnabled =
    isFromApprovedList ||
    approvedVideos.some((v) => v.youtubeId === youtubeId && v.enabled);

  if (config.strictMode && !isApprovedEnabled) {
    return {
      allowed: false,
      reasonCategory: 'strict_mode',
      matchedKeywords: ['Chế độ nghiêm ngặt'],
      message: STRICT_MODE_UNAPPROVED_MESSAGE,
      resolvedTitle: knownTitle || `Video (${youtubeId})`,
      resolvedChannel: knownChannel || 'Liên kết ngoài',
      verifiedMeta: false,
    };
  }

  // 2. Fetch live oEmbed metadata if title/channel aren't already verified
  let resolvedTitle = knownTitle?.trim() || '';
  let resolvedChannel = knownChannel?.trim() || '';
  let verifiedMeta = Boolean(resolvedTitle && resolvedChannel);

  if (!verifiedMeta) {
    const meta = await fetchYouTubeVideoMeta(youtubeId);
    if (meta) {
      if (!resolvedTitle) resolvedTitle = meta.title;
      if (!resolvedChannel) resolvedChannel = meta.channel;
      verifiedMeta = true;
    }
  }

  // 3. In strict mode, block any external video whose title couldn't be verified
  if (config.strictMode && !verifiedMeta && !isApprovedEnabled) {
    return {
      allowed: false,
      reasonCategory: 'strict_mode',
      matchedKeywords: ['Chưa xác minh tiêu đề'],
      message: STRICT_MODE_UNVERIFIED_MESSAGE,
      resolvedTitle: resolvedTitle || `Video (${youtubeId})`,
      resolvedChannel: resolvedChannel || 'Không rõ kênh',
      verifiedMeta: false,
    };
  }

  const textCheck = evaluateTextAgainstFilter({
    youtubeId,
    sourceUrl,
    title: resolvedTitle,
    channel: resolvedChannel,
    config,
  });

  if (textCheck.blocked) {
    return {
      allowed: false,
      reasonCategory: textCheck.reasonCategory,
      matchedKeywords: textCheck.matchedKeywords,
      message: textCheck.message,
      resolvedTitle: resolvedTitle || `Video (${youtubeId})`,
      resolvedChannel: resolvedChannel || 'YouTube',
      verifiedMeta,
    };
  }

  return {
    allowed: true,
    reasonCategory: null,
    matchedKeywords: [],
    message: '',
    resolvedTitle: resolvedTitle || `Video (${youtubeId})`,
    resolvedChannel: resolvedChannel || 'YouTube',
    verifiedMeta,
  };
}

export function loadContentFilterConfig(): ContentFilterConfig {
  try {
    const raw = localStorage.getItem(CONTENT_FILTER_STORAGE_KEY);
    if (!raw) return DEFAULT_CONTENT_FILTER;
    const parsed = JSON.parse(raw) as Partial<ContentFilterConfig>;
    return {
      enabled:
        typeof parsed.enabled === 'boolean'
          ? parsed.enabled
          : DEFAULT_CONTENT_FILTER.enabled,
      strictMode:
        typeof parsed.strictMode === 'boolean'
          ? parsed.strictMode
          : DEFAULT_CONTENT_FILTER.strictMode,
      customBlockedKeywords: Array.isArray(parsed.customBlockedKeywords)
        ? parsed.customBlockedKeywords.filter((k): k is string => typeof k === 'string')
        : [],
      blacklistedVideoIds: Array.isArray(parsed.blacklistedVideoIds)
        ? parsed.blacklistedVideoIds.filter(
            (id): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id)
          )
        : [],
    };
  } catch {
    return DEFAULT_CONTENT_FILTER;
  }
}

export function saveContentFilterConfig(config: ContentFilterConfig): void {
  try {
    localStorage.setItem(CONTENT_FILTER_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore Safari Private Mode storage errors
  }
}

export function loadBlockedLogs(): BlockedEventLog[] {
  try {
    const raw = localStorage.getItem(BLOCKED_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BlockedEventLog =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.timestamp === 'number' &&
        typeof item.message === 'string'
    );
  } catch {
    return [];
  }
}

export function saveBlockedLogs(logs: BlockedEventLog[]): void {
  try {
    localStorage.setItem(BLOCKED_LOGS_STORAGE_KEY, JSON.stringify(logs.slice(0, 30)));
  } catch {
    // Ignore Safari Private Mode storage errors
  }
}
