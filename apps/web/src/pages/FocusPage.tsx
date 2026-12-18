import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Pause, Play, RotateCw, Square, XCircle } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import type { WorkSessionDto } from '@sowen/contracts';
import { computeWorkSessionSnapshot } from '@sowen/domain';
import {
  useActiveFocusSessionQuery,
  useAdvancePomodoroMutation,
  useCancelFocusMutation,
  useDailyFocusStatsQuery,
  useFinishFocusMutation,
  useFocusHistoryQuery,
  useLogManualEffortMutation,
  usePauseFocusMutation,
  useResumeFocusMutation,
  useStartFocusMutation,
} from '../hooks/useFocus';
import { useTasksListQuery } from '../hooks/useTasks';
import { ApiClientError } from '../lib/apiClient';
import {
  formatDateTimeInTimezone,
  formatEffortHuman,
  formatTimerClock,
  fromDatetimeLocalValue,
  toDatetimeLocalValue,
} from '../lib/dateFormat';
import { useAuthStore } from '../stores/authStore';

type SelectableTimerMode = 'pomodoro' | 'deep_work' | 'stopwatch';

export function FocusPage() {
  const user = useAuthStore((s) => s.user);
  const timezone = user?.timezone ?? 'UTC';
  const [searchParams] = useSearchParams();
  const initialTaskIdFromUrl = searchParams.get('taskId') ?? '';

  const activeQuery = useActiveFocusSessionQuery();
  const dailyStatsQuery = useDailyFocusStatsQuery();
  const historyQuery = useFocusHistoryQuery({ page: 1, limit: 15 });
  const pendingTasksQuery = useTasksListQuery({
    status: 'pending',
    sortBy: 'dueAt',
    sortOrder: 'asc',
    page: 1,
    limit: 100,
  });

  const startMutation = useStartFocusMutation();
  const pauseMutation = usePauseFocusMutation();
  const resumeMutation = useResumeFocusMutation();
  const advanceMutation = useAdvancePomodoroMutation();
  const finishMutation = useFinishFocusMutation();
  const cancelMutation = useCancelFocusMutation();
  const manualMutation = useLogManualEffortMutation();

  // Start configuration state
  const [mode, setMode] = useState<SelectableTimerMode>('pomodoro');
  const [selectedTaskOverride, setSelectedTaskOverride] = useState<string | null>(null);
  const [deepWorkMinutes, setDeepWorkMinutes] = useState(60);
  const [workMinutes, setWorkMinutes] = useState(25);
  const [shortBreakMinutes, setShortBreakMinutes] = useState(5);
  const [longBreakMinutes, setLongBreakMinutes] = useState(15);
  const [intervalsBeforeLongBreak, setIntervalsBeforeLongBreak] = useState(4);
  const [startNotes, setStartNotes] = useState('');
  const [activeNotesDraft, setActiveNotesDraft] = useState<{
    sessionId: string;
    text: string;
  } | null>(null);
  const [confirmCancelSessionId, setConfirmCancelSessionId] = useState<string | null>(null);

  // Completed summary state
  const [lastFinishedSession, setLastFinishedSession] = useState<WorkSessionDto | null>(null);

  // Manual effort logging state
  const [manualTaskOverride, setManualTaskOverride] = useState<string | null>(null);
  const [manualDuration, setManualDuration] = useState('30');
  const [manualWorkedAt, setManualWorkedAt] = useState(() =>
    toDatetimeLocalValue(new Date().toISOString()),
  );
  const [manualNotes, setManualNotes] = useState('');
  const [manualClientError, setManualClientError] = useState<string | null>(null);
  const [manualSuccessNotice, setManualSuccessNotice] = useState<string | null>(null);

  const selectedTaskId = selectedTaskOverride ?? initialTaskIdFromUrl;
  const manualTaskId = manualTaskOverride ?? initialTaskIdFromUrl;

  const activeSession = activeQuery.data?.session ?? null;
  const [now, setNow] = useState(() => new Date());

  const sessionNotes = activeSession
    ? activeNotesDraft?.sessionId === activeSession.id
      ? activeNotesDraft.text
      : activeSession.notes
    : startNotes;
  const confirmCancel = Boolean(activeSession && confirmCancelSessionId === activeSession.id);

  useEffect(() => {
    if (!activeSession || activeSession.status !== 'active') {
      return;
    }
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeSession]);

  const activeSnapshot = activeSession
    ? computeWorkSessionSnapshot(
        {
          mode: activeSession.mode,
          status: activeSession.status,
          pomodoroPhase: activeSession.pomodoroPhase,
          completedWorkIntervals: activeSession.completedWorkIntervals,
          plannedDurationSeconds: activeSession.plannedDurationSeconds,
          currentIntervalStartedAt: new Date(activeSession.currentIntervalStartedAt),
          pausedAt: activeSession.pausedAt ? new Date(activeSession.pausedAt) : null,
          accumulatedPausedMs: activeSession.accumulatedPausedMs,
          accumulatedActiveSeconds: activeSession.accumulatedActiveSeconds,
          actualEffortSeconds: activeSession.actualEffortSeconds,
        },
        now,
      )
    : null;

  const isMutating =
    startMutation.isPending ||
    pauseMutation.isPending ||
    resumeMutation.isPending ||
    advanceMutation.isPending ||
    finishMutation.isPending ||
    cancelMutation.isPending;

  const handleStart = async (e: FormEvent) => {
    e.preventDefault();
    setLastFinishedSession(null);
    setNow(new Date());

    await startMutation.mutateAsync({
      mode,
      taskId: selectedTaskId || null,
      notes: startNotes.trim(),
      ...(mode === 'deep_work' ? { plannedDurationMinutes: deepWorkMinutes } : {}),
      ...(mode === 'pomodoro'
        ? {
            pomodoroConfig: {
              workDurationMinutes: workMinutes,
              shortBreakMinutes,
              longBreakMinutes,
              intervalsBeforeLongBreak,
            },
          }
        : {}),
    });
    setStartNotes('');
  };

  const handleFinish = async () => {
    if (!activeSession) return;
    const result = await finishMutation.mutateAsync({
      id: activeSession.id,
      data: {
        version: activeSession.version,
        notes: sessionNotes.trim(),
      },
    });
    setLastFinishedSession(result.session);
    setActiveNotesDraft(null);
    setConfirmCancelSessionId(null);
  };

  const handleCancel = async () => {
    if (!activeSession) return;
    await cancelMutation.mutateAsync({
      id: activeSession.id,
      version: activeSession.version,
    });
    setConfirmCancelSessionId(null);
    setActiveNotesDraft(null);
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setManualClientError(null);
    setManualSuccessNotice(null);

    const parsedDuration = Number(manualDuration);
    if (!Number.isInteger(parsedDuration) || parsedDuration < 1 || parsedDuration > 1440) {
      setManualClientError('Duration must be a whole number between 1 and 1440 minutes.');
      return;
    }

    const workedAtIso = fromDatetimeLocalValue(manualWorkedAt);
    if (!workedAtIso) {
      setManualClientError('Please provide a valid work date and time.');
      return;
    }
    if (Date.parse(workedAtIso) > Date.now()) {
      setManualClientError('Work date and time cannot be in the future.');
      return;
    }

    try {
      const res = await manualMutation.mutateAsync({
        taskId: manualTaskId || null,
        durationMinutes: parsedDuration,
        workedAt: workedAtIso,
        notes: manualNotes.trim(),
      });
      setManualNotes('');
      setManualWorkedAt(toDatetimeLocalValue(new Date().toISOString()));
      setManualSuccessNotice(
        `Logged ${formatEffortHuman(res.session.actualEffortSeconds)}${res.session.taskTitle ? ` for "${res.session.taskTitle}"` : ''}.`,
      );
    } catch {
      // Handled via manualMutation.error
    }
  };

  const activeError =
    [
      startMutation.error,
      pauseMutation.error,
      resumeMutation.error,
      advanceMutation.error,
      finishMutation.error,
      cancelMutation.error,
    ].find((e): e is ApiClientError => e instanceof ApiClientError)?.message ?? null;

  const manualError =
    manualClientError ??
    (manualMutation.error instanceof ApiClientError ? manualMutation.error.message : null);

  const pendingTasks = pendingTasksQuery.data?.items ?? [];
  const dailyStats = dailyStatsQuery.data;

  const timerDisplaySeconds = activeSnapshot
    ? activeSnapshot.remainingSeconds !== null
      ? activeSnapshot.remainingSeconds
      : activeSnapshot.elapsedSeconds
    : mode === 'pomodoro'
      ? workMinutes * 60
      : mode === 'deep_work'
        ? deepWorkMinutes * 60
        : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">Focus</p>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">
            Focus Workspace
          </h1>
          <p className="mt-1 text-xs text-stone-500">
            Authoritative effort tracking · Timestamp-based timers · {timezone}
          </p>
        </div>

        <div className="flex gap-3">
          <div className="rounded-lg border border-stone-200 bg-white px-4 py-2.5">
            <p className="text-[11px] text-stone-500">Today&apos;s Focus</p>
            <p className="text-lg font-semibold text-stone-900" data-testid="daily-focus-total">
              {dailyStats ? formatEffortHuman(dailyStats.totalFocusSeconds) : '0m'}
            </p>
          </div>
          <div className="rounded-lg border border-stone-200 bg-white px-4 py-2.5">
            <p className="text-[11px] text-stone-500">Sessions Today</p>
            <p className="text-lg font-semibold text-stone-900" data-testid="daily-session-count">
              {dailyStats ? dailyStats.completedSessionCount : 0}
            </p>
          </div>
        </div>
      </header>

      {lastFinishedSession && (
        <section
          aria-live="polite"
          className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div className="space-y-1 text-sm">
              <p className="font-medium text-emerald-950">
                Session recorded: {formatEffortHuman(lastFinishedSession.actualEffortSeconds)}
              </p>
              <p className="text-xs text-emerald-900">
                Task: {lastFinishedSession.taskTitle ?? 'Task-independent session'} · Mode:{' '}
                {formatModeLabel(lastFinishedSession.mode)}
              </p>
              {lastFinishedSession.notes && (
                <p className="text-xs text-emerald-800">Notes: {lastFinishedSession.notes}</p>
              )}
              <p className="text-[11px] text-emerald-700">
                Task completion status was kept unchanged.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Quiet Primary Timer Card */}
      <section
        aria-label="Focus timer"
        className="rounded-xl border border-stone-200 bg-white p-6 md:p-8"
      >
        {activeError && (
          <div
            role="alert"
            className="mb-5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            {activeError}
          </div>
        )}

        {activeQuery.isLoading ? (
          <p className="py-12 text-center text-sm text-stone-500">Checking active session…</p>
        ) : activeSession && activeSnapshot ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-4">
              <div>
                <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">
                  {formatSessionPhaseTitle(activeSession)}
                </p>
                <p className="mt-0.5 text-sm font-medium text-stone-900">
                  {activeSession.taskTitle ?? 'Task-independent session'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {activeSession.mode === 'pomodoro' && (
                  <span className="rounded border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs text-stone-700">
                    Work intervals done: {activeSession.completedWorkIntervals}
                  </span>
                )}
                <span
                  className={`rounded border px-2.5 py-1 text-xs font-medium ${
                    activeSession.status === 'paused'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : activeSnapshot.isIntervalComplete
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-[#c7ddd0] bg-[#eef4f0] text-[#234735]'
                  }`}
                >
                  {activeSession.status === 'paused'
                    ? 'Paused'
                    : activeSnapshot.isIntervalComplete
                      ? 'Interval Complete'
                      : 'Active'}
                </span>
              </div>
            </div>

            <div className="py-4 text-center">
              <p
                data-testid="focus-timer-clock"
                className="font-mono text-5xl font-semibold tracking-tight tabular-nums text-stone-900 md:text-6xl"
              >
                {formatTimerClock(timerDisplaySeconds)}
              </p>
              <p className="mt-2 text-xs text-stone-500">
                Recorded active effort so far:{' '}
                <span className="font-medium text-stone-700">
                  {formatEffortHuman(activeSnapshot.authoritativeEffortSeconds)}
                </span>
                {activeSession.mode === 'pomodoro' && activeSession.pomodoroPhase !== 'work'
                  ? ' (break time excluded)'
                  : ''}
              </p>
              {activeSnapshot.isIntervalComplete && (
                <p className="mt-2 text-xs font-medium text-[#2f5d46]">
                  Target duration reached. Finish to record effort
                  {activeSession.mode === 'pomodoro' ? ' or advance to the next interval.' : '.'}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="active-session-notes" className="block text-xs font-medium text-stone-700">
                Session notes (optional)
              </label>
              <textarea
                id="active-session-notes"
                rows={2}
                maxLength={2000}
                value={sessionNotes}
                onChange={(e) =>
                  setActiveNotesDraft({
                    sessionId: activeSession.id,
                    text: e.target.value,
                  })
                }
                placeholder="What did you work on or unblock?"
                className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                {activeSession.status === 'active' ? (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() =>
                      pauseMutation.mutate({
                        id: activeSession.id,
                        version: activeSession.version,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50"
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() =>
                      resumeMutation.mutate({
                        id: activeSession.id,
                        version: activeSession.version,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#2f5d46] px-4 py-2 text-sm font-medium text-white hover:bg-[#234735] disabled:opacity-50"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Resume
                  </button>
                )}

                {activeSession.mode === 'pomodoro' && (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() =>
                      advanceMutation.mutate({
                        id: activeSession.id,
                        version: activeSession.version,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#2f5d46] bg-[#eef4f0] px-4 py-2 text-sm font-medium text-[#234735] hover:bg-[#e1ede6] disabled:opacity-50"
                  >
                    <RotateCw className="h-4 w-4" aria-hidden="true" />
                    {activeSession.pomodoroPhase === 'work'
                      ? 'Complete Interval & Start Break'
                      : 'Start Next Focus Interval'}
                  </button>
                )}

                <button
                  type="button"
                  disabled={isMutating}
                  onClick={handleFinish}
                  className="inline-flex items-center gap-1.5 rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                >
                  <Square className="h-4 w-4" aria-hidden="true" />
                  Finish &amp; Record
                </button>
              </div>

              {!confirmCancel ? (
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => setConfirmCancelSessionId(activeSession.id)}
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-stone-500 hover:bg-red-50 hover:text-red-700"
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Cancel Session
                </button>
              ) : (
                <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs">
                  <span className="text-red-800">Discard effort?</span>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={handleCancel}
                    className="font-medium text-red-700 hover:underline"
                  >
                    Confirm cancel
                  </button>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setConfirmCancelSessionId(null)}
                    className="text-stone-600 hover:underline"
                  >
                    Keep
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleStart} className="space-y-6">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Focus mode">
              {(
                [
                  { id: 'pomodoro', label: 'Pomodoro' },
                  { id: 'deep_work', label: 'Deep Work' },
                  { id: 'stopwatch', label: 'Stopwatch' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === item.id}
                  onClick={() => setMode(item.id)}
                  className={`rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
                    mode === item.id
                      ? 'bg-[#eef4f0] text-[#234735] ring-1 ring-[#c7ddd0]'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200/70'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="py-2 text-center">
              <p className="font-mono text-5xl font-semibold tracking-tight tabular-nums text-stone-900 md:text-6xl">
                {formatTimerClock(timerDisplaySeconds)}
              </p>
              <p className="mt-2 text-xs text-stone-500">
                {mode === 'pomodoro'
                  ? 'Structured focus intervals with explicit work/break transitions.'
                  : mode === 'deep_work'
                    ? 'Single uninterrupted countdown capped at planned duration.'
                    : 'Open-ended elapsed tracking until you finish.'}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="focus-task" className="block text-xs font-medium text-stone-700">
                  Associated task (optional)
                </label>
                <select
                  id="focus-task"
                  value={selectedTaskId}
                  onChange={(e) => setSelectedTaskOverride(e.target.value)}
                  className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
                >
                  <option value="">Task-independent focus session</option>
                  {pendingTasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.title} ({task.category})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="focus-notes" className="block text-xs font-medium text-stone-700">
                  Session intention / notes (optional)
                </label>
                <input
                  id="focus-notes"
                  type="text"
                  maxLength={2000}
                  value={startNotes}
                  onChange={(e) => setStartNotes(e.target.value)}
                  placeholder="Target outcome for this session"
                  className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-[#2f5d46] focus:outline-none"
                />
              </div>
            </div>

            {mode === 'pomodoro' && (
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-stone-200 bg-stone-50/70 p-4 sm:grid-cols-4">
                <div>
                  <label htmlFor="pomo-work" className="block text-xs text-stone-600">
                    Focus (min)
                  </label>
                  <input
                    id="pomo-work"
                    type="number"
                    min={1}
                    max={180}
                    value={workMinutes}
                    onChange={(e) => setWorkMinutes(Math.max(1, Number(e.target.value) || 25))}
                    className="mt-1 w-full rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pomo-short" className="block text-xs text-stone-600">
                    Short break (min)
                  </label>
                  <input
                    id="pomo-short"
                    type="number"
                    min={1}
                    max={60}
                    value={shortBreakMinutes}
                    onChange={(e) => setShortBreakMinutes(Math.max(1, Number(e.target.value) || 5))}
                    className="mt-1 w-full rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pomo-long" className="block text-xs text-stone-600">
                    Long break (min)
                  </label>
                  <input
                    id="pomo-long"
                    type="number"
                    min={1}
                    max={90}
                    value={longBreakMinutes}
                    onChange={(e) => setLongBreakMinutes(Math.max(1, Number(e.target.value) || 15))}
                    className="mt-1 w-full rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pomo-intervals" className="block text-xs text-stone-600">
                    Long break every
                  </label>
                  <input
                    id="pomo-intervals"
                    type="number"
                    min={1}
                    max={10}
                    value={intervalsBeforeLongBreak}
                    onChange={(e) =>
                      setIntervalsBeforeLongBreak(Math.max(1, Number(e.target.value) || 4))
                    }
                    className="mt-1 w-full rounded border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>
            )}

            {mode === 'deep_work' && (
              <div className="max-w-xs rounded-lg border border-stone-200 bg-stone-50/70 p-4">
                <label htmlFor="deep-duration" className="block text-xs font-medium text-stone-700">
                  Deep Work duration (minutes)
                </label>
                <input
                  id="deep-duration"
                  type="number"
                  min={1}
                  max={480}
                  value={deepWorkMinutes}
                  onChange={(e) => setDeepWorkMinutes(Math.max(1, Number(e.target.value) || 60))}
                  className="mt-1 w-full rounded border border-stone-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-stone-500">
                Finishing a focus session records effort without auto-completing the task.
              </p>
              <button
                type="submit"
                disabled={isMutating}
                className="inline-flex items-center gap-2 rounded-md bg-[#2f5d46] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#234735] disabled:opacity-50"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                {startMutation.isPending ? 'Starting…' : 'Start Focus'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Manual Effort Logging */}
      <section className="rounded-xl border border-stone-200 bg-white p-6">
        <h2 className="text-base font-semibold text-stone-900">Log Manual Effort</h2>
        <p className="mt-1 text-xs text-stone-500">
          Record completed offline or untracked work. Future timestamps are rejected.
        </p>

        <form onSubmit={handleManualSubmit} className="mt-4 space-y-4">
          {manualError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {manualError}
            </div>
          )}
          {manualSuccessNotice && (
            <div
              role="status"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
            >
              {manualSuccessNotice}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="manual-task" className="block text-xs font-medium text-stone-700">
                Task (optional)
              </label>
              <select
                id="manual-task"
                value={manualTaskId}
                onChange={(e) => setManualTaskOverride(e.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
              >
                <option value="">Task-independent work</option>
                {pendingTasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="manual-duration" className="block text-xs font-medium text-stone-700">
                Duration (minutes)
              </label>
              <input
                id="manual-duration"
                type="number"
                min={1}
                max={1440}
                required
                value={manualDuration}
                onChange={(e) => setManualDuration(e.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
              />
            </div>

            <div>
              <label htmlFor="manual-date" className="block text-xs font-medium text-stone-700">
                Work date &amp; time
              </label>
              <input
                id="manual-date"
                type="datetime-local"
                required
                value={manualWorkedAt}
                onChange={(e) => setManualWorkedAt(e.target.value)}
                className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="manual-notes" className="block text-xs font-medium text-stone-700">
              Notes (optional)
            </label>
            <input
              id="manual-notes"
              type="text"
              maxLength={2000}
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Summary of completed work"
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
            />
          </div>

          <button
            type="submit"
            disabled={manualMutation.isPending}
            className="rounded-md border border-stone-300 bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
          >
            {manualMutation.isPending ? 'Recording…' : 'Log Manual Effort'}
          </button>
        </form>
      </section>

      {/* Recent Session History */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">Recent Focus History</h2>

        {historyQuery.isLoading && (
          <p className="text-xs text-stone-500">Loading session history…</p>
        )}

        {historyQuery.data && historyQuery.data.items.length === 0 && (
          <p className="rounded-lg border border-dashed border-stone-300 bg-white p-6 text-center text-xs text-stone-500">
            No focus sessions recorded yet.
          </p>
        )}

        {historyQuery.data && historyQuery.data.items.length > 0 && (
          <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {historyQuery.data.items.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate text-sm font-medium text-stone-900">
                    {item.taskTitle ?? 'Task-independent session'}
                  </p>
                  <p className="text-xs text-stone-500">
                    {formatModeLabel(item.mode)} ·{' '}
                    {item.status === 'completed'
                      ? `${formatEffortHuman(item.actualEffortSeconds)} recorded`
                      : item.status}
                    {item.notes ? ` · ${item.notes}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-stone-400">
                  {formatDateTimeInTimezone(item.endedAt ?? item.startedAt, timezone)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function formatModeLabel(mode: WorkSessionDto['mode']): string {
  switch (mode) {
    case 'pomodoro':
      return 'Pomodoro';
    case 'deep_work':
      return 'Deep Work';
    case 'stopwatch':
      return 'Stopwatch';
    case 'manual':
      return 'Manual';
  }
}

function formatSessionPhaseTitle(session: WorkSessionDto): string {
  if (session.mode === 'pomodoro') {
    if (session.pomodoroPhase === 'short_break') return 'Pomodoro · Short Break';
    if (session.pomodoroPhase === 'long_break') return 'Pomodoro · Long Break';
    return `Pomodoro · Focus Interval #${session.completedWorkIntervals + 1}`;
  }
  return formatModeLabel(session.mode);
}
