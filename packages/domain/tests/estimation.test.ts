import { describe, expect, it } from 'vitest';
import {
  buildUserEstimationBaseline,
  computeMedian,
  evaluateTaskEstimation,
} from '../src/index.js';

describe('@sowen/domain adaptive estimation engine', () => {
  const completedAt = new Date('2026-12-18T10:00:00.000Z');

  it('computes odd and even medians deterministically', () => {
    expect(computeMedian([1.5, 1.0, 2.0])).toBe(1.5);
    expect(computeMedian([1.0, 1.2, 1.6, 2.0])).toBe(1.4);
  });

  it('retains original estimate on cold start (< 3 valid samples) and excludes invalid samples', () => {
    const baseline = buildUserEstimationBaseline([
      {
        category: 'Study',
        status: 'completed',
        originalEstimateMinutes: 30,
        actualEffortSeconds: 60 * 60,
        completedAt,
      },
      // Incomplete task -> excluded
      {
        category: 'Study',
        status: 'pending',
        originalEstimateMinutes: 30,
        actualEffortSeconds: 90 * 60,
        completedAt: null,
      },
      // Unestimated task -> excluded
      {
        category: 'Study',
        status: 'completed',
        originalEstimateMinutes: null,
        actualEffortSeconds: 60 * 60,
        completedAt,
      },
      // Missing meaningful actual effort (< 60s) -> excluded
      {
        category: 'Study',
        status: 'completed',
        originalEstimateMinutes: 30,
        actualEffortSeconds: 20,
        completedAt,
      },
    ]);

    expect(baseline.overallSampleCount).toBe(1);
    expect(baseline.overall).toBeNull();

    const result = evaluateTaskEstimation(
      {
        category: 'Study',
        status: 'pending',
        originalEstimateMinutes: 45,
        acceptedEstimateMinutes: null,
        remainingEffortOverrideMinutes: null,
        feedbackStatus: 'none',
        actualEffortSeconds: 0,
      },
      baseline,
    );

    expect(result.confidence).toBe('cold_start');
    expect(result.basis).toBe('cold_start');
    expect(result.suggestedAdjustedMinutes).toBe(45);
    expect(result.remainingEffortMinutes).toBe(45);
  });

  it('resists outliers via median and bounds adjustment factors', () => {
    const baseline = buildUserEstimationBaseline([
      {
        category: 'Work',
        status: 'completed',
        originalEstimateMinutes: 60,
        actualEffortSeconds: 75 * 60, // 1.25x
        completedAt,
      },
      {
        category: 'Work',
        status: 'completed',
        originalEstimateMinutes: 60,
        actualEffortSeconds: 78 * 60, // 1.30x
        completedAt,
      },
      {
        category: 'Work',
        status: 'completed',
        originalEstimateMinutes: 60,
        actualEffortSeconds: 600 * 60, // 10x extreme outlier (clamped to 4.0x, median stays 1.30x!)
        completedAt,
      },
    ]);

    expect(baseline.byCategory['Work']?.confidence).toBe('low');
    expect(baseline.byCategory['Work']?.boundedFactor).toBe(1.3);

    const evaluated = evaluateTaskEstimation(
      {
        category: 'Work',
        status: 'pending',
        originalEstimateMinutes: 60,
        acceptedEstimateMinutes: null,
        remainingEffortOverrideMinutes: null,
        feedbackStatus: 'none',
        actualEffortSeconds: 30 * 60,
      },
      baseline,
    );

    expect(evaluated.basis).toBe('category');
    expect(evaluated.suggestedAdjustedMinutes).toBe(78);
    expect(evaluated.actualEffortMinutes).toBe(30);
    expect(evaluated.remainingEffortMinutes).toBe(48);
  });

  it('falls back to user-wide baseline when category has fewer than 3 samples', () => {
    const baseline = buildUserEstimationBaseline([
      {
        category: 'Work',
        status: 'completed',
        originalEstimateMinutes: 40,
        actualEffortSeconds: 60 * 60, // 1.5x
        completedAt,
      },
      {
        category: 'Work',
        status: 'completed',
        originalEstimateMinutes: 40,
        actualEffortSeconds: 60 * 60, // 1.5x
        completedAt,
      },
      {
        category: 'Study',
        status: 'completed',
        originalEstimateMinutes: 40,
        actualEffortSeconds: 60 * 60, // 1.5x
        completedAt,
      },
    ]);

    const evaluated = evaluateTaskEstimation(
      {
        category: 'Health', // 0 Health samples, 3 overall samples
        status: 'pending',
        originalEstimateMinutes: 20,
        acceptedEstimateMinutes: null,
        remainingEffortOverrideMinutes: null,
        feedbackStatus: 'none',
        actualEffortSeconds: 0,
      },
      baseline,
    );

    expect(evaluated.basis).toBe('user_wide');
    expect(evaluated.confidence).toBe('low');
    expect(evaluated.suggestedAdjustedMinutes).toBe(30);
  });

  it('keeps unestimated tasks unestimated and handles over-estimate tasks with non-negative remaining effort', () => {
    const emptyBaseline = buildUserEstimationBaseline([]);

    const unestimated = evaluateTaskEstimation(
      {
        category: 'Personal',
        status: 'pending',
        originalEstimateMinutes: null,
        acceptedEstimateMinutes: null,
        remainingEffortOverrideMinutes: null,
        feedbackStatus: 'none',
        actualEffortSeconds: 15 * 60,
      },
      emptyBaseline,
    );
    expect(unestimated.confidence).toBe('unestimated');
    expect(unestimated.suggestedAdjustedMinutes).toBeNull();
    expect(unestimated.remainingEffortMinutes).toBeNull();

    const overEstimate = evaluateTaskEstimation(
      {
        category: 'Personal',
        status: 'pending',
        originalEstimateMinutes: 30,
        acceptedEstimateMinutes: null,
        remainingEffortOverrideMinutes: null,
        feedbackStatus: 'none',
        actualEffortSeconds: 50 * 60,
      },
      emptyBaseline,
    );
    expect(overEstimate.isOverEstimate).toBe(true);
    expect(overEstimate.remainingEffortMinutes).toBe(0);

    const revised = evaluateTaskEstimation(
      {
        category: 'Personal',
        status: 'pending',
        originalEstimateMinutes: 30,
        acceptedEstimateMinutes: null,
        remainingEffortOverrideMinutes: 20,
        feedbackStatus: 'none',
        actualEffortSeconds: 50 * 60,
      },
      emptyBaseline,
    );
    expect(revised.remainingEffortMinutes).toBe(20);
    expect(revised.isOverEstimate).toBe(false);
  });
});
