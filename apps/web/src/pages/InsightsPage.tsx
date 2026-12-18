import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download } from 'lucide-react';
import type { ProductivityInsightsData } from '@sowen/contracts';
import { apiRequest, refreshSessionSingleFlight } from '../lib/apiClient';
import { formatEffortHuman } from '../lib/dateFormat';
import { useAuthStore } from '../stores/authStore';

async function downloadAuthenticatedFile(path: string, filename: string): Promise<void> {
  const exec = (token: string | null) =>
    fetch(path, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

  let res = await exec(useAuthStore.getState().accessToken);
  if (res.status === 401) {
    const newToken = await refreshSessionSingleFlight();
    if (newToken) {
      res = await exec(newToken);
    }
  }
  if (!res.ok) {
    throw new Error('Export download failed');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function InsightsPage() {
  const status = useAuthStore((s) => s.status);
  const [days, setDays] = useState(14);
  const [exportError, setExportError] = useState<string | null>(null);

  const insightsQuery = useQuery({
    queryKey: ['insights', days],
    queryFn: () => apiRequest<ProductivityInsightsData>(`/api/v1/insights?days=${days}`),
    enabled: status === 'authenticated',
  });

  const data = insightsQuery.data;
  const maxDailySeconds = Math.max(
    1,
    ...(data?.dailySeries ?? []).map((d) => d.totalFocusSeconds),
  );

  const handleDownload = async (format: 'json' | 'csv') => {
    setExportError(null);
    const stamp = new Date().toISOString().slice(0, 10);
    try {
      await downloadAuthenticatedFile(
        `/api/v1/exports/${format}`,
        `sowen-export-${stamp}.${format}`,
      );
    } catch {
      setExportError(`Unable to export ${format.toUpperCase()} right now.`);
    }
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">Insights</p>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">
            Productivity Insights &amp; Exports
          </h1>
          <p className="mt-1 text-xs text-stone-500">
            Derived strictly from persisted tasks and completed work sessions
            {data ? ` (${data.startDateKey} to ${data.endDateKey}, ${data.timezone})` : ''}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Insights date range"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs text-stone-800"
          >
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>

          <button
            type="button"
            onClick={() => handleDownload('json')}
            className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export JSON
          </button>

          <button
            type="button"
            onClick={() => handleDownload('csv')}
            className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </header>

      {exportError && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {exportError}
        </div>
      )}

      {insightsQuery.isLoading && (
        <p className="text-sm text-stone-500">Computing productivity insights…</p>
      )}

      {data && (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs text-stone-500">Timer Focus</p>
              <p className="mt-1 text-lg font-semibold text-[#234735]">
                {formatEffortHuman(data.totalTimerSeconds)}
              </p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs text-stone-500">Manual Effort</p>
              <p className="mt-1 text-lg font-semibold text-stone-900">
                {formatEffortHuman(data.totalManualSeconds)}
              </p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs text-stone-500">Tasks Completed</p>
              <p className="mt-1 text-lg font-semibold text-stone-900">
                {data.completedTasksInRange}
              </p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs text-stone-500">Productive Days</p>
              <p className="mt-1 text-lg font-semibold text-stone-900">
                {data.productiveDaysCount} / {data.totalDays}
              </p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white p-3.5">
              <p className="text-xs text-stone-500">Completed Late / Overdue</p>
              <p className="mt-1 text-lg font-semibold text-stone-900">
                {data.completedLateInRange} / {data.currentOverdueCount}
              </p>
            </div>
          </section>

          {/* Daily Focus & Completions */}
          <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
              <BarChart3 className="h-4 w-4 text-[#2f5d46]" aria-hidden="true" />
              Daily Focus &amp; Task Completions
            </h2>
            {data.totalFocusSeconds === 0 && data.completedTasksInRange === 0 ? (
              <p className="text-xs text-stone-500">
                No completed tasks or work sessions in this date range yet.
              </p>
            ) : (
              <div className="space-y-1.5">
                {data.dailySeries.map((day) => {
                  const widthPct = Math.round((day.totalFocusSeconds / maxDailySeconds) * 100);
                  return (
                    <div key={day.dateKey} className="grid grid-cols-[90px_1fr_110px] items-center gap-3 text-xs">
                      <span className="font-mono text-stone-500">{day.dateKey}</span>
                      <div className="h-3 overflow-hidden rounded bg-stone-100">
                        <div
                          className="h-full rounded bg-[#2f5d46]"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                      <span className="text-right text-stone-700">
                        {formatEffortHuman(day.totalFocusSeconds)} · {day.completedTaskCount} done
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Mode & Category Breakdown */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-6">
              <h2 className="text-base font-semibold text-stone-900">Effort by Focus Mode</h2>
              <div className="space-y-2 text-xs">
                {data.byMode.map((m) => (
                  <div
                    key={m.mode}
                    className="flex items-center justify-between rounded border border-stone-200 bg-stone-50/70 px-3 py-2"
                  >
                    <span className="font-medium capitalize text-stone-800">
                      {m.mode.replace('_', ' ')} ({m.sessionCount})
                    </span>
                    <span className="text-stone-600">{formatEffortHuman(m.totalSeconds)}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-6">
              <h2 className="text-base font-semibold text-stone-900">Effort by Category</h2>
              {data.byCategory.length === 0 ? (
                <p className="text-xs text-stone-500">No category effort recorded in range.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.byCategory.map((c) => (
                    <div
                      key={c.category}
                      className="flex items-center justify-between rounded border border-stone-200 bg-stone-50/70 px-3 py-2"
                    >
                      <span className="font-medium text-stone-800">
                        {c.category} ({c.completedTaskCount} done)
                      </span>
                      <span className="text-stone-600">{formatEffortHuman(c.totalSeconds)}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Estimation Accuracy */}
          <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-6">
            <h2 className="text-base font-semibold text-stone-900">
              Estimated vs. Actual Effort Accuracy
            </h2>
            {data.estimationAccuracy.insufficientData ? (
              <p className="text-xs text-stone-500">
                Insufficient historical data ({data.estimationAccuracy.sampleCount}/3 completed
                estimated tasks with tracked effort in this range). No accuracy metric is
                fabricated until 3+ valid samples exist.
              </p>
            ) : (
              <p className="text-xs text-stone-700">
                Across <strong>{data.estimationAccuracy.sampleCount}</strong> completed estimated
                tasks: median actual-to-estimated ratio is{' '}
                <strong>{data.estimationAccuracy.medianActualToEstimatedRatio}x</strong>, mean
                absolute error is{' '}
                <strong>{data.estimationAccuracy.meanAbsoluteErrorMinutes}m</strong>.
              </p>
            )}

            {data.estimateComparisons.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-stone-200 text-stone-500">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Task</th>
                      <th className="py-2 pr-3 font-medium">Category</th>
                      <th className="py-2 pr-3 font-medium">Estimated</th>
                      <th className="py-2 pr-3 font-medium">Actual</th>
                      <th className="py-2 font-medium">Ratio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {data.estimateComparisons.map((row) => (
                      <tr key={row.taskId}>
                        <td className="py-2 pr-3 font-medium text-stone-900">{row.title}</td>
                        <td className="py-2 pr-3 text-stone-600">{row.category}</td>
                        <td className="py-2 pr-3 text-stone-600">{row.originalEstimateMinutes}m</td>
                        <td className="py-2 pr-3 text-stone-600">{row.actualEffortMinutes}m</td>
                        <td className="py-2 font-mono text-stone-700">{row.ratio}x</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
