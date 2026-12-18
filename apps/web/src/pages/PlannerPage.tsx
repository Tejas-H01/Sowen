import { ArrowRight, GitBranch, Lock } from 'lucide-react';
import {
  useDependencyGraphQuery,
  useRemovePrerequisiteMutation,
  useTasksListQuery,
} from '../hooks/useTasks';

export function PlannerPage() {
  const graphQuery = useDependencyGraphQuery();
  const tasksQuery = useTasksListQuery({ limit: 100 });
  const removePrereq = useRemovePrerequisiteMutation();

  const tasksById = new Map((tasksQuery.data?.items ?? []).map((t) => [t.id, t]));
  const graph = graphQuery.data;

  const orderedTasks = (graph?.orderedTaskIds ?? [])
    .map((id) => tasksById.get(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">Plan</p>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900">Planner</h1>
        <p className="text-xs text-stone-500">
          Topological dependency order, blocked prerequisites, and execution readiness.
        </p>
      </header>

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

        {graphQuery.isLoading && (
          <p className="text-xs text-stone-500">Analyzing dependency graph…</p>
        )}

        {orderedTasks.length === 0 && !graphQuery.isLoading && (
          <p className="text-xs text-stone-500">
            No tasks yet. Add tasks and link prerequisites via Edit Task.
          </p>
        )}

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
                    <span className="text-xs font-mono text-stone-400">#{idx + 1}</span>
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

                  {task.dependencies.isBlocked && task.dependencies.blockingReasons.length > 0 && (
                    <p className="text-[11px] text-rose-700">
                      {task.dependencies.blockingReasons.join(' · ')}
                    </p>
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
      </section>
    </div>
  );
}
