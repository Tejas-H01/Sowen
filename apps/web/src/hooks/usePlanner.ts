import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ApplyRecoveryActionRequest,
  AvailabilityExceptionDto,
  AvailabilityPolicyDto,
  BatchCreatePlannedBlocksRequest,
  CreateAvailabilityExceptionRequest,
  CreatePlannedBlockRequest,
  OverdueRecoveryReportDto,
  PlannedBlockDto,
  SuggestedScheduleData,
  TaskRecommendationDto,
  UpdateAvailabilityPolicyRequest,
  WorkloadFeasibilityReportDto,
} from '@sowen/contracts';
import { apiRequest } from '../lib/apiClient';
import { useAuthStore } from '../stores/authStore';

export function useAvailabilityPolicyQuery() {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['availability', 'policy'],
    queryFn: () => apiRequest<{ policy: AvailabilityPolicyDto }>('/api/v1/availability/policy'),
    enabled: status === 'authenticated',
  });
}

export function useAvailabilityExceptionsQuery() {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['availability', 'exceptions'],
    queryFn: () =>
      apiRequest<{ exceptions: AvailabilityExceptionDto[] }>('/api/v1/availability/exceptions'),
    enabled: status === 'authenticated',
  });
}

export function useFeasibilityQuery(horizonDays: number = 14) {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['availability', 'feasibility', horizonDays],
    queryFn: () =>
      apiRequest<WorkloadFeasibilityReportDto>(
        `/api/v1/availability/feasibility?horizonDays=${horizonDays}`,
      ),
    enabled: status === 'authenticated',
  });
}

function useInvalidatePlanner() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['availability'] });
    void queryClient.invalidateQueries({ queryKey: ['planner'] });
  };
}

export function useUpdateAvailabilityPolicyMutation() {
  const invalidate = useInvalidatePlanner();
  return useMutation({
    mutationFn: (input: UpdateAvailabilityPolicyRequest) =>
      apiRequest<{ policy: AvailabilityPolicyDto }>('/api/v1/availability/policy', {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
    onSuccess: invalidate,
  });
}

export function useCreateAvailabilityExceptionMutation() {
  const invalidate = useInvalidatePlanner();
  return useMutation({
    mutationFn: (input: CreateAvailabilityExceptionRequest) =>
      apiRequest<{ exception: AvailabilityExceptionDto }>('/api/v1/availability/exceptions', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteAvailabilityExceptionMutation() {
  const invalidate = useInvalidatePlanner();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ deletedId: string }>(`/api/v1/availability/exceptions/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: invalidate,
  });
}

export function useRecommendationsQuery() {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['planner', 'recommendations'],
    queryFn: () =>
      apiRequest<{ recommendations: TaskRecommendationDto[] }>('/api/v1/planner/recommendations'),
    enabled: status === 'authenticated',
  });
}

export function useSuggestedScheduleQuery(horizonDays: number = 7) {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['planner', 'schedule-suggest', horizonDays],
    queryFn: () =>
      apiRequest<SuggestedScheduleData>(
        `/api/v1/planner/schedule/suggest?horizonDays=${horizonDays}`,
      ),
    enabled: status === 'authenticated',
  });
}

export function useApprovedBlocksQuery() {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['planner', 'blocks'],
    queryFn: () => apiRequest<{ blocks: PlannedBlockDto[] }>('/api/v1/planner/blocks'),
    enabled: status === 'authenticated',
  });
}

export function useApproveBlockMutation() {
  const invalidate = useInvalidatePlanner();
  return useMutation({
    mutationFn: (input: CreatePlannedBlockRequest) =>
      apiRequest<{ block: PlannedBlockDto }>('/api/v1/planner/blocks', {
        method: 'POST',
        body: JSON.stringify({
          ...input,
          clientUuid: input.clientUuid ?? crypto.randomUUID(),
        }),
      }),
    onSuccess: invalidate,
  });
}

export function useApproveScheduleBatchMutation() {
  const invalidate = useInvalidatePlanner();
  return useMutation({
    mutationFn: (input: BatchCreatePlannedBlocksRequest) =>
      apiRequest<{ blocks: PlannedBlockDto[] }>('/api/v1/planner/blocks/batch', {
        method: 'POST',
        body: JSON.stringify({
          blocks: input.blocks.map((b) => ({
            ...b,
            clientUuid: b.clientUuid ?? crypto.randomUUID(),
          })),
        }),
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteApprovedBlockMutation() {
  const invalidate = useInvalidatePlanner();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ deletedId: string }>(`/api/v1/planner/blocks/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: invalidate,
  });
}

export function useOverdueRecoveryQuery() {
  const status = useAuthStore((s) => s.status);
  return useQuery({
    queryKey: ['planner', 'recovery'],
    queryFn: () => apiRequest<OverdueRecoveryReportDto>('/api/v1/planner/recovery'),
    enabled: status === 'authenticated',
  });
}

export function useApplyRecoveryActionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ApplyRecoveryActionRequest) =>
      apiRequest<{ appliedAction: string }>('/api/v1/planner/recovery/apply', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['planner'] });
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
