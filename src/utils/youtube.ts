import type { ApprovedVideo } from '../types/guard';

export const APPROVED_VIDEOS_STORAGE_KEY = 'kideye_approved_videos_v1';

export function parseYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Direct 11-character YouTube video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  let candidateUrl = trimmed;
  if (!/^https?:\/\//i.test(candidateUrl)) {
    candidateUrl = `https://${candidateUrl}`;
  }

  try {
    const url = new URL(candidateUrl);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();

    // youtu.be/VIDEO_ID
    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0];
      if (seg && /^[a-zA-Z0-9_-]{11}$/.test(seg)) {
        return seg;
      }
    }

    // youtube.com / m.youtube.com / music.youtube.com / youtube-nocookie.com
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      // /watch?v=VIDEO_ID
      const vParam = url.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
        return vParam;
      }

      // /shorts/VIDEO_ID, /embed/VIDEO_ID, /live/VIDEO_ID, /v/VIDEO_ID
      const parts = url.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        ['shorts', 'embed', 'live', 'v'].includes(parts[0].toLowerCase())
      ) {
        const idPart = parts[1];
        if (/^[a-zA-Z0-9_-]{11}$/.test(idPart)) {
          return idPart;
        }
      }
    }
  } catch {
    // Fallback regex extraction for partial pasted strings
    const match = trimmed.match(
      /(?:v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([a-zA-Z0-9_-]{11})/
    );
    if (match && match[1]) {
      return match[1];
    }
  }

  return null;
}

export async function fetchYouTubeVideoMeta(
  youtubeId: string
): Promise<{ title: string; channel: string } | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);

  try {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${youtubeId}`
    )}&format=json`;
    const res = await fetch(endpoint, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; author_name?: string };
    if (!data.title) return null;
    return {
      title: data.title.trim(),
      channel: data.author_name?.trim() || 'YouTube',
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export const DEFAULT_APPROVED_VIDEOS: ApprovedVideo[] = [
  {
    id: 'seed_abc_song',
    youtubeId: '75p-N9YKqNo',
    sourceUrl: 'https://www.youtube.com/watch?v=75p-N9YKqNo',
    title: 'The ABC Song — Học bảng chữ cái tiếng Anh',
    channel: 'KidsTV123',
    topic: 'Học tập',
    enabled: true,
    createdAt: 1700000001000,
  },
  {
    id: 'seed_solar_system',
    youtubeId: 'Qd6nLM2QlWw',
    sourceUrl: 'https://www.youtube.com/watch?v=Qd6nLM2QlWw',
    title: 'Khám phá Hệ Mặt Trời — Khoa học vũ trụ cho bé',
    channel: 'Free School',
    topic: 'Học tập',
    enabled: true,
    createdAt: 1700000002000,
  },
  {
    id: 'seed_happy_song',
    youtubeId: 'l4WNrvVjiTw',
    sourceUrl: 'https://www.youtube.com/watch?v=l4WNrvVjiTw',
    title: "If You're Happy — Bài hát vận động & cảm xúc",
    channel: 'Super Simple Songs',
    topic: 'Âm nhạc',
    enabled: true,
    createdAt: 1700000003000,
  },
  {
    id: 'seed_wheels_bus',
    youtubeId: 'GzrjwOQpAl0',
    sourceUrl: 'https://www.youtube.com/watch?v=GzrjwOQpAl0',
    title: 'The Wheels On The Bus — Câu chuyện chuyến xe buýt',
    channel: 'Super Simple Songs',
    topic: 'Kể chuyện',
    enabled: true,
    createdAt: 1700000004000,
  },
  {
    id: 'seed_counting_1_10',
    youtubeId: 'DR-cfDsHCGA',
    sourceUrl: 'https://www.youtube.com/watch?v=DR-cfDsHCGA',
    title: 'Counting 1–10 — Tập đếm số và quan sát',
    channel: 'The Singing Walrus',
    topic: 'Kỹ năng',
    enabled: true,
    createdAt: 1700000005000,
  },
  {
    id: 'seed_head_shoulders',
    youtubeId: 'h4eueDYPTIg',
    sourceUrl: 'https://www.youtube.com/watch?v=h4eueDYPTIg',
    title: 'Head, Shoulders, Knees & Toes — Vận động cơ thể',
    channel: 'ChuChu TV',
    topic: 'Kỹ năng',
    enabled: true,
    createdAt: 1700000006000,
  },
];

export function loadApprovedVideos(): ApprovedVideo[] {
  try {
    const raw = localStorage.getItem(APPROVED_VIDEOS_STORAGE_KEY);
    if (!raw) return DEFAULT_APPROVED_VIDEOS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_APPROVED_VIDEOS;

    const valid = parsed.filter(
      (item): item is ApprovedVideo =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.youtubeId === 'string' &&
        /^[a-zA-Z0-9_-]{11}$/.test(item.youtubeId) &&
        typeof item.title === 'string' &&
        typeof item.topic === 'string' &&
        typeof item.enabled === 'boolean'
    );

    return valid.length > 0 ? valid : parsed.length === 0 ? [] : DEFAULT_APPROVED_VIDEOS;
  } catch {
    return DEFAULT_APPROVED_VIDEOS;
  }
}

export function saveApprovedVideos(videos: ApprovedVideo[]): void {
  try {
    localStorage.setItem(APPROVED_VIDEOS_STORAGE_KEY, JSON.stringify(videos));
  } catch {
    // Ignore storage quota issues in Safari Private Mode
  }
}
