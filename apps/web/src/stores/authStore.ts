import { create } from 'zustand';
import type { UserProfileDto } from '@sowen/contracts';

export type AuthStatus = 'bootstrapping' | 'authenticated' | 'unauthenticated';

interface AuthState {
  status: AuthStatus;
  user: UserProfileDto | null;
  accessToken: string | null;
  setSession: (user: UserProfileDto, accessToken: string) => void;
  setUser: (user: UserProfileDto) => void;
  clearSession: () => void;
  setStatus: (status: AuthStatus) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  status: 'bootstrapping',
  user: null,
  accessToken: null,
  setSession: (user, accessToken) =>
    set({
      status: 'authenticated',
      user,
      accessToken,
    }),
  setUser: (user) =>
    set((state) => ({
      ...state,
      user,
    })),
  clearSession: () =>
    set({
      status: 'unauthenticated',
      user: null,
      accessToken: null,
    }),
  setStatus: (status) => set({ status }),
}));
