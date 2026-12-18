import { useState } from 'react';
import { Calendar, Check, Clock, Pencil, Play, RotateCcw, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { TaskDto } from '@sowen/contracts';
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
  const isCompleted = task.status === 'completed';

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
            disabled={isBusy}
            onClick={() => (isCompleted ? onReopen(task) : onComplete(task))}
            aria-label={isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`}
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2f5d46] ${
              isCompleted
                ? 'border-[#2f5d46] bg-[#2f5d46] text-white hover:bg-[#234735]'
                : 'border-stone-300 bg-white text-transparent hover:border-[#2f5d46]'
            }`}
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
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
                <span className="inline-flex items-center gap-1 text-xs text-stone-500">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {task.originalEstimateMinutes}m est
                </span>
              )}

              {(task.actualEffortSeconds > 0 || task.originalEstimateMinutes !== null) && (
                <span className="inline-flex items-center gap-1 text-xs text-[#2f5d46]">
                  {formatEffortHuman(task.actualEffortSeconds)} logged
                </span>
              )}
            </div>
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
