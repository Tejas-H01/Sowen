export interface FocusElapsedInput {
  startedAt: Date;
  pausedAt: Date | null;
  accumulatedPausedMs: number;
  now: Date;
}

/**
 * Computes authoritative elapsed active focus duration in milliseconds using timestamps.
 * Never depends on interval tick counters as the source of truth.
 */
export function computeFocusElapsedMs(input: FocusElapsedInput): number {
  const effectiveEndMs = input.pausedAt ? input.pausedAt.getTime() : input.now.getTime();
  const rawElapsedMs = effectiveEndMs - input.startedAt.getTime() - input.accumulatedPausedMs;
  return Math.max(0, rawElapsedMs);
}
