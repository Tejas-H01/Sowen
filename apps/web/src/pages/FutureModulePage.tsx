export interface FutureModulePageProps {
  title: string;
  pillar: 'PLAN' | 'FOCUS' | 'GROW';
  plannedPhase: string;
  summary: string;
}

export function FutureModulePage({
  title,
  pillar,
  plannedPhase,
  summary,
}: FutureModulePageProps) {
  return (
    <section aria-labelledby="future-heading" className="max-w-2xl space-y-4">
      <div className="space-y-1">
        <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">
          {pillar} · Scheduled for {plannedPhase}
        </p>
        <h1 id="future-heading" className="text-2xl font-semibold tracking-tight text-stone-900">
          {title}
        </h1>
      </div>

      <p className="text-sm leading-relaxed text-stone-700">{summary}</p>

      <div className="rounded-lg border border-dashed border-stone-300 bg-white p-5 text-xs text-stone-600">
        This module is intentionally deferred until Phase 1.2 core task management is verified. No
        placeholder metrics or simulated statistics are displayed.
      </div>
    </section>
  );
}
