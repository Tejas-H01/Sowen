import type { TaskLifecycleStatus } from './time.js';

export type EstimationConfidence = 'unestimated' | 'cold_start' | 'low' | 'medium' | 'high';
export type EstimationBasis = 'unestimated' | 'cold_start' | 'category' | 'user_wide';
export type EstimationFeedbackStatus = 'none' | 'accepted' | 'dismissed';

export const ESTIMATION_POLICY = {
  MIN_SAMPLE_ACTUAL_SECONDS: 60,
  MIN_SAMPLES_FOR_CALIBRATION: 3,
  MEDIUM_CONFIDENCE_SAMPLES: 8,
  HIGH_CONFIDENCE_SAMPLES: 15,
  SAMPLE_RATIO_MIN: 0.25,
  SAMPLE_RATIO_MAX: 4.0,
  ADJUSTMENT_FACTOR_MIN: 0.5,
  ADJUSTMENT_FACTOR_MAX: 2.5,
} as const;

export interface HistoricalTaskEffortSample {
  category: string;
  status: TaskLifecycleStatus;
  originalEstimateMinutes: number | null;
  actualEffortSeconds: number;
  completedAt: Date | null;
}

export interface CategoryRatioBaseline {
  sampleCount: number;
  medianRatio: number;
  boundedFactor: number;
  confidence: Exclude<EstimationConfidence, 'unestimated'>;
}

export interface UserEstimationBaseline {
  overall: CategoryRatioBaseline | null;
  overallSampleCount: number;
  byCategory: Record<string, CategoryRatioBaseline>;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeMedian(values: readonly number[]): number {
  if (values.length === 0) {
    throw new RangeError('Cannot compute median of an empty array');
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 1;
  }
  const left = sorted[mid - 1] ?? 1;
  const right = sorted[mid] ?? 1;
  return (left + right) / 2;
}

export function classifySampleConfidence(
  sampleCount: number,
): Exclude<EstimationConfidence, 'unestimated'> {
  if (sampleCount < ESTIMATION_POLICY.MIN_SAMPLES_FOR_CALIBRATION) {
    return 'cold_start';
  }
  if (sampleCount < ESTIMATION_POLICY.MEDIUM_CONFIDENCE_SAMPLES) {
    return 'low';
  }
  if (sampleCount < ESTIMATION_POLICY.HIGH_CONFIDENCE_SAMPLES) {
    return 'medium';
  }
  return 'high';
}

function buildBaselineFromRatios(ratios: readonly number[]): CategoryRatioBaseline | null {
  if (ratios.length < ESTIMATION_POLICY.MIN_SAMPLES_FOR_CALIBRATION) {
    return null;
  }
  const medianRatio = computeMedian(ratios);
  const boundedFactor = clamp(
    medianRatio,
    ESTIMATION_POLICY.ADJUSTMENT_FACTOR_MIN,
    ESTIMATION_POLICY.ADJUSTMENT_FACTOR_MAX,
  );
  return {
    sampleCount: ratios.length,
    medianRatio: Math.round(medianRatio * 1000) / 1000,
    boundedFactor: Math.round(boundedFactor * 1000) / 1000,
    confidence: classifySampleConfidence(ratios.length),
  };
}

/**
 * Builds deterministic category-level and user-wide historical estimation baselines.
 * Excludes incomplete tasks, unestimated tasks, and tasks without meaningful actual effort.
 */
export function buildUserEstimationBaseline(
  samples: readonly HistoricalTaskEffortSample[],
): UserEstimationBaseline {
  const allRatios: number[] = [];
  const categoryRatios = new Map<string, number[]>();

  for (const sample of samples) {
    if (sample.status !== 'completed' || !sample.completedAt) {
      continue;
    }
    if (sample.originalEstimateMinutes === null || sample.originalEstimateMinutes <= 0) {
      continue;
    }
    if (sample.actualEffortSeconds < ESTIMATION_POLICY.MIN_SAMPLE_ACTUAL_SECONDS) {
      continue;
    }

    const actualMinutes = sample.actualEffortSeconds / 60;
    const rawRatio = actualMinutes / sample.originalEstimateMinutes;
    const boundedSampleRatio = clamp(
      rawRatio,
      ESTIMATION_POLICY.SAMPLE_RATIO_MIN,
      ESTIMATION_POLICY.SAMPLE_RATIO_MAX,
    );

    allRatios.push(boundedSampleRatio);
    const list = categoryRatios.get(sample.category) ?? [];
    list.push(boundedSampleRatio);
    categoryRatios.set(sample.category, list);
  }

  const byCategory: Record<string, CategoryRatioBaseline> = {};
  for (const [category, ratios] of categoryRatios.entries()) {
    const baseline = buildBaselineFromRatios(ratios);
    if (baseline) {
      byCategory[category] = baseline;
    }
  }

  return {
    overall: buildBaselineFromRatios(allRatios),
    overallSampleCount: allRatios.length,
    byCategory,
  };
}

export interface TaskEstimationInput {
  category: string;
  status: TaskLifecycleStatus;
  originalEstimateMinutes: number | null;
  acceptedEstimateMinutes: number | null;
  remainingEffortOverrideMinutes: number | null;
  feedbackStatus: EstimationFeedbackStatus;
  actualEffortSeconds: number;
}

export interface TaskEstimationResult {
  originalEstimateMinutes: number | null;
  suggestedAdjustedMinutes: number | null;
  effectiveEstimateMinutes: number | null;
  actualEffortMinutes: number;
  remainingEffortMinutes: number | null;
  isOverEstimate: boolean;
  confidence: EstimationConfidence;
  basis: EstimationBasis;
  sampleCount: number;
  adjustmentFactor: number;
  feedbackStatus: EstimationFeedbackStatus;
  explanation: string;
}

/**
 * Evaluates personalized adjusted estimate, remaining effort, and explanation for a task.
 * Never mutates or overwrites the user's original estimate.
 */
export function evaluateTaskEstimation(
  task: TaskEstimationInput,
  baseline: UserEstimationBaseline,
): TaskEstimationResult {
  const actualEffortMinutes = Math.round(task.actualEffortSeconds / 60);

  if (task.originalEstimateMinutes === null || task.originalEstimateMinutes <= 0) {
    return {
      originalEstimateMinutes: null,
      suggestedAdjustedMinutes: null,
      effectiveEstimateMinutes: null,
      actualEffortMinutes,
      remainingEffortMinutes: task.status === 'completed' ? 0 : task.remainingEffortOverrideMinutes,
      isOverEstimate: false,
      confidence: 'unestimated',
      basis: 'unestimated',
      sampleCount: 0,
      adjustmentFactor: 1,
      feedbackStatus: task.feedbackStatus,
      explanation: 'No original estimate set; add an estimate to enable workload calibration.',
    };
  }

  const categoryBaseline = baseline.byCategory[task.category] ?? null;
  const chosenBaseline = categoryBaseline ?? baseline.overall;

  let basis: EstimationBasis = 'cold_start';
  let confidence: EstimationConfidence = 'cold_start';
  let sampleCount = baseline.overallSampleCount;
  let adjustmentFactor = 1;
  let suggestedAdjustedMinutes = task.originalEstimateMinutes;
  let explanation = `Only ${baseline.overallSampleCount} completed estimated task${baseline.overallSampleCount === 1 ? '' : 's'} with tracked effort so far (need ${ESTIMATION_POLICY.MIN_SAMPLES_FOR_CALIBRATION}+); retaining your original ${task.originalEstimateMinutes}m estimate.`;

  if (chosenBaseline) {
    basis = categoryBaseline ? 'category' : 'user_wide';
    confidence = chosenBaseline.confidence;
    sampleCount = chosenBaseline.sampleCount;
    adjustmentFactor = chosenBaseline.boundedFactor;
    suggestedAdjustedMinutes = Math.max(
      1,
      Math.round(task.originalEstimateMinutes * adjustmentFactor),
    );

    const scopeLabel =
      basis === 'category' ? `completed ${task.category} tasks` : 'completed tasks across categories';
    explanation = `Based on ${sampleCount} ${scopeLabel} (median ${chosenBaseline.medianRatio.toFixed(2)}x original estimate), a ${task.originalEstimateMinutes}m estimate projects to ~${suggestedAdjustedMinutes}m.`;
  }

  let effectiveEstimateMinutes: number;
  if (task.feedbackStatus === 'accepted' && task.acceptedEstimateMinutes !== null) {
    effectiveEstimateMinutes = task.acceptedEstimateMinutes;
  } else if (task.feedbackStatus === 'dismissed') {
    effectiveEstimateMinutes = task.originalEstimateMinutes;
  } else {
    effectiveEstimateMinutes = suggestedAdjustedMinutes;
  }

  let remainingEffortMinutes: number;
  if (task.status === 'completed') {
    remainingEffortMinutes = 0;
  } else if (task.remainingEffortOverrideMinutes !== null) {
    remainingEffortMinutes = Math.max(0, task.remainingEffortOverrideMinutes);
  } else {
    remainingEffortMinutes = Math.max(0, effectiveEstimateMinutes - actualEffortMinutes);
  }

  const isOverEstimate =
    task.status === 'pending' &&
    task.remainingEffortOverrideMinutes === null &&
    actualEffortMinutes > effectiveEstimateMinutes;

  return {
    originalEstimateMinutes: task.originalEstimateMinutes,
    suggestedAdjustedMinutes,
    effectiveEstimateMinutes,
    actualEffortMinutes,
    remainingEffortMinutes,
    isOverEstimate,
    confidence,
    basis,
    sampleCount,
    adjustmentFactor,
    feedbackStatus: task.feedbackStatus,
    explanation,
  };
}
