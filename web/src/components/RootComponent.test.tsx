import type { ReactNode } from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RootComponent from './RootComponent';
import { useAuthStore } from '@/features/auth/store/useAuthStore';
import { useErrorStore } from '@/features/error/useErrorStore';

vi.mock('next-themes', () => ({
  ThemeProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('./RootLayout', () => ({
  default: () => <div data-testid="root-layout" />,
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

describe('RootComponent online/offline listeners', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useErrorStore.setState({ globalErrorType: 'none', message: null });
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isBootstrapping: false,
      bootstrapAuthFlow: vi.fn().mockResolvedValue(undefined),
    });
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('registers online/offline listeners, updates error store, and removes exact handlers on unmount', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    const { unmount } = render(<RootComponent />);

    const onlineAdd = addSpy.mock.calls.filter(
      ([type, fn]) => type === 'online' && typeof fn === 'function' && fn.name === 'updateFromNavigator',
    );
    const offlineAdd = addSpy.mock.calls.filter(
      ([type, fn]) => type === 'offline' && typeof fn === 'function' && fn.name === 'updateFromNavigator',
    );

    expect(onlineAdd.length).toBeGreaterThanOrEqual(1);
    expect(offlineAdd.length).toBeGreaterThanOrEqual(1);

    // Simulate going offline
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(useErrorStore.getState().globalErrorType).toBe('network-offline');

    // Simulate coming back online
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(useErrorStore.getState().globalErrorType).toBe('none');

    // Coming online must not clear server-unreachable
    act(() => {
      useErrorStore.getState().setGlobalError('server-unreachable', 'Server down');
      window.dispatchEvent(new Event('online'));
    });
    expect(useErrorStore.getState().globalErrorType).toBe('server-unreachable');

    // Reset error state before unmount check
    act(() => {
      useErrorStore.getState().clearGlobalError();
    });

    unmount();

    const onlineRemove = removeSpy.mock.calls.filter(
      ([type, fn]) => type === 'online' && typeof fn === 'function' && fn.name === 'updateFromNavigator',
    );
    const offlineRemove = removeSpy.mock.calls.filter(
      ([type, fn]) => type === 'offline' && typeof fn === 'function' && fn.name === 'updateFromNavigator',
    );

    expect(onlineRemove[0]?.[1]).toBe(onlineAdd[0]?.[1]);
    expect(offlineRemove[0]?.[1]).toBe(offlineAdd[0]?.[1]);
    expect(vi.getTimerCount()).toBe(0);

    // Dispatching offline after unmount must not mutate store
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(useErrorStore.getState().globalErrorType).toBe('none');
  });
});
