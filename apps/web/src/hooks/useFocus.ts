import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ActiveFocusSessionData,
  DailyFocusStatsData,
  FinishFocusSessionRequest,
  FocusSessionListQuery,
  LogManualEffortRequest,
  PaginationMeta,
  StartFocusSessionRequest,
  TaskEffortSummaryData,
  WorkSessionDto,
} from '@sowen/contracts';
import { apiRequest } from '../lib/apiClient';
import { useAuthStore } from '../stores/authStore';

export function useActiveFocusSessionQuery() {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['focus', 'active'],
    queryFn: () => apiRequest<ActiveFocusSessionData>('/api/v1/focus-sessions/active'),
    enabled: status === 'authenticated',
    refetchOnWindowFocus: true,
  });
}

export function useDailyFocusStatsQuery() {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['focus', 'daily-stats'],
    queryFn: () => apiRequest<DailyFocusStatsData>('/api/v1/focus-sessions/stats/daily'),
    enabled: status === 'authenticated',
  });
}

export function useFocusHistoryQuery(query: Partial<FocusSessionListQuery> = {}) {
  const status = useAuthStore((s) => s.status);
  const params = new URLSearchParams();
  if (query.taskId) params.set('taskId', query.taskId);
  if (query.mode) params.set('mode', query.mode);
  if (query.status) params.set('status', query.status);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();

  return useQuery({
    queryKey: ['focus', 'history', query],
    queryFn: () =>
      apiRequest<{ items: WorkSessionDto[]; pagination: PaginationMeta }>(
        `/api/v1/focus-sessions${qs ? `?${qs}` : ''}`,
      ),
    enabled: status === 'authenticated',
  });
}

export function useTaskEffortSummaryQuery(taskId: string | null) {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['focus', 'task-summary', taskId],
    queryFn: () => apiRequest<TaskEffortSummaryData>(`/api/v1/focus-sessions/tasks/${taskId}/summary`),
    enabled: status === 'authenticated' && Boolean(taskId),
  });
}

function useInvalidateFocusAndTasks() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['focus'] });
    void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['world'] });
    void queryClient.invalidateQueries({ queryKey: ['insights'] });
  };
}

export function useStartFocusMutation() {
  const invalidate = useInvalidateFocusAndTasks();
  return useMutation({
    mutationFn: (input: StartFocusSessionRequest) =>
      apiRequest<{ session: WorkSessionDto }>('/api/v1/focus-sessions/start', {
        method: 'POST',
        body: JSON.stringify({
          ...input,
          clientUuid: input.clientUuid ?? crypto.randomUUID(),
        }),
      }),
    onSuccess: invalidate,
  });
}

export function usePauseFocusMutation() {
  const invalidate = useInvalidateFocusAndTasks();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiRequest<{ session: WorkSessionDto }>(`/api/v1/focus-sessions/${id}/pause`, {
        method: 'POST',
        body: JSON.stringify({ version }),
      }),
    onSuccess: invalidate,
  });
}

export function useResumeFocusMutation() {
  const invalidate = useInvalidateFocusAndTasks();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiRequest<{ session: WorkSessionDto }>(`/api/v1/focus-sessions/${id}/resume`, {
        method: 'POST',
        body: JSON.stringify({ version }),
      }),
    onSuccess: invalidate,
  });
}

export function useAdvancePomodoroMutation() {
  const invalidate = useInvalidateFocusAndTasks();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiRequest<{ session: WorkSessionDto }>(`/api/v1/focus-sessions/${id}/advance`, {
        method: 'POST',
        body: JSON.stringify({ version }),
      }),
    onSuccess: invalidate,
  });
}

export function useFinishFocusMutation() {
  const invalidate = useInvalidateFocusAndTasks();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: FinishFocusSessionRequest }) =>
      apiRequest<{ session: WorkSessionDto }>(`/api/v1/focus-sessions/${id}/finish`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    onSuccess: invalidate,
  });
}

export function useCancelFocusMutation() {
  const invalidate = useInvalidateFocusAndTasks();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiRequest<{ session: WorkSessionDto }>(`/api/v1/focus-sessions/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ version }),
      }),
    onSuccess: invalidate,
  });
}

export function useLogManualEffortMutation() {
  const invalidate = useInvalidateFocusAndTasks();
  return useMutation({
    mutationFn: (input: LogManualEffortRequest) =>
      apiRequest<{ session: WorkSessionDto }>('/api/v1/focus-sessions/manual', {
        method: 'POST',
        body: JSON.stringify({
          ...input,
          clientUuid: input.clientUuid ?? crypto.randomUUID(),
        }),
      }),
    onSuccess: invalidate,
  });
}
