import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { Link } from 'react-router-dom';
import { computeWorkSessionSnapshot } from '@sowen/domain';
import { useActiveFocusSessionQuery } from '../hooks/useFocus';
import { formatTimerClock } from '../lib/dateFormat';

export function ActiveFocusBanner() {
  const activeQuery = useActiveFocusSessionQuery();
  const [now, setNow] = useState(() => new Date());

  const session = activeQuery.data?.session ?? null;

  useEffect(() => {
    if (!session || session.status !== 'active') {
      return;
    }
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, [session]);

  if (!session) {
    return null;
  }

  const snapshot = computeWorkSessionSnapshot(
    {
      mode: session.mode,
      status: session.status,
      pomodoroPhase: session.pomodoroPhase,
      completedWorkIntervals: session.completedWorkIntervals,
      plannedDurationSeconds: session.plannedDurationSeconds,
      currentIntervalStartedAt: new Date(session.currentIntervalStartedAt),
      pausedAt: session.pausedAt ? new Date(session.pausedAt) : null,
      accumulatedPausedMs: session.accumulatedPausedMs,
      accumulatedActiveSeconds: session.accumulatedActiveSeconds,
      actualEffortSeconds: session.actualEffortSeconds,
    },
    now,
  );

  const displaySeconds =
    snapshot.remainingSeconds !== null ? snapshot.remainingSeconds : snapshot.elapsedSeconds;

  const phaseLabel =
    session.mode === 'pomodoro'
      ? session.pomodoroPhase === 'short_break'
        ? 'Short Break'
        : session.pomodoroPhase === 'long_break'
          ? 'Long Break'
          : 'Pomodoro'
      : session.mode === 'deep_work'
        ? 'Deep Work'
        : 'Stopwatch';

  return (
    <Link
      to="/focus"
      aria-label="Open active focus session"
      className="mt-4 block rounded-lg border border-[#c7ddd0] bg-[#eef4f0] p-3 text-xs transition-colors hover:border-[#2f5d46]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-medium text-[#234735]">
          <Timer className="h-3.5 w-3.5" aria-hidden="true" />
          {phaseLabel}
        </span>
        <span className="font-mono text-sm font-semibold tabular-nums text-[#234735]">
          {formatTimerClock(displaySeconds)}
        </span>
      </div>
      <p className="mt-1 truncate text-[11px] text-stone-700">
        {session.taskTitle ?? 'Task-independent session'}
      </p>
      <p className="mt-0.5 text-[11px] text-stone-500">
        {session.status === 'paused'
          ? 'Paused'
          : snapshot.isIntervalComplete
            ? 'Interval complete'
            : 'In progress'}
      </p>
    </Link>
  );
}
