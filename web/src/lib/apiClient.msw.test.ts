import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';
import * as AuthHelpers from '@/features/auth/AuthHelpers';
import { useAuthStore } from '@/features/auth/store/useAuthStore';
import { useErrorStore } from '@/features/error/useErrorStore';
import { refreshQueue } from '@/utils/refreshQueue';

const server = setupServer();

describe('apiClient interceptors & refreshQueue integration (MSW)', () => {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: 'error' });
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    AuthHelpers.clearAccess();
    refreshQueue.setRefreshing(false);
    refreshQueue.process(null);
    useAuthStore.setState({
      user: { id: 1, email: 'user@example.com', name: 'Test' },
      accessToken: null,
      isAuthenticated: true,
      isBootstrapping: false,
    });
    useErrorStore.setState({ globalErrorType: 'none', message: null });
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('attaches the in-memory Bearer token to outgoing requests', async () => {
    AuthHelpers.setAccessToken('initial-token');
    let seenAuthHeader: string | null = null;

    server.use(
      http.get('*/protected', ({ request }) => {
        seenAuthHeader = request.headers.get('authorization');
        return HttpResponse.json({ ok: true });
      }),
    );

    const res = await apiClient.get<{ ok: boolean }>('/protected');
    expect(res.data).toEqual({ ok: true });
    expect(seenAuthHeader).toBe('Bearer initial-token');
  });

  it('triggers exactly ONE refresh on concurrent 401s, persists the new token, and retries queued requests', async () => {
    AuthHelpers.setAccessToken('expired-token');
    let refreshCount = 0;
    const seenAuthHeaders: string[] = [];

    server.use(
      http.get('*/items/:id', ({ request, params }) => {
        const auth = request.headers.get('authorization') ?? '';
        seenAuthHeaders.push(auth);
        if (auth === 'Bearer fresh-token') {
          return HttpResponse.json({ id: params.id });
        }
        return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
      }),
      http.post('*/auth/refresh', async () => {
        refreshCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return HttpResponse.json({
          success: true,
          message: 'refreshed',
          data: { accessToken: 'fresh-token' },
        });
      }),
    );

    const results = await Promise.all([
      apiClient.get<{ id: string }>('/items/1'),
      apiClient.get<{ id: string }>('/items/2'),
      apiClient.get<{ id: string }>('/items/3'),
    ]);

    expect(refreshCount).toBe(1);
    expect(results.map((r) => r.data)).toEqual([{ id: '1' }, { id: '2' }, { id: '3' }]);
    expect(AuthHelpers.getAccessToken()).toBe('fresh-token');
    expect(useAuthStore.getState().accessToken).toBe('fresh-token');
    expect(seenAuthHeaders.filter((h) => h === 'Bearer fresh-token')).toHaveLength(3);
  });

  it('logs out the user and rejects all queued requests when refresh returns 401', async () => {
    AuthHelpers.setAccessToken('expired-token');
    useAuthStore.setState({
      user: { id: 1, email: 'user@example.com', name: 'Test' },
      accessToken: 'expired-token',
      isAuthenticated: true,
      isBootstrapping: false,
    });

    let refreshCount = 0;

    server.use(
      http.get('*/items/:id', () => {
        return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
      }),
      http.post('*/auth/refresh', async () => {
        refreshCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return HttpResponse.json({ message: 'Invalid session' }, { status: 401 });
      }),
    );

    const settled = await Promise.allSettled([
      apiClient.get('/items/1'),
      apiClient.get('/items/2'),
      apiClient.get('/items/3'),
    ]);

    expect(refreshCount).toBe(1);
    expect(settled.every((r) => r.status === 'rejected')).toBe(true);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(AuthHelpers.getAccessToken()).toBeNull();
  });

  it('marks server unreachable without logging out when refresh hits a network error', async () => {
    AuthHelpers.setAccessToken('expired-token');
    useAuthStore.setState({
      user: { id: 1, email: 'user@example.com', name: 'Test' },
      accessToken: 'expired-token',
      isAuthenticated: true,
      isBootstrapping: false,
    });

    server.use(
      http.get('*/items/1', () => {
        return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
      }),
      http.post('*/auth/refresh', () => {
        return HttpResponse.error();
      }),
    );

    await expect(apiClient.get('/items/1')).rejects.toThrow();

    expect(useErrorStore.getState().globalErrorType).toBe('server-unreachable');
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it('does not loop when /auth/refresh itself returns 401', async () => {
    let refreshCount = 0;

    server.use(
      http.post('*/auth/refresh', () => {
        refreshCount += 1;
        return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
      }),
    );

    await expect(apiClient.post('/auth/refresh')).rejects.toThrow();
    expect(refreshCount).toBe(1);
  });
});
