export type GuardStatus =
  | 'idle'
  | 'initializing'
  | 'safe'
  | 'too_close'
  | 'locked'
  | 'recovering'
  | 'no_face'
  | 'error';

export interface GuardSettings {
  thresholdCm: number;
  soundEnabled: boolean;
  debugMode: boolean;
  autoLockOnStart: boolean;
  pinLockEnabled: boolean;
  allowChildUrlInput: boolean;
  pinCode: string;
  calibrationFactor: number;
}

export const VIDEO_TOPICS = ['Học tập', 'Kể chuyện', 'Âm nhạc', 'Kỹ năng'] as const;

export interface ApprovedVideo {
  id: string;
  youtubeId: string;
  sourceUrl: string;
  title: string;
  channel: string;
  topic: string;
  enabled: boolean;
  createdAt: number;
}

export type ContentFilterCategory =
  | 'violence'
  | 'gambling'
  | 'custom'
  | 'blacklist'
  | 'strict_mode';

export interface ContentFilterConfig {
  enabled: boolean;
  strictMode: boolean;
  customBlockedKeywords: string[];
  blacklistedVideoIds: string[];
}

export interface BlockedEventLog {
  id: string;
  timestamp: number;
  youtubeId: string | null;
  sourceUrl: string;
  title: string;
  channel: string;
  matchedKeywords: string[];
  reasonCategory: ContentFilterCategory;
  message: string;
}

export const DEFAULT_CONTENT_FILTER: ContentFilterConfig = {
  enabled: true,
  strictMode: false,
  customBlockedKeywords: [],
  blacklistedVideoIds: [],
};

export interface DebugTelemetry {
  rawDistanceCm: number | null;
  smoothedDistanceCm: number | null;
  ipdPx: number | null;
  irisLeftPx: number | null;
  irisRightPx: number | null;
  faceWidthPx: number | null;
  yawCompensation: number | null;
  matrixZCm: number | null;
  inferenceMs: number;
  fps: number;
  videoWidth: number;
  videoHeight: number;
  delegate: 'GPU' | 'CPU';
  faceDetected: boolean;
  recoveryElapsedMs: number;
  recoveryTargetMs: number;
}

export interface EyeOverlayPoints {
  leftIris: { x: number; y: number } | null;
  rightIris: { x: number; y: number } | null;
  leftOuterCorner: { x: number; y: number } | null;
  rightOuterCorner: { x: number; y: number } | null;
  faceBox: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  } | null;
  ipdPx: number | null;
}

export const DEFAULT_PIN = '1234';
export const RECOVERY_DURATION_MS = 3000;

export const DEFAULT_SETTINGS: GuardSettings = {
  thresholdCm: 35,
  soundEnabled: true,
  debugMode: false,
  autoLockOnStart: true,
  pinLockEnabled: true,
  allowChildUrlInput: false,
  pinCode: DEFAULT_PIN,
  calibrationFactor: 1.0,
};
