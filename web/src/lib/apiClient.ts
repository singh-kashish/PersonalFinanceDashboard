// Token-attaching client + a single-flight token refresh mechanism with a retry queue for failed 401s
import axios, {
  AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';
import { getAccessToken } from '@/features/auth/AuthHelpers';
import { refreshQueue } from '@/utils/refreshQueue';
import { refreshAccessToken } from '@/features/auth/api/auth.api';
import type { RefreshResponseApi } from '@/features/auth/auth.types';
import { isNetworkError, reportIfServerUnreachable, clearServerUnreachable } from '@/utils/networkStatus';
import { useAuthStore } from '@/features/auth/store/useAuthStore';

interface RetriableRequestConfig extends AxiosRequestConfig {
  _retry?: boolean;
}

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '/',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken();
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

interface AxiosErrorLike extends Error {
  response?: {
    status: number;
  };
  config?: RetriableRequestConfig;
}

const isAxiosErrorLike = (err: unknown): err is AxiosErrorLike => {
  return err instanceof AxiosError;
};

const getErrorStatus = (err: unknown): number | undefined => {
  if (isAxiosErrorLike(err)) {
    return err.response?.status;
  }
  return undefined;
};

apiClient.interceptors.response.use(
  (response) => {
    clearServerUnreachable();
    return response;
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as RetriableRequestConfig | undefined;

    if (isNetworkError(error)) {
      reportIfServerUnreachable(error);
      return Promise.reject(error);
    }

    const status = error.response?.status;
    const url = originalRequest?.url ?? '';
    const isRefreshCall = url.includes('/auth/refresh');

    if (!originalRequest || status !== 401 || originalRequest._retry || isRefreshCall) {
      return Promise.reject(error);
    }

    if (refreshQueue.isRefreshing) {
      return new Promise((resolve, reject) => {
        refreshQueue.push((newToken) => {
          if (!newToken) {
            reject(error);
            return;
          }
          originalRequest._retry = true;
          originalRequest.headers = originalRequest.headers ?? {};
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          resolve(apiClient(originalRequest));
        });
      });
    }

    originalRequest._retry = true;
    refreshQueue.setRefreshing(true);

    try {
      const refreshRes: RefreshResponseApi = await refreshAccessToken();
      const newAccessToken = refreshRes.data.accessToken;

      useAuthStore.getState().setZustandAccessToken(newAccessToken);
      refreshQueue.process(newAccessToken);

      originalRequest.headers = originalRequest.headers ?? {};
      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;

      return apiClient(originalRequest);
    } catch (refreshError) {
      refreshQueue.process(null);

      if (isNetworkError(refreshError)) {
        reportIfServerUnreachable(refreshError);
      } else if (getErrorStatus(refreshError) === 401 || getErrorStatus(refreshError) === 403) {
        const { logout } = useAuthStore.getState();
        logout();
      } else {
        reportIfServerUnreachable(refreshError);
        return Promise.reject(refreshError);
      }

      return Promise.reject(refreshError);
    } finally {
      refreshQueue.setRefreshing(false);
    }
  },
);
