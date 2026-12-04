import { act, renderHook } from '@testing-library/react';
import { useAuthStore } from './useAuthStore';
import { getAccessToken, setAccessToken, clearAccess } from '../AuthHelpers';
import { fetchMe, refreshAccessToken } from '../api/auth.api';
import { isNetworkError } from '@/utils/networkStatus';
import { createAxiosError } from '@/test/axiosError';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

// Mock dependencies
vi.mock('../AuthHelpers', () => ({
  getAccessToken: vi.fn(),
  setAccessToken: vi.fn(),
  clearAccess: vi.fn(),
}));

vi.mock('../api/auth.api', () => ({
  fetchMe: vi.fn(),
  refreshAccessToken: vi.fn(),
}));

vi.mock('@/utils/networkStatus', () => ({
  isNetworkError: vi.fn(),
  reportIfServerUnreachable: vi.fn(),
  clearServerUnreachable: vi.fn(),
}));

const mockSuccessResponse = (data: unknown) => ({ success: true, data });

describe('useAuthStore bootstrapAuthFlow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isBootstrapping: true,
    });
  });

  afterEach(() => {
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isBootstrapping: true,
    });
  });

  it('sets logged out state when no token exists and refresh fails', async () => {
    (getAccessToken as ReturnType<typeof vi.fn>).mockReturnValue(null);
    (refreshAccessToken as ReturnType<typeof vi.fn>).mockRejectedValue(createAxiosError(401));
    (isNetworkError as ReturnType<typeof vi.fn>).mockReturnValue(false);

    const { result } = renderHook(() => useAuthStore());
    
    await act(async () => {
      await result.current.bootstrapAuthFlow();
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.isBootstrapping).toBe(false);
    expect(result.current.user).toBeNull();
    expect(result.current.accessToken).toBeNull();
  });

  it('hydrates user when refresh succeeds with no existing token', async () => {
    const mockUser = { id: 1, email: 'test@test.com', name: 'Test User' };
    const newToken = 'refreshed-token';

    (getAccessToken as ReturnType<typeof vi.fn>).mockReturnValue(null);
    (refreshAccessToken as ReturnType<typeof vi.fn>).mockResolvedValue(mockSuccessResponse({ accessToken: newToken }));
    (fetchMe as ReturnType<typeof vi.fn>).mockResolvedValue(mockSuccessResponse(mockUser));
    (isNetworkError as ReturnType<typeof vi.fn>).mockReturnValue(false);

    const { result } = renderHook(() => useAuthStore());

    await act(async () => {
      await result.current.bootstrapAuthFlow();
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user).toEqual(mockUser);
    expect(result.current.accessToken).toBe(newToken);
    expect(result.current.isBootstrapping).toBe(false);
    expect(setAccessToken).toHaveBeenCalledWith(newToken);
  });

  it('hydrates user when token is valid', async () => {
    const mockUser = { id: 1, email: 'test@test.com', name: 'Test User' };
    const mockToken = 'valid-token';

    // Set the token in the Zustand store (not just mock getAccessToken)
    useAuthStore.setState({ accessToken: mockToken, isAuthenticated: true });
    
    (fetchMe as ReturnType<typeof vi.fn>).mockResolvedValue(mockSuccessResponse(mockUser));

    const { result } = renderHook(() => useAuthStore());

    await act(async () => {
      await result.current.bootstrapAuthFlow();
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user).toEqual(mockUser);
    expect(result.current.accessToken).toBe(mockToken);
    expect(result.current.isBootstrapping).toBe(false);
    expect(fetchMe).toHaveBeenCalledWith(mockToken);
  });

  it('tries refresh when access token is rejected (401) and succeeds', async () => {
    const mockToken = 'expired-token';
    const newToken = 'new-refreshed-token';
    const mockUser = { id: 1, email: 'test@test.com', name: 'Test User' };

    useAuthStore.setState({ accessToken: mockToken, isAuthenticated: true });
    
    (fetchMe as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(createAxiosError(401))
      .mockResolvedValueOnce(mockSuccessResponse(mockUser));
    (refreshAccessToken as ReturnType<typeof vi.fn>).mockResolvedValue(
      mockSuccessResponse({ accessToken: newToken })
    );
    (isNetworkError as ReturnType<typeof vi.fn>).mockReturnValue(false);

    const { result } = renderHook(() => useAuthStore());

    await act(async () => {
      await result.current.bootstrapAuthFlow();
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user).toEqual(mockUser);
    expect(setAccessToken).toHaveBeenCalledWith(newToken);
  });

  it('logs out when refresh token is rejected (401)', async () => {
    const mockToken = 'expired-token';

    useAuthStore.setState({ accessToken: mockToken, isAuthenticated: true });
    
    (fetchMe as ReturnType<typeof vi.fn>).mockRejectedValue(createAxiosError(401));
    (refreshAccessToken as ReturnType<typeof vi.fn>).mockRejectedValue(createAxiosError(401));
    (isNetworkError as ReturnType<typeof vi.fn>).mockReturnValue(false);

    const { result } = renderHook(() => useAuthStore());

    await act(async () => {
      await result.current.bootstrapAuthFlow();
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(clearAccess).toHaveBeenCalled();
  });

  it('does not log out on network error during refresh', async () => {
    const mockToken = 'some-token';

    useAuthStore.setState({ accessToken: mockToken, isAuthenticated: true });
    
    (fetchMe as ReturnType<typeof vi.fn>).mockRejectedValue(createAxiosError(401));
    (refreshAccessToken as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Network error'));
    (isNetworkError as ReturnType<typeof vi.fn>).mockReturnValue(true);

    const { result } = renderHook(() => useAuthStore());

    await act(async () => {
      await result.current.bootstrapAuthFlow();
    });

    expect(result.current.isBootstrapping).toBe(false);
    expect(clearAccess).not.toHaveBeenCalled();
  });

  it('does not log out on 500 from server', async () => {
    const mockToken = 'some-token';

    useAuthStore.setState({ accessToken: mockToken, isAuthenticated: true });
    
    (fetchMe as ReturnType<typeof vi.fn>).mockRejectedValue(createAxiosError(500));
    (isNetworkError as ReturnType<typeof vi.fn>).mockReturnValue(false);

    const { result } = renderHook(() => useAuthStore());

    await act(async () => {
      await result.current.bootstrapAuthFlow();
    });

    expect(result.current.isBootstrapping).toBe(false);
    expect(clearAccess).not.toHaveBeenCalled();
  });

  it('deduplicates concurrent bootstrapAuthFlow calls (StrictMode double-mount)', async () => {
    const mockUser = { id: 1, email: 'test@test.com', name: 'Test User' };
    let resolveRefresh!: (val: unknown) => void;
    const refreshPromise = new Promise((resolve) => {
      resolveRefresh = resolve;
    });

    (refreshAccessToken as ReturnType<typeof vi.fn>).mockReturnValue(refreshPromise);
    (fetchMe as ReturnType<typeof vi.fn>).mockResolvedValue(mockSuccessResponse(mockUser));

    const p1 = useAuthStore.getState().bootstrapAuthFlow();
    const p2 = useAuthStore.getState().bootstrapAuthFlow();

    resolveRefresh(mockSuccessResponse({ accessToken: 'strict-token' }));
    await Promise.all([p1, p2]);

    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().isBootstrapping).toBe(false);
  });

  it('sets isBootstrapping false when fetchMe fails with a network error after refresh', async () => {
    (refreshAccessToken as ReturnType<typeof vi.fn>).mockResolvedValue(
      mockSuccessResponse({ accessToken: 'new-token' }),
    );
    (fetchMe as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Network error'));
    (isNetworkError as ReturnType<typeof vi.fn>).mockReturnValue(true);

    await useAuthStore.getState().bootstrapAuthFlow();

    expect(useAuthStore.getState().isBootstrapping).toBe(false);
  });
});
