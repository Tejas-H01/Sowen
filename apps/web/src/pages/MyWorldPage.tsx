import { useQuery } from '@tanstack/react-query';
import { Award, CheckCircle2, Lock, Sprout } from 'lucide-react';
import type { UserWorldStateData } from '@sowen/contracts';
import { apiRequest } from '../lib/apiClient';
import { formatDateTimeInTimezone } from '../lib/dateFormat';
import { useAuthStore } from '../stores/authStore';

export function MyWorldPage() {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const timezone = user?.timezone ?? 'UTC';

  const worldQuery = useQuery({
    queryKey: ['world'],
    queryFn: () => apiRequest<UserWorldStateData>('/api/v1/world'),
    enabled: status === 'authenticated',
  });

  const data = worldQuery.data;
  const unlocked = new Set(
    (data?.elements ?? []).filter((e) => e.unlocked).map((e) => e.id),
  );

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-[#2f5d46] uppercase">Grow</p>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">My World</h1>
          <p className="mt-1 text-xs text-stone-500">
            Private, non-punitive progression grown from verified task completions and timed focus.
          </p>
        </div>

        {data && (
          <div className="flex gap-3">
            <div className="rounded-lg border border-stone-200 bg-white px-4 py-2">
              <p className="text-[11px] text-stone-500">Level</p>
              <p className="text-lg font-semibold text-[#234735]">{data.level}</p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white px-4 py-2">
              <p className="text-[11px] text-stone-500">Total XP</p>
              <p className="text-lg font-semibold text-stone-900">{data.totalXp}</p>
            </div>
            <div className="rounded-lg border border-stone-200 bg-white px-4 py-2">
              <p className="text-[11px] text-stone-500">Productive Days</p>
              <p className="text-lg font-semibold text-stone-900">{data.productiveDaysCount}</p>
            </div>
          </div>
        )}
      </header>

      {worldQuery.isLoading && (
        <p className="text-sm text-stone-500">Loading your personal environment…</p>
      )}

      {data && (
        <>
          {/* Progress bar + Deterministic SVG Garden */}
          <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-6">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-stone-800">
                Level {data.level} Progress ({data.totalXp} / {data.nextLevelXp} XP)
              </span>
              <span className="text-stone-500">
                {Math.round(data.progressRatio * 100)}% to Level {data.level + 1}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
              <div
                className="h-full rounded-full bg-[#2f5d46]"
                style={{ width: `${Math.round(data.progressRatio * 100)}%` }}
              />
            </div>

            <div className="overflow-hidden rounded-xl border border-stone-200 bg-[#f3f6f2]">
              <svg
                viewBox="0 0 800 320"
                role="img"
                aria-label={`Personal Sowen garden at Level ${data.level}`}
                className="h-auto w-full"
              >
                {/* Calm sky & hills */}
                <rect width="800" height="320" fill="#eef3ec" />
                <path d="M0 220 Q200 185 420 215 T800 205 L800 320 L0 320 Z" fill="#dde7da" />
                <path d="M0 245 Q260 225 520 250 T800 240 L800 320 L0 320 Z" fill="#c7d8c3" />

                {/* Still Creek & Pond (400 XP) */}
                {unlocked.has('creek_pond') && (
                  <g>
                    <path
                      d="M460 265 Q560 248 680 268 Q750 280 800 272 L800 315 Q620 310 470 290 Z"
                      fill="#9ec1c9"
                    />
                    <ellipse cx="610" cy="285" rx="75" ry="16" fill="#b4d2d9" opacity="0.6" />
                  </g>
                )}

                {/* Stone Pathway (100 XP) */}
                {unlocked.has('stepping_stones') && (
                  <g fill="#b9b5aa">
                    <ellipse cx="260" cy="288" rx="22" ry="8" />
                    <ellipse cx="320" cy="278" rx="20" ry="7" />
                    <ellipse cx="380" cy="270" rx="22" ry="7" />
                    <ellipse cx="440" cy="264" rx="18" ry="6" />
                  </g>
                )}

                {/* Cedar Footbridge (650 XP) */}
                {unlocked.has('wooden_footbridge') && (
                  <g>
                    <path
                      d="M520 262 Q575 240 630 262"
                      fill="none"
                      stroke="#8a6345"
                      strokeWidth="10"
                      strokeLinecap="round"
                    />
                    <line x1="535" y1="255" x2="535" y2="240" stroke="#755237" strokeWidth="4" />
                    <line x1="575" y1="248" x2="575" y2="233" stroke="#755237" strokeWidth="4" />
                    <line x1="615" y1="255" x2="615" y2="240" stroke="#755237" strokeWidth="4" />
                    <path
                      d="M532 240 Q575 224 618 240"
                      fill="none"
                      stroke="#755237"
                      strokeWidth="3"
                    />
                  </g>
                )}

                {/* Garden Clearing & Sprout (Default 0 XP) */}
                {unlocked.has('seedling_patch') && (
                  <g>
                    <ellipse cx="180" cy="274" rx="45" ry="12" fill="#9fb698" />
                    <path d="M180 272 L180 245" stroke="#3c6e47" strokeWidth="3" />
                    <path d="M180 256 Q165 245 160 255 Q168 263 180 256 Z" fill="#528a5e" />
                    <path d="M180 250 Q196 239 201 249 Q193 257 180 250 Z" fill="#649e70" />
                  </g>
                )}

                {/* Meadow Wildflowers (40 XP) */}
                {unlocked.has('wildflowers') && (
                  <g>
                    <circle cx="115" cy="264" r="4" fill="#d98a6c" />
                    <circle cx="128" cy="270" r="3.5" fill="#e5ba62" />
                    <circle cx="235" cy="260" r="4" fill="#e5ba62" />
                    <circle cx="248" cy="268" r="3.5" fill="#c9859e" />
                  </g>
                )}

                {/* Young Oak Tree (220 XP) */}
                {unlocked.has('sapling_oak') && (
                  <g>
                    <rect x="332" y="185" width="12" height="58" rx="3" fill="#7c5d45" />
                    <circle cx="338" cy="172" r="32" fill="#4f7c58" />
                    <circle cx="318" cy="184" r="22" fill="#5f8d68" />
                    <circle cx="358" cy="184" r="22" fill="#446e4c" />
                  </g>
                )}

                {/* Highland Pine (900 XP) */}
                {unlocked.has('ancient_pine') && (
                  <g>
                    <rect x="108" y="165" width="12" height="65" fill="#6b4e38" />
                    <polygon points="114,90 74,160 154,160" fill="#2f5d46" />
                    <polygon points="114,120 68,192 160,192" fill="#3b6e54" />
                  </g>
                )}

                {/* Study Pavilion Landmark (1600 XP) */}
                {unlocked.has('lantern_pavilion') && (
                  <g>
                    <rect x="650" y="175" width="76" height="50" fill="#ebe3d5" />
                    <polygon points="640,178 688,140 736,178" fill="#6e503b" />
                    <rect x="680" y="195" width="16" height="30" fill="#8b694e" />
                    <circle cx="666" cy="195" r="5" fill="#e6b655" />
                    <circle cx="710" cy="195" r="5" fill="#e6b655" />
                  </g>
                )}
              </svg>
            </div>

            <p className="text-[11px] text-stone-500">
              Missing a day never reduces your XP or level. Manual effort logs feed Insights and
              task effort without granting XP.
            </p>
          </section>

          {/* World Elements Unlock Catalog */}
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
              <Sprout className="h-4 w-4 text-[#2f5d46]" aria-hidden="true" />
              Environment Elements
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {data.elements.map((el) => (
                <div
                  key={el.id}
                  className={`rounded-lg border p-3.5 text-xs ${
                    el.unlocked
                      ? 'border-[#c7ddd0] bg-[#f6faf7]'
                      : 'border-stone-200 bg-white opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-stone-900">{el.name}</span>
                    {el.unlocked ? (
                      <CheckCircle2 className="h-4 w-4 text-[#2f5d46]" aria-hidden="true" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
                    )}
                  </div>
                  <p className="mt-1 text-stone-600">{el.description}</p>
                  <p className="mt-2 text-[11px] text-stone-500">
                    Unlocks at Level {el.requiredLevel} ({el.requiredXp} XP)
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Achievements */}
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
              <Award className="h-4 w-4 text-[#2f5d46]" aria-hidden="true" />
              Achievements
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {data.achievements.map((ach) => (
                <div
                  key={ach.id}
                  className={`rounded-lg border p-4 text-xs ${
                    ach.unlocked ? 'border-[#c7ddd0] bg-white' : 'border-stone-200 bg-stone-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-stone-900">{ach.title}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        ach.unlocked
                          ? 'bg-[#eef4f0] text-[#234735]'
                          : 'bg-stone-200/70 text-stone-600'
                      }`}
                    >
                      {ach.unlocked ? `Unlocked · +${ach.xpBonus} XP` : `Locked · +${ach.xpBonus} XP`}
                    </span>
                  </div>
                  <p className="mt-1 text-stone-600">{ach.description}</p>
                  <p className="mt-1.5 text-[11px] text-stone-500">
                    Requirement: {ach.requirementText}
                    {ach.unlockedAt
                      ? ` · Earned ${formatDateTimeInTimezone(ach.unlockedAt, timezone)}`
                      : ''}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Recent Reward Ledger */}
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-stone-900">Recent Reward Ledger</h2>
            {data.recentRewards.length === 0 ? (
              <p className="rounded-lg border border-dashed border-stone-300 bg-white p-6 text-center text-xs text-stone-500">
                Complete a task or timed focus session to earn your first progression reward.
              </p>
            ) : (
              <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
                {data.recentRewards.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                    <div>
                      <p className="font-medium text-stone-900">{ev.description}</p>
                      <p className="text-[11px] text-stone-500">
                        {formatDateTimeInTimezone(ev.createdAt, timezone)}
                      </p>
                    </div>
                    <span className="font-semibold text-[#234735]">+{ev.xpAmount} XP</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
