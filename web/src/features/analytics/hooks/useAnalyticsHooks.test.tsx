import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/apiClient';
import { useAnalyticsSummary } from './useAnalyticsSummary';
import { useCategoryAnalytics } from './useCategoryAnalytics';
import { useCategoryTrends } from './useCategoryTrends';
import { useMonthlyAnalytics } from './useMonthlyAnalytics';

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
    },
  });

  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

describe('analytics hooks AbortSignal propagation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['useAnalyticsSummary', () => useAnalyticsSummary()],
    ['useCategoryAnalytics', () => useCategoryAnalytics()],
    ['useMonthlyAnalytics', () => useMonthlyAnalytics()],
    ['useCategoryTrends', () => useCategoryTrends()],
  ])('%s passes AbortSignal to apiClient and aborts on unmount', async (_name, useHook) => {
    let capturedSignal: AbortSignal | undefined;

    const getSpy = vi.spyOn(apiClient, 'get').mockImplementation((_url, config) => {
      capturedSignal = config?.signal as AbortSignal | undefined;
      return new Promise(() => {
        // Intentionally pending to simulate in-flight request on unmount
      });
    });

    const { unmount } = renderHook(() => useHook(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledTimes(1);
    });

    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    expect(capturedSignal?.aborted).toBe(false);

    unmount();

    expect(capturedSignal?.aborted).toBe(true);
  });
});
