import { useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  GitBranch,
  Lock,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { TaskDto } from '@sowen/contracts';
import {
  useAcceptEstimationMutation,
  useDismissEstimationMutation,
  useReviseRemainingEffortMutation,
} from '../hooks/useTasks';
import { formatDateTimeInTimezone, formatEffortHuman } from '../lib/dateFormat';
import { CategoryBadge, DeadlineBadge, PriorityBadge } from './TaskBadges';

export interface TaskCardProps {
  task: TaskDto;
  timezone: string;
  onComplete: (task: TaskDto) => void;
  onReopen: (task: TaskDto) => void;
  onEdit: (task: TaskDto) => void;
  onDelete: (task: TaskDto) => void;
  isBusy?: boolean;
}

export function TaskCard({
  task,
  timezone,
  onComplete,
  onReopen,
  onEdit,
  onDelete,
  isBusy = false,
}: TaskCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [showEstimationDetails, setShowEstimationDetails] = useState(false);
  const [revisingRemaining, setRevisingRemaining] = useState(false);
  const [remainingInput, setRemainingInput] = useState('');
  const isCompleted = task.status === 'completed';

  const acceptEstimation = useAcceptEstimationMutation();
  const dismissEstimation = useDismissEstimationMutation();
  const reviseRemaining = useReviseRemainingEffortMutation();

  const { estimation, dependencies } = task;
  const isBlocked = !isCompleted && dependencies.isBlocked;
  const hasCalibrationSuggestion =
    !isCompleted &&
    estimation.originalEstimateMinutes !== null &&
    estimation.suggestedAdjustedMinutes !== null &&
    estimation.suggestedAdjustedMinutes !== estimation.originalEstimateMinutes &&
    estimation.feedbackStatus === 'none';

  const actionBusy =
    isBusy ||
    acceptEstimation.isPending ||
    dismissEstimation.isPending ||
    reviseRemaining.isPending;

  return (
    <article
      className={`rounded-lg border bg-white p-4 transition-colors ${
        isCompleted ? 'border-stone-200/80 bg-stone-50/70' : 'border-stone-200'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <button
            type="button"
            disabled={isBusy || isBlocked}
            title={
              isBlocked
                ? dependencies.blockingReasons[0] ?? 'Blocked by prerequisite'
                : isCompleted
                  ? 'Reopen task'
                  : 'Mark completed'
            }
            onClick={() => (isCompleted ? onReopen(task) : onComplete(task))}
            aria-label={isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`}
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2f5d46] ${
              isCompleted
                ? 'border-[#2f5d46] bg-[#2f5d46] text-white hover:bg-[#234735]'
                : isBlocked
                  ? 'cursor-not-allowed border-stone-200 bg-stone-100 text-stone-400'
                  : 'border-stone-300 bg-white text-transparent hover:border-[#2f5d46]'
            }`}
          >
            {isBlocked ? (
              <Lock className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <div className="min-w-0 flex-1 space-y-1.5">
            <h3
              className={`text-sm font-medium break-words ${
                isCompleted ? 'text-stone-500 line-through' : 'text-stone-900'
              }`}
            >
              {task.title}
            </h3>

            {task.description && (
              <p className="text-xs leading-relaxed text-stone-600 break-words">
                {task.description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <PriorityBadge priority={task.priority} />
              <CategoryBadge category={task.category} />
              <DeadlineBadge status={task.status} condition={task.deadlineCondition} />

              {task.dueAt && (
                <span className="inline-flex items-center gap-1 text-xs text-stone-500">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatDateTimeInTimezone(task.dueAt, timezone)}
                </span>
              )}

              {task.originalEstimateMinutes !== null && (
                <button
                  type="button"
                  onClick={() => setShowEstimationDetails((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-xs text-stone-700 hover:border-stone-300"
                  title={estimation.explanation}
                >
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {task.originalEstimateMinutes}m est
                  {estimation.effectiveEstimateMinutes !== null &&
                  estimation.effectiveEstimateMinutes !== task.originalEstimateMinutes
                    ? ` → ~${estimation.effectiveEstimateMinutes}m`
                    : ''}
                </button>
              )}

              {(task.actualEffortSeconds > 0 || task.originalEstimateMinutes !== null) && (
                <span className="inline-flex items-center gap-1 text-xs text-[#2f5d46]">
                  {formatEffortHuman(task.actualEffortSeconds)} logged
                  {!isCompleted && estimation.remainingEffortMinutes !== null
                    ? ` · ${estimation.remainingEffortMinutes}m left`
                    : ''}
                </span>
              )}

              {isBlocked && (
                <span
                  title={dependencies.blockingReasons.join('; ')}
                  className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-800"
                >
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Blocked: {dependencies.blockingReasons[0]}
                </span>
              )}

              {dependencies.downstreamCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[11px] text-stone-600">
                  <GitBranch className="h-3 w-3" aria-hidden="true" />
                  Unblocks {dependencies.downstreamCount}
                </span>
              )}

              {estimation.isOverEstimate && (
                <span className="inline-flex items-center rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                  Over estimate
                </span>
              )}
            </div>

            {hasCalibrationSuggestion && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#d6e5dc] bg-[#f4f8f5] px-2.5 py-1.5 text-xs text-stone-700">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#2f5d46]" aria-hidden="true" />
                  Suggested: <strong>{estimation.suggestedAdjustedMinutes}m</strong> (
                  {estimation.confidence} confidence, {estimation.sampleCount} samples)
                </span>
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      acceptEstimation.mutate({
                        id: task.id,
                        data: { version: task.version },
                      })
                    }
                    className="font-medium text-[#2f5d46] hover:underline"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      dismissEstimation.mutate({
                        id: task.id,
                        version: task.version,
                      })
                    }
                    className="text-stone-500 hover:underline"
                  >
                    Dismiss
                  </button>
                </span>
              </div>
            )}

            {(showEstimationDetails || estimation.isOverEstimate) && (
              <div className="mt-2 space-y-1.5 rounded-md border border-stone-200 bg-stone-50/70 px-3 py-2 text-xs text-stone-600">
                <p>{estimation.explanation}</p>
                <p className="text-[11px] text-stone-500">
                  Confidence: {estimation.confidence} · Samples: {estimation.sampleCount} · Basis:{' '}
                  {estimation.basis.replace('_', ' ')}
                </p>
                {!isCompleted && estimation.originalEstimateMinutes !== null && (
                  <div className="pt-1">
                    {!revisingRemaining ? (
                      <button
                        type="button"
                        onClick={() => {
                          setRemainingInput(String(estimation.remainingEffortMinutes ?? 15));
                          setRevisingRemaining(true);
                        }}
                        className="font-medium text-[#2f5d46] hover:underline"
                      >
                        Revise remaining effort
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor={`rem-${task.id}`} className="text-[11px] text-stone-700">
                          Remaining (min):
                        </label>
                        <input
                          id={`rem-${task.id}`}
                          type="number"
                          min={0}
                          max={10080}
                          value={remainingInput}
                          onChange={(e) => setRemainingInput(e.target.value)}
                          className="w-20 rounded border border-stone-300 bg-white px-2 py-0.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={async () => {
                            const val = Number(remainingInput);
                            if (Number.isInteger(val) && val >= 0) {
                              await reviseRemaining.mutateAsync({
                                id: task.id,
                                data: { version: task.version, remainingEffortMinutes: val },
                              });
                              setRevisingRemaining(false);
                            }
                          }}
                          className="rounded bg-[#2f5d46] px-2 py-0.5 text-[11px] font-medium text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setRevisingRemaining(false)}
                          className="text-[11px] text-stone-500 hover:underline"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!isCompleted ? (
            <Link
              to={`/focus?taskId=${encodeURIComponent(task.id)}`}
              title="Start focus session on this task"
              aria-label={`Start focus on ${task.title}`}
              className="inline-flex items-center gap-1 rounded border border-stone-200 px-2 py-1 text-xs font-medium text-[#2f5d46] hover:border-[#2f5d46] hover:bg-[#eef4f0] focus-visible:outline-2 focus-visible:outline-[#2f5d46]"
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              Focus
            </Link>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onReopen(task)}
              title="Reopen task"
              aria-label={`Reopen ${task.title}`}
              className="rounded p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800 focus-visible:outline-2 focus-visible:outline-[#2f5d46]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onEdit(task)}
            title="Edit task"
            aria-label={`Edit ${task.title}`}
            className="rounded p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800 focus-visible:outline-2 focus-visible:outline-[#2f5d46]"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>

          {!confirmingDelete ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setConfirmingDelete(true)}
              title="Delete task"
              aria-label={`Delete ${task.title}`}
              className="rounded p-1.5 text-stone-500 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-[#2f5d46]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <div className="flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setConfirmingDelete(false);
                  onDelete(task);
                }}
                className="text-xs font-medium text-red-700 hover:underline"
              >
                Confirm
              </button>
              <span className="text-stone-300">|</span>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmingDelete(false)}
                className="text-xs text-stone-600 hover:underline"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
