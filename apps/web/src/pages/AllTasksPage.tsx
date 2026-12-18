import { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import {
  DEADLINE_CONDITIONS,
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type DeadlineCondition,
  type TaskCategory,
  type TaskDto,
  type TaskPriority,
  type TaskSortField,
  type TaskSortOrder,
  type TaskStatus,
} from '@sowen/contracts';
import { TaskCard } from '../components/TaskCard';
import { TaskEditorModal } from '../components/TaskEditorModal';
import {
  useCompleteTaskMutation,
  useCreateTaskMutation,
  useDeleteTaskMutation,
  useReopenTaskMutation,
  useTasksListQuery,
  useUpdateTaskMutation,
} from '../hooks/useTasks';
import { ApiClientError } from '../lib/apiClient';
import { useAuthStore } from '../stores/authStore';

export function AllTasksPage() {
  const user = useAuthStore((s) => s.user);
  const timezone = user?.timezone ?? 'UTC';

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [priority, setPriority] = useState<TaskPriority | ''>('');
  const [category, setCategory] = useState<TaskCategory | ''>('');
  const [deadlineCondition, setDeadlineCondition] = useState<DeadlineCondition | ''>('');
  const [sortBy, setSortBy] = useState<TaskSortField>('dueAt');
  const [sortOrder, setSortOrder] = useState<TaskSortOrder>('asc');
  const [page, setPage] = useState(1);

  const [modalState, setModalState] = useState<
    { open: false } | { open: true; mode: 'create' } | { open: true; mode: 'edit'; task: TaskDto }
  >({ open: false });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const listQuery = useTasksListQuery({
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(status ? { status } : {}),
    ...(priority ? { priority } : {}),
    ...(category ? { category } : {}),
    ...(deadlineCondition ? { deadlineCondition } : {}),
    sortBy,
    sortOrder,
    page,
    limit: 15,
  });

  const createTask = useCreateTaskMutation();
  const updateTask = useUpdateTaskMutation();
  const completeTask = useCompleteTaskMutation();
  const reopenTask = useReopenTaskMutation();
  const deleteTask = useDeleteTaskMutation();

  const isBusy =
    completeTask.isPending || reopenTask.isPending || deleteTask.isPending || updateTask.isPending;

  const modalError =
    modalState.open && modalState.mode === 'create'
      ? createTask.error instanceof ApiClientError
        ? createTask.error.message
        : null
      : updateTask.error instanceof ApiClientError
        ? updateTask.error.message
        : null;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">Manage</p>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">All Tasks</h1>
        </div>
        <button
          type="button"
          onClick={() => {
            createTask.reset();
            setModalState({ open: true, mode: 'create' });
          }}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#2f5d46] px-4 py-2 text-sm font-medium text-white hover:bg-[#234735]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Task
        </button>
      </header>

      <section
        aria-label="Search and filters"
        className="space-y-3 rounded-lg border border-stone-200 bg-white p-4"
      >
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-stone-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search tasks by title or description"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by title or description…"
            className="w-full rounded-md border border-stone-300 py-2 pr-3 pl-9 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as TaskStatus | '');
              setPage(1);
            }}
            className="rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800"
          >
            <option value="">All statuses</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by priority"
            value={priority}
            onChange={(e) => {
              setPriority(e.target.value as TaskPriority | '');
              setPage(1);
            }}
            className="rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800"
          >
            <option value="">All priorities</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p.charAt(0).toUpperCase() + p.slice(1)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as TaskCategory | '');
              setPage(1);
            }}
            className="rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800"
          >
            <option value="">All categories</option>
            {TASK_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by deadline condition"
            value={deadlineCondition}
            onChange={(e) => {
              setDeadlineCondition(e.target.value as DeadlineCondition | '');
              setPage(1);
            }}
            className="rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800"
          >
            <option value="">Any deadline state</option>
            {DEADLINE_CONDITIONS.map((d) => (
              <option key={d} value={d}>
                {d === 'none' ? 'No deadline / done' : d.charAt(0).toUpperCase() + d.slice(1)}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort field"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as TaskSortField)}
            className="rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800"
          >
            <option value="dueAt">Sort: Deadline</option>
            <option value="priority">Sort: Priority</option>
            <option value="createdAt">Sort: Created</option>
            <option value="updatedAt">Sort: Updated</option>
          </select>

          <select
            aria-label="Sort direction"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as TaskSortOrder)}
            className="rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800"
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
        </div>
      </section>

      {listQuery.isLoading && <p className="text-sm text-stone-600">Loading tasks…</p>}

      {listQuery.isError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          Unable to load tasks right now.
        </div>
      )}

      {listQuery.data && listQuery.data.items.length === 0 && (
        <div className="rounded-lg border border-dashed border-stone-300 bg-white p-8 text-center">
          <p className="text-sm font-medium text-stone-800">No tasks match your current filters</p>
          <p className="mt-1 text-xs text-stone-500">
            Create a new task or adjust your search and filter criteria.
          </p>
        </div>
      )}

      {listQuery.data && listQuery.data.items.length > 0 && (
        <div className="space-y-3">
          {listQuery.data.items.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              timezone={timezone}
              isBusy={isBusy}
              onComplete={(t) => completeTask.mutate({ id: t.id, version: t.version })}
              onReopen={(t) => reopenTask.mutate({ id: t.id, version: t.version })}
              onEdit={(t) => {
                updateTask.reset();
                setModalState({ open: true, mode: 'edit', task: t });
              }}
              onDelete={(t) => deleteTask.mutate({ id: t.id, version: t.version })}
            />
          ))}

          <div className="flex items-center justify-between pt-2 text-xs text-stone-600">
            <span>
              Page {listQuery.data.pagination.page} of{' '}
              {Math.max(1, listQuery.data.pagination.totalPages)} ({listQuery.data.pagination.total}{' '}
              total)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-stone-300 bg-white px-3 py-1 hover:bg-stone-50 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= listQuery.data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-stone-300 bg-white px-3 py-1 hover:bg-stone-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {modalState.open && (
        <TaskEditorModal
          mode={modalState.mode}
          {...(modalState.mode === 'edit' ? { initialTask: modalState.task } : {})}
          isSubmitting={createTask.isPending || updateTask.isPending}
          errorMessage={modalError}
          onClose={() => setModalState({ open: false })}
          onSubmitCreate={async (payload) => {
            await createTask.mutateAsync(payload);
            setModalState({ open: false });
          }}
          onSubmitEdit={async (id, payload) => {
            await updateTask.mutateAsync({ id, data: payload });
            setModalState({ open: false });
          }}
        />
      )}
    </div>
  );
}
