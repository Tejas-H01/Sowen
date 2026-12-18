import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AvailabilityExceptionDto,
  AvailabilityPolicyDto,
  CreateAvailabilityExceptionRequest,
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
