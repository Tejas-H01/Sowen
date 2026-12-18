import { useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { SyncPullData, SyncTasksBatchResponseData } from '@sowen/contracts';
import { ApiClientError, apiRequest } from '../lib/apiClient';
import {
  getOfflineDbForUser,
  getOfflinePendingCounts,
  replaceOfflineTaskCache,
  type SyncConflictRecord,
} from '../lib/offlineDb';
import { useAuthStore } from '../stores/authStore';
import { useOfflineStore } from '../stores/offlineStore';

export async function refreshOfflineCounts(userId: string): Promise<void> {
  const { outboxCount, conflictCount } = await getOfflinePendingCounts(userId);
  useOfflineStore.getState().setCounts(outboxCount, conflictCount);
}

export async function flushOfflineOutboxForUser(userId: string): Promise<void> {
  const store = useOfflineStore.getState();
  if (!navigator.onLine) {
    store.setSyncStatus('offline');
    return;
  }

  const db = getOfflineDbForUser(userId);
  const outboxItems = await db.outbox.orderBy('seq').toArray();
  if (outboxItems.length === 0) {
    await refreshOfflineCounts(userId);
    return;
  }

  store.setSyncStatus('syncing');

  try {
    const res = await apiRequest<SyncTasksBatchResponseData>('/api/v1/sync/tasks', {
      method: 'POST',
      body: JSON.stringify({
        operations: outboxItems.map((item) => item.operation),
      }),
    });

    await db.transaction('rw', db.outbox, db.conflicts, db.tasks, async () => {
      for (const result of res.results) {
        const matched = outboxItems.find((o) => o.operationId === result.operationId);
        if (result.status === 'applied') {
          if (matched?.seq !== undefined) {
            await db.outbox.delete(matched.seq);
          }
          if (result.task) {
            await db.tasks.put(result.task);
          } else if (result.type === 'delete') {
            await db.tasks.delete(result.clientUuid);
          }
        } else if (result.status === 'conflict') {
          if (matched?.seq !== undefined) {
            await db.outbox.delete(matched.seq);
          }
          if (matched) {
            await db.conflicts.put({
              operationId: result.operationId,
              clientUuid: result.clientUuid,
              type: result.type,
              localTitle: matched.localTitle,
              message: result.message,
              operation: matched.operation,
              serverTask: result.task,
              detectedAt: new Date().toISOString(),
            });
          }
        } else if (result.status === 'rejected') {
          if (matched?.seq !== undefined) {
            await db.outbox.delete(matched.seq);
          }
        }
      }
    });

    // Pull server delta after flushing outbox
    const lastSyncMeta = await db.meta.get('lastSyncedAt');
    const pullData = await apiRequest<SyncPullData>(
      `/api/v1/sync/tasks/pull${lastSyncMeta ? `?since=${encodeURIComponent(lastSyncMeta.value)}` : ''}`,
    );
    await replaceOfflineTaskCache(userId, pullData.tasks, pullData.deletedClientUuids);
    await db.meta.put({ key: 'lastSyncedAt', value: pullData.serverNow });

    const counts = await getOfflinePendingCounts(userId);
    store.setCounts(counts.outboxCount, counts.conflictCount);
    if (counts.conflictCount > 0) {
      store.setSyncStatus('conflict');
    } else if (counts.outboxCount === 0) {
      store.setSyncStatus('synced');
    }
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 401) {
      store.setSyncStatus('auth_required', 'Session expired; sign in to resume synchronization');
      return;
    }
    store.setSyncStatus(
      'failed',
      err instanceof Error ? err.message : 'Synchronization failed',
    );
  }
}

export function useOfflineSyncManager() {
  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);
  const queryClient = useQueryClient();

  const syncNow = useCallback(async () => {
    if (!user) return;
    await flushOfflineOutboxForUser(user.id);
    void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  }, [user, queryClient]);

  useEffect(() => {
    const handleOnline = () => {
      useOfflineStore.getState().setOnline(true);
      void syncNow();
    };
    const handleOffline = () => {
      useOfflineStore.getState().setOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncNow]);

  useEffect(() => {
    if (authStatus === 'authenticated' && user) {
      void refreshOfflineCounts(user.id).then(() => {
        if (navigator.onLine) {
          void syncNow();
        }
      });
    }
  }, [authStatus, user, syncNow]);

  const resolveConflictAcceptServer = useCallback(
    async (conflict: SyncConflictRecord) => {
      if (!user) return;
      const db = getOfflineDbForUser(user.id);
      await db.transaction('rw', db.conflicts, db.tasks, async () => {
        await db.conflicts.delete(conflict.operationId);
        if (conflict.serverTask) {
          await db.tasks.put(conflict.serverTask);
        } else {
          await db.tasks.delete(conflict.clientUuid);
        }
      });
      await refreshOfflineCounts(user.id);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    [user, queryClient],
  );

  const resolveConflictKeepMine = useCallback(
    async (conflict: SyncConflictRecord) => {
      if (!user || !conflict.serverTask) return;
      const db = getOfflineDbForUser(user.id);
      const updatedOp = {
        ...conflict.operation,
        operationId: crypto.randomUUID(),
        ...('baseVersion' in conflict.operation
          ? { baseVersion: conflict.serverTask.version }
          : {}),
      };
      await db.transaction('rw', db.conflicts, db.outbox, async () => {
        await db.conflicts.delete(conflict.operationId);
        await db.outbox.add({
          operationId: updatedOp.operationId,
          clientUuid: conflict.clientUuid,
          type: conflict.type,
          operation: updatedOp,
          localTitle: conflict.localTitle,
          createdAt: new Date().toISOString(),
        });
      });
      await syncNow();
    },
    [user, syncNow],
  );

  return {
    syncNow,
    resolveConflictAcceptServer,
    resolveConflictKeepMine,
  };
}
