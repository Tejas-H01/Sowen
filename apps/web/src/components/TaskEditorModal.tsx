import { useState, type FormEvent } from 'react';
import { GitBranch, Plus, Trash2, X } from 'lucide-react';
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  type CreateTaskRequest,
  type TaskCategory,
  type TaskDto,
  type TaskPriority,
  type UpdateTaskRequest,
} from '@sowen/contracts';
import {
  useAddPrerequisiteMutation,
  useRemovePrerequisiteMutation,
  useTaskDependenciesQuery,
  useTasksListQuery,
} from '../hooks/useTasks';
import { ApiClientError } from '../lib/apiClient';
import { fromDatetimeLocalValue, toDatetimeLocalValue } from '../lib/dateFormat';

export interface TaskEditorModalProps {
  mode: 'create' | 'edit';
  initialTask?: TaskDto;
  isSubmitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSubmitCreate: (payload: CreateTaskRequest) => void;
  onSubmitEdit: (id: string, payload: UpdateTaskRequest) => void;
}

export function TaskEditorModal({
  mode,
  initialTask,
  isSubmitting,
  errorMessage,
  onClose,
  onSubmitCreate,
  onSubmitEdit,
}: TaskEditorModalProps) {
  const [title, setTitle] = useState(initialTask?.title ?? '');
  const [description, setDescription] = useState(initialTask?.description ?? '');
  const [priority, setPriority] = useState<TaskPriority>(initialTask?.priority ?? 'medium');
  const [category, setCategory] = useState<TaskCategory>(initialTask?.category ?? 'Personal');
  const [dueLocal, setDueLocal] = useState(toDatetimeLocalValue(initialTask?.dueAt ?? null));
  const [estimateStr, setEstimateStr] = useState(
    initialTask?.originalEstimateMinutes ? String(initialTask.originalEstimateMinutes) : '',
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [selectedPrereqId, setSelectedPrereqId] = useState('');

  const depsQuery = useTaskDependenciesQuery(mode === 'edit' && initialTask ? initialTask.id : null);
  const allTasksQuery = useTasksListQuery({ limit: 100 });
  const addPrereq = useAddPrerequisiteMutation();
  const removePrereq = useRemovePrerequisiteMutation();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setValidationError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError('Task title is required.');
      return;
    }

    const dueAt = fromDatetimeLocalValue(dueLocal);
    let originalEstimateMinutes: number | null = null;
    if (estimateStr.trim()) {
      const parsed = Number(estimateStr.trim());
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10080) {
        setValidationError('Estimated effort must be a whole number between 1 and 10080 minutes.');
        return;
      }
      originalEstimateMinutes = parsed;
    }

    if (mode === 'create') {
      onSubmitCreate({
        title: trimmedTitle,
        description: description.trim(),
        priority,
        category,
        dueAt,
        originalEstimateMinutes,
      });
    } else if (initialTask) {
      onSubmitEdit(initialTask.id, {
        version: initialTask.version,
        title: trimmedTitle,
        description: description.trim(),
        priority,
        category,
        dueAt,
        originalEstimateMinutes,
      });
    }
  };

  const displayError = validationError ?? errorMessage;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-stone-200 bg-white p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="task-modal-title" className="text-lg font-semibold text-stone-900">
            {mode === 'create' ? 'New Task' : 'Edit Task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {displayError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {displayError}
            </div>
          )}

          <div>
            <label htmlFor="task-title" className="block text-xs font-medium text-stone-700">
              Title
            </label>
            <input
              id="task-title"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Complete distributed systems lab report"
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="task-desc" className="block text-xs font-medium text-stone-700">
              Description (optional)
            </label>
            <textarea
              id="task-desc"
              rows={3}
              maxLength={4000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Notes, subtasks, or links..."
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="task-priority" className="block text-xs font-medium text-stone-700">
                Priority
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-category" className="block text-xs font-medium text-stone-700">
                Category
              </label>
              <select
                id="task-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
              >
                {TASK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="task-due" className="block text-xs font-medium text-stone-700">
                Due date & time
              </label>
              <input
                id="task-due"
                type="datetime-local"
                value={dueLocal}
                onChange={(e) => setDueLocal(e.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="task-estimate" className="block text-xs font-medium text-stone-700">
                Estimated minutes (optional)
              </label>
              <input
                id="task-estimate"
                type="number"
                min={1}
                max={10080}
                value={estimateStr}
                onChange={(e) => setEstimateStr(e.target.value)}
                placeholder="e.g., 45"
                className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-md bg-[#2f5d46] px-4 py-2 text-sm font-medium text-white hover:bg-[#234735] disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : mode === 'create' ? 'Create Task' : 'Save Changes'}
            </button>
          </div>
        </form>

        {mode === 'edit' && initialTask && (
          <div className="mt-5 border-t border-stone-200 pt-4">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 uppercase">
              <GitBranch className="h-3.5 w-3.5 text-[#2f5d46]" aria-hidden="true" />
              Prerequisites (Finish-to-Start)
            </h3>

            {addPrereq.error instanceof ApiClientError && (
              <p role="alert" className="mt-2 text-xs text-red-700">
                {addPrereq.error.message}
              </p>
            )}

            {depsQuery.data && (
              <div className="mt-2 space-y-2">
                {depsQuery.data.directPrerequisites.length === 0 ? (
                  <p className="text-xs text-stone-500">No prerequisites.</p>
                ) : (
                  <ul className="space-y-1">
                    {depsQuery.data.directPrerequisites.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center justify-between rounded border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate">
                          {p.title}{' '}
                          <span className="text-stone-500">
                            ({p.isDeleted ? 'deleted — remove to unblock' : p.status})
                          </span>
                        </span>
                        <button
                          type="button"
                          disabled={removePrereq.isPending}
                          onClick={() =>
                            removePrereq.mutate({
                              taskId: initialTask.id,
                              prerequisiteTaskId: p.id,
                            })
                          }
                          aria-label={`Remove prerequisite ${p.title}`}
                          className="ml-2 text-stone-500 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex gap-2 pt-1">
                  <select
                    aria-label="Select prerequisite task"
                    value={selectedPrereqId}
                    onChange={(e) => setSelectedPrereqId(e.target.value)}
                    className="flex-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                  >
                    <option value="">Add a prerequisite task…</option>
                    {(allTasksQuery.data?.items ?? [])
                      .filter(
                        (t) =>
                          t.id !== initialTask.id &&
                          !depsQuery.data.directPrerequisites.some((p) => p.id === t.id),
                      )
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} ({t.status})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedPrereqId || addPrereq.isPending}
                    onClick={async () => {
                      if (!selectedPrereqId) return;
                      await addPrereq.mutateAsync({
                        taskId: initialTask.id,
                        data: { prerequisiteTaskId: selectedPrereqId },
                      });
                      setSelectedPrereqId('');
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-[#2f5d46] bg-[#eef4f0] px-3 py-1.5 text-xs font-medium text-[#234735] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
