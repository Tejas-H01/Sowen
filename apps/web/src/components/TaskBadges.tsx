import type { DeadlineCondition, TaskCategory, TaskPriority, TaskStatus } from '@sowen/contracts';

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  low: 'bg-stone-100 text-stone-700 border-stone-200',
  medium: 'bg-amber-50 text-amber-800 border-amber-200',
  high: 'bg-rose-50 text-rose-800 border-rose-200',
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${PRIORITY_STYLES[priority]}`}
    >
      {PRIORITY_LABELS[priority]}
    </span>
  );
}

export function CategoryBadge({ category }: { category: TaskCategory }) {
  return (
    <span className="inline-flex items-center rounded border border-stone-200 bg-stone-50 px-2 py-0.5 text-xs font-medium text-stone-600">
      {category}
    </span>
  );
}

export function DeadlineBadge({
  status,
  condition,
}: {
  status: TaskStatus;
  condition: DeadlineCondition;
}) {
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
        Completed
      </span>
    );
  }

  if (condition === 'overdue') {
    return (
      <span className="inline-flex items-center rounded border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800">
        Overdue
      </span>
    );
  }

  if (condition === 'today') {
    return (
      <span className="inline-flex items-center rounded border border-[#c7ddd0] bg-[#eef4f0] px-2 py-0.5 text-xs font-medium text-[#234735]">
        Due today
      </span>
    );
  }

  if (condition === 'upcoming') {
    return (
      <span className="inline-flex items-center rounded border border-stone-200 bg-white px-2 py-0.5 text-xs font-medium text-stone-600">
        Upcoming
      </span>
    );
  }

  return null;
}
