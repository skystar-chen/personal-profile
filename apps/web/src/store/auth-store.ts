import { create } from 'zustand';

import type { OwnerAccountView } from '@personal-profile/shared';

import { aiApi } from '@/api/ai-client';

export type AuthStatus = 'checking' | 'guest' | 'owner';

interface AuthState {
  status: AuthStatus;
  account: OwnerAccountView | null;
  setChecking: () => void;
  setGuest: () => void;
  setOwner: (account: OwnerAccountView) => void;
  check: () => Promise<void>;
}

/** 登录态：页面挂载时调用 /api/auth/me，失败按游客处理 */
export const useAuthStore = create<AuthState>((set) => ({
  status: 'checking',
  account: null,
  setChecking: () => set({ status: 'checking', account: null }),
  setGuest: () => set({ status: 'guest', account: null }),
  setOwner: (account) => set({ status: 'owner', account }),
  check: async () => {
    try {
      const result = await aiApi.me();
      if (result.authenticated && result.account) {
        set({ status: 'owner', account: result.account });
      } else {
        set({ status: 'guest', account: null });
      }
    } catch {
      set({ status: 'guest', account: null });
    }
  },
}));
