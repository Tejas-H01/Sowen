import { useState, type FormEvent } from 'react';
import { ArrowRight, Play, Plus, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  type TaskCategory,
  type TaskDto,
  type TaskPriority,
} from '@sowen/contracts';
import { TaskCard } from '../components/TaskCard';
import { TaskEditorModal } from '../components/TaskEditorModal';
import { useRecommendationsQuery } from '../hooks/usePlanner';
import {
  useCompleteTaskMutation,
  useCreateTaskMutation,
  useDashboardQuery,
  useDeleteTaskMutation,
  useReopenTaskMutation,
  useUpdateTaskMutation,
} from '../hooks/useTasks';
import { ApiClientError } from '../lib/apiClient';
import { fromDatetimeLocalValue, getGreetingForTimezone } from '../lib/dateFormat';
import { useAuthStore } from '../stores/authStore';

export function TodayPage() {
  const user = useAuthStore((s) => s.user);
  const timezone = user?.timezone ?? 'UTC';
  const dashboardQuery = useDashboardQuery();
  const recommendationsQuery = useRecommendationsQuery();

  const createTask = useCreateTaskMutation();
  const updateTask = useUpdateTaskMutation();
  const completeTask = useCompleteTaskMutation();
  const reopenTask = useReopenTaskMutation();
  const deleteTask = useDeleteTaskMutation();

  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<TaskPriority>('medium');
  const [quickCategory, setQuickCategory] = useState<TaskCategory>('Personal');
  const [quickDueLocal, setQuickDueLocal] = useState('');
  const [editingTask, setEditingTask] = useState<TaskDto | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleQuickCreate = async (e: FormEvent) => {
    e.preventDefault();
    setActionError(null);
    if (!quickTitle.trim()) return;

    try {
      await createTask.mutateAsync({
        title: quickTitle.trim(),
        description: '',
        priority: quickPriority,
        category: quickCategory,
        dueAt: fromDatetimeLocalValue(quickDueLocal),
      });
      setQuickTitle('');
      setQuickDueLocal('');
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'Failed to create task.');
    }
  };

  const isMutating =
    completeTask.isPending || reopenTask.isPending || deleteTask.isPending || updateTask.isPending;

  const data = dashboardQuery.data;
  const greeting = getGreetingForTimezone(timezone);

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">Today</p>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900">
          {greeting}, {user?.displayName ?? 'there'}
        </h1>
        <p className="text-xs text-stone-500">
          Evaluated in {timezone}
          {data ? ` · ${data.todayDateKey}` : ''}
        </p>
      </header>

      {data && (
        <section aria-label="Task summary" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: 'Pending', value: data.counts.pending, tone: 'text-stone-900' },
            { label: 'Due Today', value: data.counts.dueToday, tone: 'text-[#234735]' },
            { label: 'Overdue', value: data.counts.overdue, tone: 'text-red-700' },
            { label: 'Upcoming', value: data.counts.upcoming, tone: 'text-stone-800' },
            { label: 'Completed', value: data.counts.completed, tone: 'text-emerald-700' },
          ].map((stat) => (
            <div key={stat.label} className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs text-stone-500">{stat.label}</p>
              <p className={`mt-1 text-2xl font-semibold ${stat.tone}`}>{stat.value}</p>
            </div>
          ))}
        </section>
      )}

      {data && data.counts.overdue > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
          <span>
            You have <strong>{data.counts.overdue}</strong> overdue commitment
            {data.counts.overdue === 1 ? '' : 's'}. Review recovery options before modifying
            deadlines.
          </span>
          <Link
            to="/planner"
            className="font-medium text-[#2f5d46] hover:underline"
          >
            Review Recovery in Planner →
          </Link>
        </div>
      )}

      {recommendationsQuery.data && recommendationsQuery.data.recommendations.length > 0 && (
        <section
          aria-label="Recommended next task"
          className="flex flex-col gap-3 rounded-lg border border-[#c7ddd0] bg-[#f4f8f5] p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          {(() => {
            const top = recommendationsQuery.data.recommendations[0]!;
            return (
              <>
                <div className="min-w-0 space-y-1">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#2f5d46]">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Recommended Next
                  </p>
                  <p className="truncate text-sm font-semibold text-stone-900">{top.title}</p>
                  <p className="text-xs text-stone-600">
                    {top.reasons.slice(0, 2).join(' · ')}
                    {top.remainingEffortMinutes !== null
                      ? ` · ~${top.remainingEffortMinutes}m remaining`
                      : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    to={`/focus?taskId=${encodeURIComponent(top.taskId)}`}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#2f5d46] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#234735]"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Start Focus
                  </Link>
                  <Link
                    to="/planner"
                    className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                  >
                    View Planner
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </>
            );
          })()}
        </section>
      )}

      <section
        aria-label="Quick task creation"
        className="rounded-lg border border-stone-200 bg-white p-4"
      >
        <form onSubmit={handleQuickCreate} className="flex flex-col gap-3 md:flex-row md:items-end">
          <div className="flex-1">
            <label htmlFor="quick-title" className="block text-xs font-medium text-stone-700">
              Quick add task
            </label>
            <input
              id="quick-title"
              type="text"
              maxLength={200}
              required
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="What needs your focus?"
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:flex">
            <div>
              <label htmlFor="quick-priority" className="block text-xs font-medium text-stone-700">
                Priority
              </label>
              <select
                id="quick-priority"
                value={quickPriority}
                onChange={(e) => setQuickPriority(e.target.value as TaskPriority)}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-2 text-sm text-stone-900"
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="quick-category" className="block text-xs font-medium text-stone-700">
                Category
              </label>
              <select
                id="quick-category"
                value={quickCategory}
                onChange={(e) => setQuickCategory(e.target.value as TaskCategory)}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-2 text-sm text-stone-900"
              >
                {TASK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label htmlFor="quick-due" className="block text-xs font-medium text-stone-700">
                Due (optional)
              </label>
              <input
                id="quick-due"
                type="datetime-local"
                value={quickDueLocal}
                onChange={(e) => setQuickDueLocal(e.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 px-2.5 py-2 text-sm text-stone-900"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={createTask.isPending}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#2f5d46] px-4 py-2 text-sm font-medium text-white hover:bg-[#234735] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {createTask.isPending ? 'Adding…' : 'Add'}
          </button>
        </form>

        {actionError && (
          <p role="alert" className="mt-2 text-xs text-red-700">
            {actionError}
          </p>
        )}
      </section>

      {dashboardQuery.isLoading && (
        <p className="text-sm text-stone-600">Loading your dashboard…</p>
      )}

      {dashboardQuery.isError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          Unable to load your dashboard right now.
        </div>
      )}

      {data && (
        <div className="space-y-6">
          <TaskSection
            title="Overdue"
            tasks={data.overdueTasks}
            emptyText="No overdue commitments."
            timezone={timezone}
            isBusy={isMutating}
            onComplete={(t) => completeTask.mutate({ id: t.id, version: t.version })}
            onReopen={(t) => reopenTask.mutate({ id: t.id, version: t.version })}
            onEdit={setEditingTask}
            onDelete={(t) => deleteTask.mutate({ id: t.id, version: t.version })}
          />

          <TaskSection
            title="Due Today"
            tasks={data.dueTodayTasks}
            emptyText="Nothing due today yet."
            timezone={timezone}
            isBusy={isMutating}
            onComplete={(t) => completeTask.mutate({ id: t.id, version: t.version })}
            onReopen={(t) => reopenTask.mutate({ id: t.id, version: t.version })}
            onEdit={setEditingTask}
            onDelete={(t) => deleteTask.mutate({ id: t.id, version: t.version })}
          />

          <TaskSection
            title="Upcoming"
            tasks={data.upcomingTasks.slice(0, 5)}
            emptyText="No upcoming scheduled deadlines."
            timezone={timezone}
            isBusy={isMutating}
            onComplete={(t) => completeTask.mutate({ id: t.id, version: t.version })}
            onReopen={(t) => reopenTask.mutate({ id: t.id, version: t.version })}
            onEdit={setEditingTask}
            onDelete={(t) => deleteTask.mutate({ id: t.id, version: t.version })}
          />

          {data.completedTasks.length > 0 && (
            <TaskSection
              title="Recently Completed"
              tasks={data.completedTasks}
              emptyText=""
              timezone={timezone}
              isBusy={isMutating}
              onComplete={(t) => completeTask.mutate({ id: t.id, version: t.version })}
              onReopen={(t) => reopenTask.mutate({ id: t.id, version: t.version })}
              onEdit={setEditingTask}
              onDelete={(t) => deleteTask.mutate({ id: t.id, version: t.version })}
            />
          )}
        </div>
      )}

      {editingTask && (
        <TaskEditorModal
          mode="edit"
          initialTask={editingTask}
          isSubmitting={updateTask.isPending}
          errorMessage={updateTask.error instanceof ApiClientError ? updateTask.error.message : null}
          onClose={() => {
            updateTask.reset();
            setEditingTask(null);
          }}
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

function TaskSection({
  title,
  tasks,
  emptyText,
  timezone,
  isBusy,
  onComplete,
  onReopen,
  onEdit,
  onDelete,
}: {
  title: string;
  tasks: TaskDto[];
  emptyText: string;
  timezone: string;
  isBusy: boolean;
  onComplete: (task: TaskDto) => void;
  onReopen: (task: TaskDto) => void;
  onEdit: (task: TaskDto) => void;
  onDelete: (task: TaskDto) => void;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-stone-800">
          {title} ({tasks.length})
        </h2>
      </div>
      {tasks.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-200 px-4 py-4 text-xs text-stone-500">
          {emptyText}
        </p>
      ) : (
        <div className="space-y-2">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              timezone={timezone}
              isBusy={isBusy}
              onComplete={onComplete}
              onReopen={onReopen}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </section>
  );
}
