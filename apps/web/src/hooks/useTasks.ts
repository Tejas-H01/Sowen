import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AcceptTaskEstimationRequest,
  AddTaskPrerequisiteRequest,
  CreateTaskRequest,
  DashboardData,
  DependencyGraphData,
  ReviseRemainingEffortRequest,
  TaskDependenciesDetailDto,
  TaskDto,
  TaskListData,
  TaskListQuery,
  UpdateTaskRequest,
  UserEstimationProfileDto,
} from '@sowen/contracts';
import { ApiClientError, apiRequest } from '../lib/apiClient';
import {
  cacheServerTasks,
  enqueueOfflineCreateTask,
  enqueueOfflineDeleteTask,
  enqueueOfflineTaskStatusTransition,
  enqueueOfflineUpdateTask,
  queryOfflineDashboard,
  queryOfflineTasks,
} from '../lib/offlineDb';
import { useAuthStore } from '../stores/authStore';
import { useOfflineStore } from '../stores/offlineStore';
import { refreshOfflineCounts } from './useOfflineSync';

function isOfflineOrNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  return !(error instanceof ApiClientError);
}

function buildTaskQueryString(query: Partial<TaskListQuery>): string {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.priority) params.set('priority', query.priority);
  if (query.category) params.set('category', query.category);
  if (query.deadlineCondition) params.set('deadlineCondition', query.deadlineCondition);
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.sortOrder) params.set('sortOrder', query.sortOrder);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useDashboardQuery() {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => {
      if (!user) {
        throw new Error('Authentication required');
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        useOfflineStore.getState().setSyncStatus('offline');
        return queryOfflineDashboard(user.id, user.timezone);
      }
      try {
        const data = await apiRequest<DashboardData>('/api/v1/tasks/dashboard');
        await cacheServerTasks(user.id, [
          ...data.dueTodayTasks,
          ...data.overdueTasks,
          ...data.upcomingTasks,
          ...data.completedTasks,
        ]);
        return data;
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          useOfflineStore.getState().setSyncStatus('offline');
          return queryOfflineDashboard(user.id, user.timezone);
        }
        throw err;
      }
    },
    enabled: status === 'authenticated' && Boolean(user),
  });
}

export function useTasksListQuery(query: Partial<TaskListQuery>) {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  return useQuery({
    queryKey: ['tasks', query],
    queryFn: async () => {
      if (!user) {
        throw new Error('Authentication required');
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        useOfflineStore.getState().setSyncStatus('offline');
        return queryOfflineTasks(user.id, user.timezone, query);
      }
      try {
        const data = await apiRequest<TaskListData>(`/api/v1/tasks${buildTaskQueryString(query)}`);
        await cacheServerTasks(user.id, data.items);
        return data;
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          useOfflineStore.getState().setSyncStatus('offline');
          return queryOfflineTasks(user.id, user.timezone, query);
        }
        throw err;
      }
    },
    enabled: status === 'authenticated' && Boolean(user),
  });
}

function useInvalidateTaskQueries() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['world'] });
    void queryClient.invalidateQueries({ queryKey: ['insights'] });
  };
}

export function useCreateTaskMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: async (input: CreateTaskRequest) => {
      const user = useAuthStore.getState().user;
      const clientUuid = input.clientUuid ?? crypto.randomUUID();
      const payload = { ...input, clientUuid };
      if (user && typeof navigator !== 'undefined' && !navigator.onLine) {
        const task = await enqueueOfflineCreateTask(user.id, user.timezone, payload);
        await refreshOfflineCounts(user.id);
        useOfflineStore.getState().setSyncStatus('offline');
        return { task };
      }
      try {
        const result = await apiRequest<{ task: TaskDto }>('/api/v1/tasks', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (user) {
          await cacheServerTasks(user.id, [result.task]);
        }
        return result;
      } catch (err) {
        if (user && isOfflineOrNetworkError(err)) {
          const task = await enqueueOfflineCreateTask(user.id, user.timezone, payload);
          await refreshOfflineCounts(user.id);
          useOfflineStore.getState().setSyncStatus('offline');
          return { task };
        }
        throw err;
      }
    },
    onSuccess: invalidate,
  });
}

export function useUpdateTaskMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdateTaskRequest }) => {
      const user = useAuthStore.getState().user;
      if (user && typeof navigator !== 'undefined' && !navigator.onLine) {
        const task = await enqueueOfflineUpdateTask(user.id, user.timezone, id, data);
        await refreshOfflineCounts(user.id);
        useOfflineStore.getState().setSyncStatus('offline');
        return { task };
      }
      try {
        const result = await apiRequest<{ task: TaskDto }>(`/api/v1/tasks/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
        if (user) {
          await cacheServerTasks(user.id, [result.task]);
        }
        return result;
      } catch (err) {
        if (user && isOfflineOrNetworkError(err)) {
          const task = await enqueueOfflineUpdateTask(user.id, user.timezone, id, data);
          await refreshOfflineCounts(user.id);
          useOfflineStore.getState().setSyncStatus('offline');
          return { task };
        }
        throw err;
      }
    },
    onSuccess: invalidate,
  });
}

export function useCompleteTaskMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: async ({ id, version }: { id: string; version: number }) => {
      const user = useAuthStore.getState().user;
      if (user && typeof navigator !== 'undefined' && !navigator.onLine) {
        const task = await enqueueOfflineTaskStatusTransition(
          user.id,
          user.timezone,
          id,
          'complete',
          version,
        );
        await refreshOfflineCounts(user.id);
        useOfflineStore.getState().setSyncStatus('offline');
        return { task };
      }
      try {
        const result = await apiRequest<{ task: TaskDto }>(`/api/v1/tasks/${id}/complete`, {
          method: 'POST',
          body: JSON.stringify({ version }),
        });
        if (user) {
          await cacheServerTasks(user.id, [result.task]);
        }
        return result;
      } catch (err) {
        if (user && isOfflineOrNetworkError(err)) {
          const task = await enqueueOfflineTaskStatusTransition(
            user.id,
            user.timezone,
            id,
            'complete',
            version,
          );
          await refreshOfflineCounts(user.id);
          useOfflineStore.getState().setSyncStatus('offline');
          return { task };
        }
        throw err;
      }
    },
    onSuccess: invalidate,
  });
}

export function useReopenTaskMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: async ({ id, version }: { id: string; version: number }) => {
      const user = useAuthStore.getState().user;
      if (user && typeof navigator !== 'undefined' && !navigator.onLine) {
        const task = await enqueueOfflineTaskStatusTransition(
          user.id,
          user.timezone,
          id,
          'reopen',
          version,
        );
        await refreshOfflineCounts(user.id);
        useOfflineStore.getState().setSyncStatus('offline');
        return { task };
      }
      try {
        const result = await apiRequest<{ task: TaskDto }>(`/api/v1/tasks/${id}/reopen`, {
          method: 'POST',
          body: JSON.stringify({ version }),
        });
        if (user) {
          await cacheServerTasks(user.id, [result.task]);
        }
        return result;
      } catch (err) {
        if (user && isOfflineOrNetworkError(err)) {
          const task = await enqueueOfflineTaskStatusTransition(
            user.id,
            user.timezone,
            id,
            'reopen',
            version,
          );
          await refreshOfflineCounts(user.id);
          useOfflineStore.getState().setSyncStatus('offline');
          return { task };
        }
        throw err;
      }
    },
    onSuccess: invalidate,
  });
}

export function useDeleteTaskMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: async ({ id, version }: { id: string; version: number }) => {
      const user = useAuthStore.getState().user;
      if (user && typeof navigator !== 'undefined' && !navigator.onLine) {
        const res = await enqueueOfflineDeleteTask(user.id, id, version);
        await refreshOfflineCounts(user.id);
        useOfflineStore.getState().setSyncStatus('offline');
        return res;
      }
      try {
        const result = await apiRequest<{ deletedId: string }>(`/api/v1/tasks/${id}`, {
          method: 'DELETE',
          body: JSON.stringify({ version }),
        });
        return result;
      } catch (err) {
        if (user && isOfflineOrNetworkError(err)) {
          const res = await enqueueOfflineDeleteTask(user.id, id, version);
          await refreshOfflineCounts(user.id);
          useOfflineStore.getState().setSyncStatus('offline');
          return res;
        }
        throw err;
      }
    },
    onSuccess: invalidate,
  });
}

export function useEstimationProfileQuery() {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['tasks', 'estimation-profile'],
    queryFn: () => apiRequest<UserEstimationProfileDto>('/api/v1/tasks/estimation-profile'),
    enabled: status === 'authenticated',
  });
}

export function useAcceptEstimationMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: AcceptTaskEstimationRequest }) =>
      apiRequest<{ task: TaskDto }>(`/api/v1/tasks/${id}/estimation/accept`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    onSuccess: invalidate,
  });
}

export function useDismissEstimationMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiRequest<{ task: TaskDto }>(`/api/v1/tasks/${id}/estimation/dismiss`, {
        method: 'POST',
        body: JSON.stringify({ version }),
      }),
    onSuccess: invalidate,
  });
}

export function useReviseRemainingEffortMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: ReviseRemainingEffortRequest }) =>
      apiRequest<{ task: TaskDto }>(`/api/v1/tasks/${id}/remaining-effort`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    onSuccess: invalidate,
  });
}

export function useTaskDependenciesQuery(taskId: string | null) {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['tasks', 'dependencies', taskId],
    queryFn: () => apiRequest<TaskDependenciesDetailDto>(`/api/v1/tasks/${taskId}/dependencies`),
    enabled: status === 'authenticated' && Boolean(taskId),
  });
}

export function useDependencyGraphQuery() {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['tasks', 'dependency-graph'],
    queryFn: () => apiRequest<DependencyGraphData>('/api/v1/tasks/dependency-graph'),
    enabled: status === 'authenticated',
  });
}

export function useAddPrerequisiteMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: ({ taskId, data }: { taskId: string; data: AddTaskPrerequisiteRequest }) =>
      apiRequest<TaskDependenciesDetailDto>(`/api/v1/tasks/${taskId}/dependencies`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    onSuccess: invalidate,
  });
}

export function useRemovePrerequisiteMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: ({ taskId, prerequisiteTaskId }: { taskId: string; prerequisiteTaskId: string }) =>
      apiRequest<TaskDependenciesDetailDto>(
        `/api/v1/tasks/${taskId}/dependencies/${prerequisiteTaskId}`,
        { method: 'DELETE' },
      ),
    onSuccess: invalidate,
  });
}
