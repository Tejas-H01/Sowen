import { useEffect, useState } from 'react';
import { AlertTriangle, Cloud, CloudOff, RefreshCw } from 'lucide-react';
import { useOfflineSyncManager } from '../hooks/useOfflineSync';
import { getOfflineDbForUser, type SyncConflictRecord } from '../lib/offlineDb';
import { useAuthStore } from '../stores/authStore';
import { useOfflineStore } from '../stores/offlineStore';

export function OfflineStatusBanner() {
  const user = useAuthStore((s) => s.user);
  const { syncStatus, pendingOutboxCount, conflictCount, lastError } = useOfflineStore();
  const { syncNow, resolveConflictAcceptServer, resolveConflictKeepMine } =
    useOfflineSyncManager();

  const [conflicts, setConflicts] = useState<SyncConflictRecord[]>([]);
  const [showConflicts, setShowConflicts] = useState(false);

  useEffect(() => {
    if (!user || conflictCount === 0) {
      return;
    }
    void getOfflineDbForUser(user.id)
      .conflicts.toArray()
      .then(setConflicts);
  }, [user, conflictCount]);

  const label =
    syncStatus === 'offline'
      ? `Offline${pendingOutboxCount > 0 ? ` (${pendingOutboxCount} pending)` : ''}`
      : syncStatus === 'syncing'
        ? 'Synchronizing…'
        : syncStatus === 'conflict'
          ? `Sync conflict (${conflictCount})`
          : syncStatus === 'auth_required'
            ? 'Re-auth required for sync'
            : syncStatus === 'failed'
              ? 'Sync failed'
              : pendingOutboxCount > 0
                ? `Pending sync (${pendingOutboxCount})`
                : syncStatus === 'synced'
                  ? 'Synchronized'
                  : 'Online';

  return (
    <div className="mt-3 space-y-2 rounded-lg border border-stone-200 bg-stone-50/70 p-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-medium text-stone-700">
          {syncStatus === 'offline' ? (
            <CloudOff className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
          ) : syncStatus === 'conflict' || syncStatus === 'failed' ? (
            <AlertTriangle className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
          ) : (
            <Cloud className="h-3.5 w-3.5 text-[#2f5d46]" aria-hidden="true" />
          )}
          {label}
        </span>

        {(pendingOutboxCount > 0 || syncStatus === 'failed') && syncStatus !== 'offline' && (
          <button
            type="button"
            onClick={() => void syncNow()}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2f5d46] hover:underline"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Sync
          </button>
        )}
      </div>

      {lastError && <p className="text-[11px] text-red-700">{lastError}</p>}

      {conflictCount > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowConflicts((v) => !v)}
            className="text-[11px] font-medium text-red-700 hover:underline"
          >
            {showConflicts ? 'Hide conflicts' : 'Resolve conflicts'}
          </button>

          {showConflicts && (
            <div className="mt-2 space-y-2">
              {conflicts.map((c) => (
                <div
                  key={c.operationId}
                  className="space-y-1 rounded border border-red-200 bg-white p-2 text-[11px]"
                >
                  <p className="font-medium text-stone-900">{c.localTitle}</p>
                  <p className="text-red-700">{c.message}</p>
                  <div className="flex gap-2 pt-1">
                    {c.serverTask && (
                      <button
                        type="button"
                        onClick={() => void resolveConflictKeepMine(c)}
                        className="font-medium text-[#2f5d46] hover:underline"
                      >
                        Keep mine
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void resolveConflictAcceptServer(c)}
                      className="text-stone-600 hover:underline"
                    >
                      Accept server
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
