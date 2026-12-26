import type { Municipality } from './geo/municipalities.js';

/** One satellite detection. A fire can show up in more than one. */
export interface Hotspot {
  lat: number;
  lon: number;
  /** Milliseconds since the epoch, UTC. */
  detectedAt: number;
  satellite: string;
  municipality: Municipality;
  /** Only the daily file has these two. */
  biome: string | null;
  frp: number | null;
}

export type FeedName = 'tenMinute' | 'daily';

export interface FeedState {
  lastAttemptAt: number | null;
  lastSuccessAt: number | null;
  consecutiveFailures: number;
  filesLoaded: number;
  filesMissing: number;
}

export type Clock = () => number;

export const HOUR_MS = 3_600_000;
export const WINDOW_HOURS = 48;
export const WINDOW_MS = WINDOW_HOURS * HOUR_MS;
