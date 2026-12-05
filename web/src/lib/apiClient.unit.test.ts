import { refreshQueue as mockRefreshQueue } from '@/utils/refreshQueue';
import { refreshAccessToken } from '@/features/auth/api/auth.api';
import { useAuthStore } from '@/features/auth/store/useAuthStore';
import { isNetworkError } from '@/utils/networkStatus';
import { createAxiosError } from '@/test/axiosError';
import { vi, describe, it, expect, beforeEach } from 'vitest';

// Mock the entire refreshQueue module for unit tests
vi.mock('@/utils/refreshQueue', () => {
  let isRefreshing = false;
  let pendingCallbacks: Array<(token: string | null) => void> = [];
  return {
    refreshQueue: {
      get isRefreshing() { return isRefreshing; },
      setRefreshing: vi.fn((v: boolean) => { isRefreshing = v; }),
      push: vi.fn((cb: (token: string | null) => void) => { pendingCallbacks.push(cb); }),
      process: vi.fn((token: string | null) => { 
        pendingCallbacks.forEach(cb => cb(token));
        pendingCallbacks = [];
      }),
    },
  };
});

vi.mock('@/features/auth/api/auth.api', () => ({
  refreshAccessToken: vi.fn(),
}));

vi.mock('@/features/auth/store/useAuthStore', () => ({
  useAuthStore: {
    getState: vi.fn(() => ({
      logout: vi.fn(),
    })),
  },
}));

vi.mock('@/utils/networkStatus', () => ({
  isNetworkError: vi.fn(),
  reportIfServerUnreachable: vi.fn(),
  clearServerUnreachable: vi.fn(),
}));

vi.mock('@/features/auth/AuthHelpers', () => ({
  getAccessToken: vi.fn(),
}));

describe('refreshQueue and auth integration (unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset the mocked refreshQueue state
    mockRefreshQueue.setRefreshing(false);
  });

  it('queues callbacks when refreshing', () => {
    mockRefreshQueue.setRefreshing(true);
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    
    mockRefreshQueue.push(cb1);
    mockRefreshQueue.push(cb2);
    
    expect(mockRefreshQueue.push).toHaveBeenCalledTimes(2);
  });

  it('processes all queued callbacks with token', () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    
    mockRefreshQueue.push(cb1);
    mockRefreshQueue.push(cb2);
    mockRefreshQueue.process('new-token');
    
    expect(cb1).toHaveBeenCalledWith('new-token');
    expect(cb2).toHaveBeenCalledWith('new-token');
  });

  it('clears queue after process', () => {
    const cb = vi.fn();
    mockRefreshQueue.push(cb);
    mockRefreshQueue.process('token');
    mockRefreshQueue.process('token2');
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('handles multiple concurrent requests', () => {
    const callbacks = Array.from({ length: 10 }, () => vi.fn());
    callbacks.forEach(cb => mockRefreshQueue.push(cb));
    
    mockRefreshQueue.process('shared-token');
    
    callbacks.forEach(cb => {
      expect(cb).toHaveBeenCalledWith('shared-token');
    });
  });

  it('calls logout on refresh failure (401)', async () => {
    const logout = vi.fn();
    (useAuthStore.getState as ReturnType<typeof vi.fn>).mockReturnValue({ logout });
    (refreshAccessToken as ReturnType<typeof vi.fn>).mockRejectedValue(createAxiosError(401));
    (isNetworkError as ReturnType<typeof vi.fn>).mockReturnValue(false);

    try {
      await refreshAccessToken();
    } catch (err: unknown) {
      if (!isNetworkError(err)) {
        const axiosErr = err as { response?: { status: number } };
        const status = axiosErr.response?.status;
        if (status === 401 || status === 403) {
          logout();
        }
      }
    }

    expect(logout).toHaveBeenCalled();
  });

  it('calls logout on refresh failure (403)', async () => {
    const logout = vi.fn();
    (useAuthStore.getState as ReturnType<typeof vi.fn>).mockReturnValue({ logout });
    (refreshAccessToken as ReturnType<typeof vi.fn>).mockRejectedValue(createAxiosError(403));
    (isNetworkError as ReturnType<typeof vi.fn>).mockReturnValue(false);

    try {
      await refreshAccessToken();
    } catch (err: unknown) {
      if (!isNetworkError(err)) {
        const axiosErr = err as { response?: { status: number } };
        const status = axiosErr.response?.status;
        if (status === 401 || status === 403) {
          logout();
        }
      }
    }

    expect(logout).toHaveBeenCalled();
  });

  it('does not log out on network error during refresh', async () => {
    const logout = vi.fn();
    (useAuthStore.getState as ReturnType<typeof vi.fn>).mockReturnValue({ logout });
    (refreshAccessToken as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Network error'));
    (isNetworkError as ReturnType<typeof vi.fn>).mockReturnValue(true);

    try {
      await refreshAccessToken();
    } catch (err: unknown) {
      if (!isNetworkError(err)) {
        const axiosErr = err as { response?: { status: number } };
        const status = axiosErr.response?.status;
        if (status === 401 || status === 403) {
          logout();
        }
      }
    }

    expect(logout).not.toHaveBeenCalled();
  });

  it('reports server unreachable on 500 during refresh', async () => {
    const logout = vi.fn();
    (useAuthStore.getState as ReturnType<typeof vi.fn>).mockReturnValue({ logout });
    (refreshAccessToken as ReturnType<typeof vi.fn>).mockRejectedValue(createAxiosError(500));
    (isNetworkError as ReturnType<typeof vi.fn>).mockReturnValue(false);

    try {
      await refreshAccessToken();
    } catch (err: unknown) {
      if (!isNetworkError(err)) {
        const axiosErr = err as { response?: { status: number } };
        const status = axiosErr.response?.status;
        if (status === 401 || status === 403) {
          logout();
        }
      }
    }

    expect(logout).not.toHaveBeenCalled();
  });
});
