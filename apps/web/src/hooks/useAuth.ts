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
import { clearOfflineDbForUser } from '../lib/offlineDb';
import { useAuthStore } from '../stores/authStore';
import { useOfflineStore } from '../stores/offlineStore';

async function cleanupClientUserCaches(userId: string | undefined): Promise<void> {
  if (userId) {
    try {
      await clearOfflineDbForUser(userId);
    } catch {
      // Ignore IndexedDB cleanup errors in unsupported environments
    }
  }
  useOfflineStore.getState().reset();
}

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
      const userId = useAuthStore.getState().user?.id;
      try {
        await apiRequest<{ loggedOut: boolean }>('/api/v1/auth/logout', {
          method: 'POST',
        });
      } finally {
        clearSession();
        queryClient.clear();
        await cleanupClientUserCaches(userId);
      }
    },
  });
}

export function useLogoutAllMutation() {
  const clearSession = useAuthStore((s) => s.clearSession);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const userId = useAuthStore.getState().user?.id;
      const result = await apiRequest<{ revokedCount: number }>('/api/v1/auth/logout-all', {
        method: 'POST',
      });
      clearSession();
      queryClient.clear();
      await cleanupClientUserCaches(userId);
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
      const userId = useAuthStore.getState().user?.id;
      clearSession();
      queryClient.clear();
      void cleanupClientUserCaches(userId);
    },
  });
}
