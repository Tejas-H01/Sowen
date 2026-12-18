import { useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  AuthSessionData,
  ChangePasswordRequest,
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
  UserProfileDto,
} from '@sowen/contracts';
import { apiRequest } from '../lib/apiClient';
import { useAuthStore } from '../stores/authStore';

export function useLoginMutation() {
  const setSession = useAuthStore((s) => s.setSession);

  return useMutation({
    mutationFn: (input: LoginRequest) =>
      apiRequest<AuthSessionData>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      setSession(data.user, data.accessToken);
    },
  });
}

export function useRegisterMutation() {
  const setSession = useAuthStore((s) => s.setSession);

  return useMutation({
    mutationFn: (input: RegisterRequest) =>
      apiRequest<AuthSessionData>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      setSession(data.user, data.accessToken);
    },
  });
}

export function useLogoutMutation() {
  const clearSession = useAuthStore((s) => s.clearSession);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      try {
        await apiRequest<{ loggedOut: boolean }>('/api/v1/auth/logout', {
          method: 'POST',
        });
      } finally {
        clearSession();
        queryClient.clear();
      }
    },
  });
}

export function useLogoutAllMutation() {
  const clearSession = useAuthStore((s) => s.clearSession);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const result = await apiRequest<{ revokedCount: number }>('/api/v1/auth/logout-all', {
        method: 'POST',
      });
      clearSession();
      queryClient.clear();
      return result;
    },
  });
}

export function useUpdateProfileMutation() {
  const setUser = useAuthStore((s) => s.setUser);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateProfileRequest) =>
      apiRequest<{ user: UserProfileDto }>('/api/v1/users/me', {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      setUser(data.user);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useChangePasswordMutation() {
  const clearSession = useAuthStore((s) => s.clearSession);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: ChangePasswordRequest) =>
      apiRequest<{ passwordChanged: boolean; revokedSessions: number }>(
        '/api/v1/users/me/password',
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      ),
    onSuccess: () => {
      clearSession();
      queryClient.clear();
    },
  });
}
