import { create } from 'zustand';

export type SyncStateKind =
  | 'online'
  | 'offline'
  | 'pending'
  | 'syncing'
  | 'synced'
  | 'conflict'
  | 'failed'
  | 'auth_required';

interface OfflineStoreState {
  isOnline: boolean;
  syncStatus: SyncStateKind;
  pendingOutboxCount: number;
  conflictCount: number;
  lastError: string | null;
  setOnline: (online: boolean) => void;
  setSyncStatus: (status: SyncStateKind, lastError?: string | null) => void;
  setCounts: (outboxCount: number, conflictCount: number) => void;
  reset: () => void;
}

export const useOfflineStore = create<OfflineStoreState>((set) => ({
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  syncStatus: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online',
  pendingOutboxCount: 0,
  conflictCount: 0,
  lastError: null,
  setOnline: (online) =>
    set((state) => ({
      isOnline: online,
      syncStatus: !online
        ? 'offline'
        : state.conflictCount > 0
          ? 'conflict'
          : state.pendingOutboxCount > 0
            ? 'pending'
            : 'online',
    })),
  setSyncStatus: (syncStatus, lastError = null) => set({ syncStatus, lastError }),
  setCounts: (pendingOutboxCount, conflictCount) =>
    set((state) => ({
      pendingOutboxCount,
      conflictCount,
      syncStatus: !state.isOnline
        ? 'offline'
        : conflictCount > 0
          ? 'conflict'
          : pendingOutboxCount > 0
            ? 'pending'
            : state.syncStatus === 'syncing' || state.syncStatus === 'synced'
              ? state.syncStatus
              : 'online',
    })),
  reset: () =>
    set({
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      syncStatus: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online',
      pendingOutboxCount: 0,
      conflictCount: 0,
      lastError: null,
    }),
}));
