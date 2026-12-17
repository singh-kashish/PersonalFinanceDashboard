import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as AuthHelpers from '@/features/auth/AuthHelpers';
import { useAuthStore } from '@/features/auth/store/useAuthStore';
import { useErrorStore } from '@/features/error/useErrorStore';
import { useAnalyticsSummary } from '@/features/analytics/hooks/useAnalyticsSummary';
import { apiClient } from '@/lib/apiClient';
import { refreshQueue } from '@/utils/refreshQueue';
import {
  TransactionApiError,
  type Transaction,
  type TransactionsListResponse,
} from '../transactions.types';
import {
  transactionKeys,
  useCreateTransaction,
  useDeleteTransaction,
  useTransaction,
  useTransactions,
  useUpdateTransaction,
} from './index';

const server = setupServer();

const makeTransaction = (overrides: Partial<Transaction> = {}): Transaction => ({
  id: 1,
  amount: '450.75',
  type: 'EXPENSE',
  category: 'FOOD',
  description: 'Groceries',
  date: '2026-12-01T10:00:00.000Z',
  userId: 7,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Infinity,
      },
      mutations: {
        retry: false,
      },
    },
  });

const createWrapper = (queryClient: QueryClient) => {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

const createDeferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

describe('transactions hooks (MSW)', () => {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: 'error' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    server.resetHandlers();
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    AuthHelpers.setAccessToken('valid-token');
    refreshQueue.setRefreshing(false);
    refreshQueue.process(null);
    useAuthStore.setState({
      user: { id: 7, email: 'user@example.com', name: 'Test User' },
      accessToken: 'valid-token',
      isAuthenticated: true,
      isBootstrapping: false,
    });
    useErrorStore.setState({ globalErrorType: 'none', message: null });
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  describe('query keys and queries', () => {
    it('builds normalized query keys that include filters', () => {
      expect(transactionKeys.list({ page: 1, search: '' })).toEqual(
        transactionKeys.list({ page: 1 }),
      );
      expect(transactionKeys.list({ page: 1, type: 'EXPENSE' })).not.toEqual(
        transactionKeys.list({ page: 1, type: 'INCOME' }),
      );
      expect(transactionKeys.list({ page: 2, category: 'FOOD' })).toEqual([
        'transactions',
        'list',
        { page: 2, category: 'FOOD' },
      ]);
    });

    it('fetches paginated transactions with filters and string amounts', async () => {
      const listResponse: TransactionsListResponse = {
        transactions: [makeTransaction({ id: 1, amount: '200.00' })],
        pagination: { total: 1, page: 1, limit: 10, pages: 1 },
      };

      server.use(
        http.get('*/transactions', ({ request }) => {
          const url = new URL(request.url);
          expect(url.searchParams.get('type')).toBe('EXPENSE');
          expect(url.searchParams.get('page')).toBe('1');
          return HttpResponse.json({ success: true, data: listResponse });
        }),
      );

      const queryClient = createTestQueryClient();
      const { result } = renderHook(
        () => useTransactions({ page: 1, type: 'EXPENSE' }),
        { wrapper: createWrapper(queryClient) },
      );

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true);
      });

      expect(result.current.data).toEqual(listResponse);
      expect(typeof result.current.data?.transactions[0]?.amount).toBe('string');
    });

    it('fetches a single transaction via useTransaction', async () => {
      const tx = makeTransaction({ id: 12, amount: '75.25' });

      server.use(
        http.get('*/transactions/12', () => {
          return HttpResponse.json({ success: true, data: tx });
        }),
      );

      const queryClient = createTestQueryClient();
      const { result } = renderHook(() => useTransaction(12), {
        wrapper: createWrapper(queryClient),
      });

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true);
      });

      expect(result.current.data).toEqual(tx);
    });

    it('passes AbortSignal to apiClient and aborts on unmount', async () => {
      let capturedSignal: AbortSignal | undefined;

      const getSpy = vi.spyOn(apiClient, 'get').mockImplementation((_url, config) => {
        capturedSignal = config?.signal as AbortSignal | undefined;
        return new Promise(() => {
          // Keep pending to verify unmount abort
        });
      });

      const queryClient = createTestQueryClient();
      const { unmount } = renderHook(() => useTransactions({ page: 1 }), {
        wrapper: createWrapper(queryClient),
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

  describe('401 -> refresh -> retry', () => {
    it('retries useTransactions after refreshing token on 401', async () => {
      AuthHelpers.setAccessToken('stale-token');
      let refreshCalls = 0;
      const listResponse: TransactionsListResponse = {
        transactions: [makeTransaction({ id: 3, amount: '90.00' })],
        pagination: { total: 1, page: 1, limit: 10, pages: 1 },
      };

      server.use(
        http.get('*/transactions', ({ request }) => {
          if (request.headers.get('authorization') === 'Bearer new-token') {
            return HttpResponse.json({ success: true, data: listResponse });
          }
          return HttpResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
        }),
        http.post('*/auth/refresh', () => {
          refreshCalls += 1;
          return HttpResponse.json({
            success: true,
            message: 'Refreshed',
            data: { accessToken: 'new-token' },
          });
        }),
      );

      const queryClient = createTestQueryClient();
      const { result } = renderHook(() => useTransactions(), {
        wrapper: createWrapper(queryClient),
      });

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true);
      });

      expect(refreshCalls).toBe(1);
      expect(result.current.data).toEqual(listResponse);
    });

    it('retries useCreateTransaction after refreshing token on 401', async () => {
      AuthHelpers.setAccessToken('stale-token');
      let refreshCalls = 0;
      const created = makeTransaction({ id: 88, amount: '310.00' });

      server.use(
        http.post('*/transactions', ({ request }) => {
          if (request.headers.get('authorization') === 'Bearer new-token') {
            return HttpResponse.json({ success: true, data: created }, { status: 201 });
          }
          return HttpResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
        }),
        http.post('*/auth/refresh', () => {
          refreshCalls += 1;
          return HttpResponse.json({
            success: true,
            message: 'Refreshed',
            data: { accessToken: 'new-token' },
          });
        }),
      );

      const queryClient = createTestQueryClient();
      const { result } = renderHook(() => useCreateTransaction(), {
        wrapper: createWrapper(queryClient),
      });

      await act(async () => {
        const tx = await result.current.mutateAsync({
          amount: '310.00',
          type: 'EXPENSE',
          category: 'FOOD',
        });
        expect(tx).toEqual(created);
      });

      expect(refreshCalls).toBe(1);
    });
  });

  describe('validation error mapping', () => {
    it('surfaces TransactionApiError with fieldErrors from useCreateTransaction on 400', async () => {
      server.use(
        http.post('*/transactions', () => {
          return HttpResponse.json(
            {
              success: false,
              message: 'Money must be greater than zero, Category is required',
            },
            { status: 400 },
          );
        }),
      );

      const queryClient = createTestQueryClient();
      const { result } = renderHook(() => useCreateTransaction(), {
        wrapper: createWrapper(queryClient),
      });

      await act(async () => {
        await expect(
          result.current.mutateAsync({
            amount: '0',
            type: 'EXPENSE',
            category: '',
          }),
        ).rejects.toBeInstanceOf(TransactionApiError);
      });

      await waitFor(() => {
        expect(result.current.isError).toBe(true);
      });

      expect(result.current.error?.status).toBe(400);
      expect(result.current.error?.fieldErrors).toEqual({
        amount: 'Money must be greater than zero',
        category: 'Category is required',
      });
    });
  });

  describe('optimistic updates and rollback on 500', () => {
    it('optimistically adds a transaction and rolls back on 500 without invalidating analytics', async () => {
      const existing = makeTransaction({ id: 1, amount: '100.00', category: 'FOOD' });
      const initialList: TransactionsListResponse = {
        transactions: [existing],
        pagination: { total: 1, page: 1, limit: 10, pages: 1 },
      };
      const deferred = createDeferred<Response>();

      server.use(
        http.get('*/transactions', () => {
          return HttpResponse.json({ success: true, data: initialList });
        }),
        http.post('*/transactions', () => deferred.promise),
      );

      const queryClient = createTestQueryClient();
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
      const wrapper = createWrapper(queryClient);

      const listHook = renderHook(() => useTransactions({ page: 1 }), { wrapper });
      await waitFor(() => expect(listHook.result.current.isSuccess).toBe(true));

      const createHook = renderHook(() => useCreateTransaction(), { wrapper });

      let mutationPromise!: Promise<Transaction>;
      act(() => {
        mutationPromise = createHook.result.current.mutateAsync({
          amount: '55.5',
          type: 'EXPENSE',
          category: 'travel',
          description: 'Cab',
        });
      });

      // Optimistic state is visible before server responds
      await waitFor(() => {
        const cached = queryClient.getQueryData<TransactionsListResponse>(
          transactionKeys.list({ page: 1 }),
        );
        expect(cached?.transactions).toHaveLength(2);
        expect(cached?.transactions[0]?.amount).toBe('55.50');
        expect(cached?.transactions[0]?.category).toBe('TRAVEL');
        expect(cached?.pagination.total).toBe(2);
      });

      // Server fails with 500
      deferred.resolve(
        HttpResponse.json({ success: false, message: 'Internal server error' }, { status: 500 }),
      );

      await expect(mutationPromise).rejects.toMatchObject({ status: 500 });

      // Rolled back to exact initial snapshot
      await waitFor(() => {
        const rolledBack = queryClient.getQueryData<TransactionsListResponse>(
          transactionKeys.list({ page: 1 }),
        );
        expect(rolledBack).toEqual(initialList);
      });

      expect(invalidateSpy).not.toHaveBeenCalled();
    });

    it('optimistically updates a transaction in list and detail caches and rolls back on 500', async () => {
      const existing = makeTransaction({ id: 5, amount: '200.00', category: 'FOOD' });
      const initialList: TransactionsListResponse = {
        transactions: [existing],
        pagination: { total: 1, page: 1, limit: 10, pages: 1 },
      };
      const deferred = createDeferred<Response>();

      server.use(
        http.get('*/transactions', () => HttpResponse.json({ success: true, data: initialList })),
        http.get('*/transactions/5', () => HttpResponse.json({ success: true, data: existing })),
        http.patch('*/transactions/5', () => deferred.promise),
      );

      const queryClient = createTestQueryClient();
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
      const wrapper = createWrapper(queryClient);

      const listHook = renderHook(() => useTransactions({ page: 1 }), { wrapper });
      const detailHook = renderHook(() => useTransaction(5), { wrapper });
      await waitFor(() => {
        expect(listHook.result.current.isSuccess).toBe(true);
        expect(detailHook.result.current.isSuccess).toBe(true);
      });

      const updateHook = renderHook(() => useUpdateTransaction(), { wrapper });

      let mutationPromise!: Promise<Transaction>;
      act(() => {
        mutationPromise = updateHook.result.current.mutateAsync({
          id: 5,
          data: { amount: '250.00', category: 'utilities' },
        });
      });

      await waitFor(() => {
        const cachedList = queryClient.getQueryData<TransactionsListResponse>(
          transactionKeys.list({ page: 1 }),
        );
        const cachedDetail = queryClient.getQueryData<Transaction>(transactionKeys.detail(5));
        expect(cachedList?.transactions[0]?.amount).toBe('250.00');
        expect(cachedList?.transactions[0]?.category).toBe('UTILITIES');
        expect(cachedDetail?.amount).toBe('250.00');
      });

      deferred.resolve(
        HttpResponse.json({ success: false, message: 'Server error' }, { status: 500 }),
      );

      await expect(mutationPromise).rejects.toMatchObject({ status: 500 });

      await waitFor(() => {
        expect(
          queryClient.getQueryData<TransactionsListResponse>(transactionKeys.list({ page: 1 })),
        ).toEqual(initialList);
        expect(queryClient.getQueryData<Transaction>(transactionKeys.detail(5))).toEqual(existing);
      });

      expect(invalidateSpy).not.toHaveBeenCalled();
    });

    it('optimistically deletes a transaction and rolls back on 500', async () => {
      const tx1 = makeTransaction({ id: 1, amount: '100.00' });
      const tx2 = makeTransaction({ id: 2, amount: '200.00' });
      const initialList: TransactionsListResponse = {
        transactions: [tx1, tx2],
        pagination: { total: 2, page: 1, limit: 10, pages: 1 },
      };
      const deferred = createDeferred<Response>();

      server.use(
        http.get('*/transactions', () => HttpResponse.json({ success: true, data: initialList })),
        http.delete('*/transactions/1', () => deferred.promise),
      );

      const queryClient = createTestQueryClient();
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
      const wrapper = createWrapper(queryClient);

      const listHook = renderHook(() => useTransactions({ page: 1 }), { wrapper });
      await waitFor(() => expect(listHook.result.current.isSuccess).toBe(true));

      const deleteHook = renderHook(() => useDeleteTransaction(), { wrapper });

      let mutationPromise!: Promise<void>;
      act(() => {
        mutationPromise = deleteHook.result.current.mutateAsync(1);
      });

      await waitFor(() => {
        const cached = queryClient.getQueryData<TransactionsListResponse>(
          transactionKeys.list({ page: 1 }),
        );
        expect(cached?.transactions).toEqual([tx2]);
        expect(cached?.pagination.total).toBe(1);
      });

      deferred.resolve(
        HttpResponse.json({ success: false, message: 'Server error' }, { status: 500 }),
      );

      await expect(mutationPromise).rejects.toMatchObject({ status: 500 });

      await waitFor(() => {
        expect(
          queryClient.getQueryData<TransactionsListResponse>(transactionKeys.list({ page: 1 })),
        ).toEqual(initialList);
      });

      expect(invalidateSpy).not.toHaveBeenCalled();
    });
  });

  describe('cache invalidation on success', () => {
    it.each([
      ['create', 'create'] as const,
      ['update', 'update'] as const,
      ['delete', 'delete'] as const,
    ])('invalidates transactions and analytics caches when %s succeeds', async (_label, op) => {
      let summaryFetchCount = 0;
      let listFetchCount = 0;
      const existing = makeTransaction({ id: 10, amount: '100.00' });
      const listResponse: TransactionsListResponse = {
        transactions: [existing],
        pagination: { total: 1, page: 1, limit: 10, pages: 1 },
      };

      server.use(
        http.get('*/transactions', () => {
          listFetchCount += 1;
          return HttpResponse.json({ success: true, data: listResponse });
        }),
        http.get('*/analytics/summary', () => {
          summaryFetchCount += 1;
          return HttpResponse.json({
            success: true,
            data: {
              totalIncome: '0.00',
              totalExpense: '100.00',
              balance: '-100.00',
              recentTransactions: [],
            },
          });
        }),
        http.post('*/transactions', () => {
          return HttpResponse.json(
            { success: true, data: makeTransaction({ id: 11, amount: '50.00' }) },
            { status: 201 },
          );
        }),
        http.patch('*/transactions/10', () => {
          return HttpResponse.json({
            success: true,
            data: makeTransaction({ id: 10, amount: '150.00' }),
          });
        }),
        http.delete('*/transactions/10', () => {
          return HttpResponse.json({ success: true, message: 'Deleted', data: 'Deleted' });
        }),
      );

      const queryClient = createTestQueryClient();
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
      const wrapper = createWrapper(queryClient);

      const listHook = renderHook(() => useTransactions({ page: 1 }), { wrapper });
      const analyticsHook = renderHook(() => useAnalyticsSummary(), { wrapper });

      await waitFor(() => {
        expect(listHook.result.current.isSuccess).toBe(true);
        expect(analyticsHook.result.current.isSuccess).toBe(true);
      });

      expect(listFetchCount).toBe(1);
      expect(summaryFetchCount).toBe(1);

      const createHook = renderHook(() => useCreateTransaction(), { wrapper });
      const updateHook = renderHook(() => useUpdateTransaction(), { wrapper });
      const deleteHook = renderHook(() => useDeleteTransaction(), { wrapper });

      await act(async () => {
        if (op === 'create') {
          await createHook.result.current.mutateAsync({
            amount: '50.00',
            type: 'EXPENSE',
            category: 'FOOD',
          });
        } else if (op === 'update') {
          await updateHook.result.current.mutateAsync({
            id: 10,
            data: { amount: '150.00' },
          });
        } else {
          await deleteHook.result.current.mutateAsync(10);
        }
      });

      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['transactions'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['analytics'] });

      await waitFor(() => {
        expect(listFetchCount).toBe(2);
        expect(summaryFetchCount).toBe(2);
      });
    });
  });
});
