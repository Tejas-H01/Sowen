import { useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowRight, CalendarClock, GitBranch, Lock, Plus, Trash2 } from 'lucide-react';
import type { AvailabilityPolicyDto } from '@sowen/contracts';
import {
  useAvailabilityExceptionsQuery,
  useAvailabilityPolicyQuery,
  useCreateAvailabilityExceptionMutation,
  useDeleteAvailabilityExceptionMutation,
  useFeasibilityQuery,
  useUpdateAvailabilityPolicyMutation,
} from '../hooks/usePlanner';
import {
  useDependencyGraphQuery,
  useRemovePrerequisiteMutation,
  useTasksListQuery,
} from '../hooks/useTasks';
import { ApiClientError } from '../lib/apiClient';
import { formatEffortHuman } from '../lib/dateFormat';

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function PlannerPage() {
  const graphQuery = useDependencyGraphQuery();
  const tasksQuery = useTasksListQuery({ limit: 100 });
  const removePrereq = useRemovePrerequisiteMutation();

  const policyQuery = useAvailabilityPolicyQuery();
  const exceptionsQuery = useAvailabilityExceptionsQuery();
  const feasibilityQuery = useFeasibilityQuery(14);

  const updatePolicy = useUpdateAvailabilityPolicyMutation();
  const createException = useCreateAvailabilityExceptionMutation();
  const deleteException = useDeleteAvailabilityExceptionMutation();

  const [policyDraft, setPolicyDraft] = useState<AvailabilityPolicyDto | null>(null);
  const [exDateKey, setExDateKey] = useState('');
  const [exUnavailable, setExUnavailable] = useState(true);
  const [exStart, setExStart] = useState('10:00');
  const [exEnd, setExEnd] = useState('13:00');
  const [exReason, setExReason] = useState('');

  const effectivePolicy = policyDraft ?? policyQuery.data?.policy ?? null;

  const tasksById = new Map((tasksQuery.data?.items ?? []).map((t) => [t.id, t]));
  const graph = graphQuery.data;
  const feasibility = feasibilityQuery.data;

  const orderedTasks = (graph?.orderedTaskIds ?? [])
    .map((id) => tasksById.get(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const handleSavePolicy = async (e: FormEvent) => {
    e.preventDefault();
    if (!effectivePolicy) return;
    await updatePolicy.mutateAsync(effectivePolicy);
    setPolicyDraft(null);
  };

  const handleAddException = async (e: FormEvent) => {
    e.preventDefault();
    if (!exDateKey) return;
    await createException.mutateAsync({
      dateKey: exDateKey,
      isUnavailable: exUnavailable,
      windows: exUnavailable ? [] : [{ startTime: exStart, endTime: exEnd }],
      reason: exReason.trim(),
    });
    setExDateKey('');
    setExReason('');
  };

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">Plan</p>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900">Planner</h1>
        <p className="text-xs text-stone-500">
          Workload capacity, heuristic feasibility, availability windows, and task dependencies.
        </p>
      </header>

      {/* Feasibility Overview */}
      <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
            <CalendarClock className="h-4 w-4 text-[#2f5d46]" aria-hidden="true" />
            14-Day Workload Feasibility
          </h2>
          {feasibility && (
            <span
              className={`rounded border px-2.5 py-1 text-xs font-medium uppercase ${
                feasibility.overallStatus === 'feasible'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : feasibility.overallStatus === 'at_risk'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {feasibility.overallStatus.replace('_', ' ')}
            </span>
          )}
        </div>

        {feasibility && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs text-stone-500">Available Time</p>
                <p className="mt-1 text-lg font-semibold text-stone-900">
                  {formatEffortHuman(feasibility.totalAvailableMinutes * 60)}
                </p>
              </div>
              <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs text-stone-500">Required Workload</p>
                <p className="mt-1 text-lg font-semibold text-stone-900">
                  {formatEffortHuman(feasibility.totalRequiredMinutes * 60)}
                </p>
              </div>
              <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs text-stone-500">Remaining Capacity</p>
                <p className="mt-1 text-lg font-semibold text-[#234735]">
                  {formatEffortHuman(feasibility.remainingCapacityMinutes * 60)}
                </p>
              </div>
              <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs text-stone-500">Utilization</p>
                <p className="mt-1 text-lg font-semibold text-stone-900">
                  {Math.round(feasibility.capacityUtilizationRatio * 100)}%
                </p>
              </div>
            </div>

            <p className="text-xs text-stone-600">{feasibility.summaryExplanation}</p>

            {feasibility.unestimatedTaskCount > 0 && (
              <p className="flex items-center gap-1.5 text-xs text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {feasibility.unestimatedTaskCount} pending task(s) lack an original estimate and are
                listed below as unestimated.
              </p>
            )}

            {feasibility.taskEvaluations.length > 0 && (
              <div className="divide-y divide-stone-200 rounded-lg border border-stone-200">
                {feasibility.taskEvaluations.map((item) => (
                  <div
                    key={item.taskId}
                    className="flex flex-col gap-1 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-stone-900">{item.title}</p>
                      <p className="text-xs text-stone-500">{item.explanation}</p>
                    </div>
                    <span
                      className={`w-fit shrink-0 rounded border px-2 py-0.5 text-[11px] font-medium ${
                        item.feasibilityStatus === 'feasible'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : item.feasibilityStatus === 'at_risk'
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : item.feasibilityStatus === 'overloaded'
                              ? 'border-red-200 bg-red-50 text-red-800'
                              : item.feasibilityStatus === 'blocked'
                                ? 'border-rose-200 bg-rose-50 text-rose-800'
                                : 'border-stone-200 bg-stone-100 text-stone-700'
                      }`}
                    >
                      {item.feasibilityStatus.replace('_', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* Availability Settings */}
      <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-6">
        <h2 className="text-base font-semibold text-stone-900">Weekly Availability & Exceptions</h2>

        {updatePolicy.error instanceof ApiClientError && (
          <p role="alert" className="text-xs text-red-700">
            {updatePolicy.error.message}
          </p>
        )}

        {effectivePolicy && (
          <form onSubmit={handleSavePolicy} className="space-y-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {effectivePolicy.weeklySchedule.map((dayRule) => {
                const firstWin = dayRule.windows[0];
                return (
                  <div
                    key={dayRule.weekday}
                    className="rounded-md border border-stone-200 bg-stone-50/60 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-stone-800">
                        {WEEKDAY_NAMES[dayRule.weekday]}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = effectivePolicy.weeklySchedule.map((r) =>
                            r.weekday === dayRule.weekday
                              ? {
                                  ...r,
                                  windows:
                                    r.windows.length > 0
                                      ? []
                                      : [{ startTime: '09:00', endTime: '17:00' }],
                                }
                              : r,
                          );
                          setPolicyDraft({ ...effectivePolicy, weeklySchedule: next });
                        }}
                        className="text-[11px] text-[#2f5d46] hover:underline"
                      >
                        {firstWin ? 'Mark off' : 'Add window'}
                      </button>
                    </div>
                    {dayRule.windows.length === 0 ? (
                      <p className="mt-1 text-[11px] text-stone-400">Unavailable</p>
                    ) : (
                      <div className="mt-1.5 space-y-1">
                        {dayRule.windows.map((w, idx) => (
                          <div key={idx} className="flex items-center gap-1">
                            <input
                              type="time"
                              aria-label={`${WEEKDAY_NAMES[dayRule.weekday]} window ${idx + 1} start`}
                              value={w.startTime}
                              onChange={(e) => {
                                const next = effectivePolicy.weeklySchedule.map((r) =>
                                  r.weekday === dayRule.weekday
                                    ? {
                                        ...r,
                                        windows: r.windows.map((win, wi) =>
                                          wi === idx ? { ...win, startTime: e.target.value } : win,
                                        ),
                                      }
                                    : r,
                                );
                                setPolicyDraft({ ...effectivePolicy, weeklySchedule: next });
                              }}
                              className="w-full rounded border border-stone-300 bg-white px-1 py-0.5 text-[11px]"
                            />
                            <span>–</span>
                            <input
                              type="time"
                              aria-label={`${WEEKDAY_NAMES[dayRule.weekday]} window ${idx + 1} end`}
                              value={w.endTime}
                              onChange={(e) => {
                                const next = effectivePolicy.weeklySchedule.map((r) =>
                                  r.weekday === dayRule.weekday
                                    ? {
                                        ...r,
                                        windows: r.windows.map((win, wi) =>
                                          wi === idx ? { ...win, endTime: e.target.value } : win,
                                        ),
                                      }
                                    : r,
                                );
                                setPolicyDraft({ ...effectivePolicy, weeklySchedule: next });
                              }}
                              className="w-full rounded border border-stone-300 bg-white px-1 py-0.5 text-[11px]"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-end gap-4 pt-1">
              <div>
                <label htmlFor="avail-buffer" className="block text-xs text-stone-600">
                  Buffer (min / hr)
                </label>
                <input
                  id="avail-buffer"
                  type="number"
                  min={0}
                  max={30}
                  value={effectivePolicy.bufferMinutesPerHour}
                  onChange={(e) =>
                    setPolicyDraft({
                      ...effectivePolicy,
                      bufferMinutesPerHour: Math.min(30, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  className="mt-1 w-24 rounded border border-stone-300 px-2.5 py-1 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={updatePolicy.isPending}
                className="rounded-md bg-[#2f5d46] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#234735] disabled:opacity-50"
              >
                {updatePolicy.isPending ? 'Saving…' : 'Save Availability'}
              </button>
            </div>
          </form>
        )}

        <div className="border-t border-stone-200 pt-4">
          <h3 className="text-xs font-semibold text-stone-700 uppercase">Date Exceptions</h3>
          <form onSubmit={handleAddException} className="mt-2 flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="ex-date" className="block text-[11px] text-stone-600">
                Date
              </label>
              <input
                id="ex-date"
                type="date"
                required
                value={exDateKey}
                onChange={(e) => setExDateKey(e.target.value)}
                className="mt-1 rounded border border-stone-300 px-2 py-1 text-xs"
              />
            </div>

            <label className="flex items-center gap-1.5 pb-1.5 text-xs text-stone-700">
              <input
                type="checkbox"
                checked={exUnavailable}
                onChange={(e) => setExUnavailable(e.target.checked)}
              />
              Day off
            </label>

            {!exUnavailable && (
              <>
                <input
                  type="time"
                  aria-label="Exception start time"
                  value={exStart}
                  onChange={(e) => setExStart(e.target.value)}
                  className="rounded border border-stone-300 px-2 py-1 text-xs"
                />
                <input
                  type="time"
                  aria-label="Exception end time"
                  value={exEnd}
                  onChange={(e) => setExEnd(e.target.value)}
                  className="rounded border border-stone-300 px-2 py-1 text-xs"
                />
              </>
            )}

            <input
              type="text"
              placeholder="Reason (optional)"
              value={exReason}
              onChange={(e) => setExReason(e.target.value)}
              className="rounded border border-stone-300 px-2.5 py-1 text-xs"
            />

            <button
              type="submit"
              disabled={createException.isPending}
              className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-800 hover:bg-stone-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add exception
            </button>
          </form>

          {(exceptionsQuery.data?.exceptions ?? []).length > 0 && (
            <ul className="mt-3 space-y-1">
              {(exceptionsQuery.data?.exceptions ?? []).map((ex) => (
                <li
                  key={ex.id}
                  className="flex items-center justify-between rounded border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs"
                >
                  <span>
                    <strong>{ex.dateKey}</strong>:{' '}
                    {ex.isUnavailable
                      ? 'Unavailable'
                      : ex.windows.map((w) => `${w.startTime}-${w.endTime}`).join(', ')}
                    {ex.reason ? ` (${ex.reason})` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteException.mutate(ex.id)}
                    aria-label={`Delete exception ${ex.dateKey}`}
                    className="text-stone-400 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Dependency Graph */}
      <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
            <GitBranch className="h-4 w-4 text-[#2f5d46]" aria-hidden="true" />
            Dependency Execution Order
          </h2>
          {graph && (
            <div className="flex gap-2 text-xs">
              <span className="rounded bg-[#eef4f0] px-2.5 py-1 font-medium text-[#234735]">
                Actionable: {graph.actionableTaskIds.length}
              </span>
              <span className="rounded bg-rose-50 px-2.5 py-1 font-medium text-rose-800">
                Blocked: {graph.blockedTaskIds.length}
              </span>
            </div>
          )}
        </div>

        {orderedTasks.length === 0 ? (
          <p className="text-xs text-stone-500">
            No tasks yet. Add tasks and link prerequisites via Edit Task.
          </p>
        ) : (
          <ol className="space-y-2">
            {orderedTasks.map((task, idx) => {
              const prereqs = task.dependencies.dependsOnTaskIds
                .map((pid) => tasksById.get(pid))
                .filter((p): p is NonNullable<typeof p> => Boolean(p));

              return (
                <li
                  key={task.id}
                  className="flex flex-col gap-1 rounded-lg border border-stone-200 bg-stone-50/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-stone-400">#{idx + 1}</span>
                      <span
                        className={`text-sm font-medium ${
                          task.status === 'completed'
                            ? 'text-stone-500 line-through'
                            : 'text-stone-900'
                        }`}
                      >
                        {task.title}
                      </span>
                      {task.dependencies.isBlocked && (
                        <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-800">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Blocked
                        </span>
                      )}
                      {task.dependencies.isActionable && (
                        <span className="rounded border border-[#c7ddd0] bg-[#eef4f0] px-1.5 py-0.5 text-[11px] font-medium text-[#234735]">
                          Actionable
                        </span>
                      )}
                    </div>

                    {prereqs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-600">
                        <span>Requires:</span>
                        {prereqs.map((p) => (
                          <span
                            key={p.id}
                            className="inline-flex items-center gap-1 rounded border border-stone-200 bg-white px-2 py-0.5 text-[11px]"
                          >
                            {p.title} ({p.status})
                            <button
                              type="button"
                              onClick={() =>
                                removePrereq.mutate({
                                  taskId: task.id,
                                  prerequisiteTaskId: p.id,
                                })
                              }
                              className="ml-1 text-stone-400 hover:text-red-700"
                              aria-label={`Unlink ${p.title} from ${task.title}`}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {task.dependencies.downstreamCount > 0 && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs text-stone-500">
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      Unblocks {task.dependencies.downstreamCount} task
                      {task.dependencies.downstreamCount === 1 ? '' : 's'}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
