// src/features/auth/store/useAuthStore.ts
import { create } from 'zustand';
import {
  type AuthState,
  type AuthStore,
  type User,
  type RefreshResponseApi,
} from '../auth.types';
import { getAccessToken, setAccessToken, clearAccess } from '../AuthHelpers';
import { fetchMe, refreshAccessToken } from '../api/auth.api';
import { isNetworkError, reportIfServerUnreachable } from '@/utils/networkStatus';

const getInitialState = (): AuthState => {
  const token = getAccessToken();
  return {
    user: null,
    accessToken: token,
    isAuthenticated: !!token,
    isBootstrapping: true,
  };
};

interface AxiosErrorLike {
  response?: {
    status: number;
  };
  code?: string;
}

const isAxiosError = (err: unknown): err is AxiosErrorLike => {
  return typeof err === 'object' && err !== null && 'response' in err;
};

const getErrorStatus = (err: unknown): number | undefined => {
  if (isAxiosError(err)) {
    return err.response?.status;
  }
  return undefined;
};

let bootstrapInFlight: Promise<void> | null = null;

export const useAuthStore = create<AuthStore>((set, get) => ({
  ...getInitialState(),

  setCredentials: ({ user, accessToken: token }) => {
    setAccessToken(token);
    set(() => ({
      user,
      accessToken: token,
      isAuthenticated: true,
      isBootstrapping: false,
    }));
  },

  setZustandAccessToken: (token: string | null) => {
    if (token) {
      setAccessToken(token);
    } else {
      clearAccess();
    }
    set(() => ({
      accessToken: token,
      isAuthenticated: !!token,
    }));
  },

  logout: () => {
    clearAccess();
    set(() => ({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isBootstrapping: false,
    }));
  },

  finishBootstrap: () => {
    set((state) => ({ ...state, isBootstrapping: false }));
  },

  bootstrapAuthFlow: async () => {
    if (bootstrapInFlight) {
      return bootstrapInFlight;
    }

    const runBootstrap = async () => {
      const existingToken = get().accessToken;

      // No access token in memory -> try to get one via refresh cookie
      if (!existingToken) {
        const tryRefresh = async () => {
          let refreshRes: RefreshResponseApi;

          try {
            refreshRes = await refreshAccessToken();
          } catch (err) {
            if (isNetworkError(err)) {
              reportIfServerUnreachable(err);
              set(() => ({ isBootstrapping: false }));
              return;
            }
            const status = getErrorStatus(err);
            if (status === 401 || status === 403) {
              // No valid session, user needs to log in
              set(() => ({
                user: null,
                accessToken: null,
                isAuthenticated: false,
                isBootstrapping: false,
              }));
              return;
            }
            reportIfServerUnreachable(err);
            set(() => ({ isBootstrapping: false }));
            return;
          }

          if (!refreshRes.success || !refreshRes.data.accessToken) {
            set(() => ({
              user: null,
              accessToken: null,
              isAuthenticated: false,
              isBootstrapping: false,
            }));
            return;
          }

          const newToken = refreshRes.data.accessToken;
          setAccessToken(newToken);
          set(() => ({ accessToken: newToken, isAuthenticated: true }));

          try {
            const meRes2 = await fetchMe(newToken);
            set(() => ({
              user: meRes2.data as User,
              isAuthenticated: true,
              isBootstrapping: false,
            }));
          } catch (err) {
            if (isNetworkError(err)) {
              reportIfServerUnreachable(err);
              set(() => ({ isBootstrapping: false }));
              return;
            }
            // If /me fails after refresh, clear everything
            clearAccess();
            set(() => ({
              user: null,
              accessToken: null,
              isAuthenticated: false,
              isBootstrapping: false,
            }));
          }
        };

        await tryRefresh();
        return;
      }

      // Have access token in memory, try to use it
      const hardLogout = () => {
        clearAccess();
        set(() => ({
          user: null,
          accessToken: null,
          isAuthenticated: false,
          isBootstrapping: false,
        }));
      };

      const staleNetwork = (err: unknown) => {
        reportIfServerUnreachable(err);
        set((state) => ({ ...state, isBootstrapping: false }));
      };

      const tryRefreshAndRehydrate = async () => {
        let refreshRes: RefreshResponseApi;

        try {
          refreshRes = await refreshAccessToken();
        } catch (err) {
          if (isNetworkError(err)) {
            staleNetwork(err);
            return;
          }
          const status = getErrorStatus(err);
          if (status === 401 || status === 403) {
            hardLogout();
            return;
          }
          staleNetwork(err);
          return;
        }

        if (!refreshRes.success) {
          hardLogout();
          return;
        }

        const newToken = refreshRes.data.accessToken;
        setAccessToken(newToken);
        set(() => ({ accessToken: newToken, isAuthenticated: true }));

        try {
          const meRes2 = await fetchMe(newToken);
          set(() => ({
            user: meRes2.data as User,
            isAuthenticated: true,
            isBootstrapping: false,
          }));
        } catch (err) {
          if (isNetworkError(err)) {
            staleNetwork(err);
            return;
          }
          hardLogout();
        }
      };

      try {
        const meRes = await fetchMe(existingToken);
        set(() => ({
          user: meRes.data as User,
          isAuthenticated: true,
          isBootstrapping: false,
        }));
        return;
      } catch (err) {
        if (isNetworkError(err)) {
          staleNetwork(err);
          return;
        }

        const status = getErrorStatus(err);
        if (status === 401) {
          await tryRefreshAndRehydrate();
          return;
        }

        staleNetwork(err);
      }
    };

    bootstrapInFlight = runBootstrap().finally(() => {
      bootstrapInFlight = null;
    });

    return bootstrapInFlight;
  },
}));
