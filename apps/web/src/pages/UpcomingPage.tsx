import { useState } from 'react';
import type { TaskDto } from '@sowen/contracts';
import { getCalendarDateKey } from '@sowen/domain';
import { TaskCard } from '../components/TaskCard';
import { TaskEditorModal } from '../components/TaskEditorModal';
import {
  useCompleteTaskMutation,
  useDeleteTaskMutation,
  useReopenTaskMutation,
  useTasksListQuery,
  useUpdateTaskMutation,
} from '../hooks/useTasks';
import { ApiClientError } from '../lib/apiClient';
import { formatCalendarHeader } from '../lib/dateFormat';
import { useAuthStore } from '../stores/authStore';

export function UpcomingPage() {
  const user = useAuthStore((s) => s.user);
  const timezone = user?.timezone ?? 'UTC';

  const upcomingQuery = useTasksListQuery({
    status: 'pending',
    deadlineCondition: 'upcoming',
    sortBy: 'dueAt',
    sortOrder: 'asc',
    page: 1,
    limit: 100,
  });

  const updateTask = useUpdateTaskMutation();
  const completeTask = useCompleteTaskMutation();
  const reopenTask = useReopenTaskMutation();
  const deleteTask = useDeleteTaskMutation();

  const [editingTask, setEditingTask] = useState<TaskDto | null>(null);

  const grouped = new Map<string, TaskDto[]>();
  for (const task of upcomingQuery.data?.items ?? []) {
    if (!task.dueAt) continue;
    const key = getCalendarDateKey(new Date(task.dueAt), timezone);
    const group = grouped.get(key) ?? [];
    group.push(task);
    grouped.set(key, group);
  }

  const sortedDayKeys = Array.from(grouped.keys()).sort();
  const isBusy =
    completeTask.isPending || reopenTask.isPending || deleteTask.isPending || updateTask.isPending;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">Manage</p>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900">Upcoming</h1>
        <p className="text-xs text-stone-500">
          Chronological schedule grouped by calendar day in {timezone}.
        </p>
      </header>

      {upcomingQuery.isLoading && <p className="text-sm text-stone-600">Loading schedule…</p>}

      {upcomingQuery.isError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          Unable to load upcoming tasks right now.
        </div>
      )}

      {upcomingQuery.data && sortedDayKeys.length === 0 && (
        <div className="rounded-lg border border-dashed border-stone-300 bg-white p-8 text-center">
          <p className="text-sm font-medium text-stone-800">No upcoming tasks scheduled</p>
          <p className="mt-1 text-xs text-stone-500">
            Tasks due after today in {timezone} will appear here automatically.
          </p>
        </div>
      )}

      <div className="space-y-6">
        {sortedDayKeys.map((dateKey) => {
          const dayTasks = grouped.get(dateKey) ?? [];
          return (
            <section key={dateKey} className="space-y-2.5">
              <h2 className="text-sm font-semibold text-stone-800">
                {formatCalendarHeader(dateKey)}{' '}
                <span className="font-normal text-stone-500">({dateKey})</span>
              </h2>
              <div className="space-y-2">
                {dayTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    timezone={timezone}
                    isBusy={isBusy}
                    onComplete={(t) => completeTask.mutate({ id: t.id, version: t.version })}
                    onReopen={(t) => reopenTask.mutate({ id: t.id, version: t.version })}
                    onEdit={(t) => {
                      updateTask.reset();
                      setEditingTask(t);
                    }}
                    onDelete={(t) => deleteTask.mutate({ id: t.id, version: t.version })}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {editingTask && (
        <TaskEditorModal
          mode="edit"
          initialTask={editingTask}
          isSubmitting={updateTask.isPending}
          errorMessage={updateTask.error instanceof ApiClientError ? updateTask.error.message : null}
          onClose={() => setEditingTask(null)}
          onSubmitCreate={() => {}}
          onSubmitEdit={async (id, payload) => {
            await updateTask.mutateAsync({ id, data: payload });
            setEditingTask(null);
          }}
        />
      )}
    </div>
  );
}
