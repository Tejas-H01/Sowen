import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateTaskRequest,
  DashboardData,
  TaskDto,
  TaskListData,
  TaskListQuery,
  UpdateTaskRequest,
} from '@sowen/contracts';
import { apiRequest } from '../lib/apiClient';
import { useAuthStore } from '../stores/authStore';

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
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiRequest<DashboardData>('/api/v1/tasks/dashboard'),
    enabled: status === 'authenticated',
  });
}

export function useTasksListQuery(query: Partial<TaskListQuery>) {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['tasks', query],
    queryFn: () => apiRequest<TaskListData>(`/api/v1/tasks${buildTaskQueryString(query)}`),
    enabled: status === 'authenticated',
  });
}

function useInvalidateTaskQueries() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };
}

export function useCreateTaskMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: (input: CreateTaskRequest) =>
      apiRequest<{ task: TaskDto }>('/api/v1/tasks', {
        method: 'POST',
        body: JSON.stringify({
          ...input,
          clientUuid: input.clientUuid ?? crypto.randomUUID(),
        }),
      }),
    onSuccess: invalidate,
  });
}

export function useUpdateTaskMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateTaskRequest }) =>
      apiRequest<{ task: TaskDto }>(`/api/v1/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    onSuccess: invalidate,
  });
}

export function useCompleteTaskMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiRequest<{ task: TaskDto }>(`/api/v1/tasks/${id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ version }),
      }),
    onSuccess: invalidate,
  });
}

export function useReopenTaskMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiRequest<{ task: TaskDto }>(`/api/v1/tasks/${id}/reopen`, {
        method: 'POST',
        body: JSON.stringify({ version }),
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteTaskMutation() {
  const invalidate = useInvalidateTaskQueries();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiRequest<{ deletedId: string }>(`/api/v1/tasks/${id}`, {
        method: 'DELETE',
        body: JSON.stringify({ version }),
      }),
    onSuccess: invalidate,
  });
}
